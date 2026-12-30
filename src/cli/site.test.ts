import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generatePublishKey, runSiteCli, sendEach, signOrganizationJwt, signPublishJwt } from './site.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('keygen', () => {
  it('公開の鍵の組を作り、秘密鍵をファイルに書き、公開鍵の JWK を出力すること', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tunasand-site-'));
    dirs.push(dir);
    const out = join(dir, 'key.json');
    const lines: string[] = [];
    const log = vi.spyOn(console, 'log').mockImplementation((line) => void lines.push(String(line)));
    try {
      expect(await runSiteCli(['keygen', '--out', out])).toBe(0);
    } finally {
      log.mockRestore();
    }
    expect(JSON.parse(readFileSync(out, 'utf8'))).toMatchObject({ kty: 'EC', crv: 'P-256' });
    expect(JSON.parse(lines.at(-1)!)).toMatchObject({ use: 'tunasand-publish', alg: 'ES256' });
  });

  it('出力のファイルがなければ使い方を出して失敗し、配置のコマンドは持たないこと', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await runSiteCli(['keygen'])).toBe(1);
      expect(await runSiteCli(['deploy'])).toBe(1);
      expect(await runSiteCli(['switch', '--installation', 'i1'])).toBe(1);
    } finally {
      errors.mockRestore();
    }
  });
});

describe('sendEach', () => {
  it('全部のハッシュを一度ずつ送ること', async () => {
    const sent: string[] = [];
    await sendEach(['a', 'b', 'c'], async (sha) => void sent.push(sha));
    expect(sent.sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('アプリの JWT', () => {
  it('作った JWT は公開鍵で検証できること', async () => {
    const { privateJwk, publicJwk } = await generatePublishKey();
    const jwt = await signPublishJwt(privateJwk as Record<string, unknown>, 'app-1', 'https://api.example.jp/demo', 1_000);
    const [h, b, s] = jwt.split('.') as [string, string, string];
    const { use: _, ...jwk } = publicJwk;
    const key = await crypto.subtle.importKey('jwk', jwk as JsonWebKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(s, 'base64url'), new TextEncoder().encode(`${h}.${b}`))).toBe(true);
  });
});

describe('組織の JWT', () => {
  it('作った JWT は組織の公開鍵で検証でき、iss は組織の ID であること', async () => {
    const keys = (await crypto.subtle.generateKey({ name: 'ML-DSA-65' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const jwt = await signOrganizationJwt(await crypto.subtle.exportKey('jwk', keys.privateKey) as Record<string, unknown>, 'org-1', 'https://console.example.jp', 1_000);
    const [h, b, s] = jwt.split('.') as [string, string, string];
    expect(JSON.parse(Buffer.from(b, 'base64url').toString())).toEqual({ iss: 'org-1', aud: 'https://console.example.jp', iat: 1_000, exp: 1_300 });
    expect(await crypto.subtle.verify({ name: 'ML-DSA-65' }, keys.publicKey, Buffer.from(s, 'base64url'), new TextEncoder().encode(`${h}.${b}`))).toBe(true);
  });
});

describe('switch', () => {
  const V1 = '0190f5c8-0000-7000-8000-000000000001';
  const V2 = '0190f5c8-0000-7000-8000-000000000002';
  const ENV = { TUNASAND_WORKSPACE_URL: 'https://demo.example.jp', TUNASAND_ACCOUNT_TOKEN: 'tsa_x' };
  /** 受けた要求と、切り替えの応答（同意の要る版は pending_version_id に積む） */
  const workspace = (pending: string | null = null) => {
    const calls: { line: string; key: string | null; body: unknown }[] = [];
    const fetcher = (async (input: Request) => {
      const url = new URL(input.url);
      calls.push({ line: `${input.method} ${url.pathname}`, key: input.headers.get('idempotency-key'), body: await input.json() });
      return Response.json({ id: 'i1', pending_version_id: pending });
    }) as typeof fetch;
    return { calls, fetcher };
  };

  it('新しい版も古い版も、同じ切り替えの操作に版の ID を渡すこと', async () => {
    const out = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      for (const version of [V1, V2]) {
        const { calls, fetcher } = workspace();
        expect(await runSiteCli(['switch', '--installation', 'i1', '--version', version], ENV, fetcher)).toBe(0);
        expect(calls).toEqual([{ line: 'POST /v0/installations/i1:switch-version', key: expect.stringMatching(/^[0-9a-f]{32}$/), body: { version } }]);
      }
      expect(out.mock.calls.map(([line]) => line)).toEqual([`switched: i1 ${V1}`, `switched: i1 ${V2}`]);
    } finally {
      out.mockRestore();
    }
  });

  it('同意の要る版は、切り替わらず同意待ちと出すこと', async () => {
    const out = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      expect(await runSiteCli(['switch', '--installation', 'i1', '--version', V2], ENV, workspace(V2).fetcher)).toBe(0);
      expect(out.mock.calls.map(([line]) => line)).toEqual([`pending_consent: i1 ${V2}`]);
    } finally {
      out.mockRestore();
    }
  });

  it('本体が拒んだ切り替えは、状態と本文を出して拒否の終了にすること', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const fetcher = (async () => Response.json({ code: 'not_found' }, { status: 404 })) as typeof fetch;
      expect(await runSiteCli(['switch', '--installation', 'i1', '--version', 'none'], ENV, fetcher)).toBe(2);
      expect(errors.mock.calls.map(([line]) => line)).toEqual(['status: 404 {"code":"not_found"}']);
    } finally {
      errors.mockRestore();
    }
  });
});
