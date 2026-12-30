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
  /** 一覧の2ページ（V2 は2ページ目の前のバージョン）と、受けた要求 */
  const workspace = () => {
    const calls: string[] = [];
    const keys: Record<string, string | null> = {};
    const fetcher = (async (input: Request) => {
      const url = new URL(input.url);
      calls.push(`${input.method} ${url.pathname}${url.search}`);
      keys[`${input.method} ${url.pathname}`] = input.headers.get('idempotency-key');
      if (url.pathname.endsWith('/versions')) {
        const page = url.searchParams.get('cursor') ? { data: [{ id: V2, state: 'previous' }], next_cursor: null } : { data: [{ id: V1, state: 'available' }], next_cursor: 'c2' };
        return Response.json(page);
      }
      return Response.json({ id: 'i1' });
    }) as typeof fetch;
    return { calls, keys, fetcher };
  };

  it('一覧の state が previous のバージョンは戻し、ほかは更新を呼ぶこと', async () => {
    const out = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const restored = workspace();
      expect(await runSiteCli(['switch', '--installation', 'i1', '--version', V2], ENV, restored.fetcher)).toBe(0);
      expect(restored.calls.at(-1)).toBe(`POST /v0/installations/i1/versions/${V2}:restore`);
      const updated = workspace();
      expect(await runSiteCli(['switch', '--installation', 'i1', '--version', V1], ENV, updated.fetcher)).toBe(0);
      expect(updated.calls).toEqual(['GET /v0/installations/i1/versions', 'POST /v0/installations/i1:update-version']);
    } finally {
      out.mockRestore();
    }
  });

  it('書き込みの要求（戻しと更新）は Idempotency-Key を持ち、GET は持たないこと', async () => {
    const out = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const restored = workspace();
      await runSiteCli(['switch', '--installation', 'i1', '--version', V2], ENV, restored.fetcher);
      const updated = workspace();
      await runSiteCli(['switch', '--installation', 'i1', '--version', V1], ENV, updated.fetcher);
      expect(restored.keys[`POST /v0/installations/i1/versions/${V2}:restore`]).toMatch(/^[0-9a-f]{32}$/);
      expect(updated.keys['POST /v0/installations/i1:update-version']).toMatch(/^[0-9a-f]{32}$/);
      expect(updated.keys['GET /v0/installations/i1/versions']).toBeNull();
    } finally {
      out.mockRestore();
    }
  });

  it('一覧にないバージョンは呼ばずに拒むこと', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const { calls, fetcher } = workspace();
      expect(await runSiteCli(['switch', '--installation', 'i1', '--version', 'none'], ENV, fetcher)).toBe(2);
      expect(calls.every((c) => c.startsWith('GET '))).toBe(true);
    } finally {
      errors.mockRestore();
    }
  });
});
