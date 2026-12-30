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
  type Node = Readonly<{ action: string; app?: string; added?: readonly string[]; consent?: boolean; refusal?: string }>;
  const nodeOf = ({ action, app = 'a1', added = [], consent = false, refusal }: Node) => ({
    app: { id: app, name: app },
    action,
    added,
    data_handling: { definitions: [], consent_required: consent },
    refusal: refusal ? { reason: refusal } : null,
  });
  /** 受けた要求と、インストールの取得、計画、適用の応答 */
  const workspace = (nodes: readonly Node[], appId: string | null = 'a1') => {
    const calls: { line: string; key: string | null; body: unknown }[] = [];
    const fetcher = (async (input: Request) => {
      const url = new URL(input.url);
      const line = `${input.method} ${url.pathname}`;
      calls.push({ line, key: input.headers.get('idempotency-key'), body: input.method === 'GET' ? null : await input.json() });
      if (line === 'GET /v0/installations/i1') return Response.json({ id: 'i1', app_id: appId });
      if (line === 'POST /v0/installations:preview') return Response.json({ nodes: nodes.map(nodeOf), digest: 'd1' });
      return Response.json({ data: [{ id: 'i1' }] });
    }) as typeof fetch;
    return { calls, fetcher };
  };
  const run = async (version: string, nodes: readonly Node[], appId?: string | null) => {
    const out = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { calls, fetcher } = workspace(nodes, appId);
    try {
      const code = await runSiteCli(['switch', '--installation', 'i1', '--version', version], ENV, fetcher);
      return { code, calls: calls.map((c) => c.line), requests: calls, out: out.mock.calls.map(([line]) => line), errors: errors.mock.calls.map(([line]) => line) };
    } finally {
      out.mockRestore();
      errors.mockRestore();
    }
  };

  it('新しい版も古い版も、版の ID を計画に渡し、計画のダイジェストで適用すること', async () => {
    for (const version of [V1, V2]) {
      const result = await run(version, [{ action: 'update' }]);
      expect(result.code).toBe(0);
      expect(result.requests).toEqual([
        { line: 'GET /v0/installations/i1', key: null, body: null },
        { line: 'POST /v0/installations:preview', key: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/), body: { apps: [{ app_id: 'a1', version_id: version }] } },
        { line: 'POST /v0/installations:apply', key: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/), body: { apps: [{ app_id: 'a1', version_id: version }], digest: 'd1' } },
      ]);
      expect(result.out).toEqual([`switched: i1 ${version}`]);
    }
  });

  it.each([
    ['能力が増える版', { action: 'update', added: ['read:records'] }],
    ['データの扱いの同意が要る版', { action: 'update', consent: true }],
    ['人の同意を待つ（hold）版', { action: 'hold' }],
  ] satisfies [string, Node][])('%sは、適用せず同意が要ると出すこと', async (_, node) => {
    const result = await run(V2, [node]);
    expect(result).toMatchObject({ code: 0, calls: ['GET /v0/installations/i1', 'POST /v0/installations:preview'], out: [`consent_required: i1 ${V2}`] });
  });

  it('今の版と同じなら、適用せず変わらないと出すこと', async () => {
    const result = await run(V1, [{ action: 'keep' }]);
    expect(result).toMatchObject({ code: 0, calls: ['GET /v0/installations/i1', 'POST /v0/installations:preview'], out: [`unchanged: i1 ${V1}`] });
  });

  it('計画が拒んだ切り替えは、適用せず理由を出して拒否の終了にすること', async () => {
    const result = await run(V1, [{ action: 'refuse', refusal: 'older_version_forbidden' }]);
    expect(result).toMatchObject({ code: 2, calls: ['GET /v0/installations/i1', 'POST /v0/installations:preview'], errors: ['refused: a1 older_version_forbidden'] });
  });

  it('ほかのアプリも替える計画は、適用せずそのアプリを出して拒否の終了にすること', async () => {
    const result = await run(V2, [{ action: 'create', app: 'dep' }, { action: 'update' }]);
    expect(result).toMatchObject({ code: 2, calls: ['GET /v0/installations/i1', 'POST /v0/installations:preview'], errors: ['plan_changes_other_apps: dep'] });
  });

  it('アプリのないインストールは、計画を作らず拒否の終了にすること', async () => {
    const result = await run(V2, [], null);
    expect(result).toMatchObject({ code: 2, calls: ['GET /v0/installations/i1'], errors: ['installation_without_app: i1'] });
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
