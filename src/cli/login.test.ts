import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { terminal } from '../internal/terminal.ts';
import { runLoginCli } from './login.ts';
import { API_BASE } from '../internal/apiBase.ts';

const CONSOLE = 'https://console.example';
const ORG = '01a1e1a7-4c00-7b10-8b10-0000000000a1';
const APP = '01a1e1a7-4c00-7b10-8b10-0000000000c1';
const VERSION = '01a1e1a7-4c00-7b10-8b10-0000000000b1';
const PUBLISHED_AT = '2026-12-29T00:00:00.000Z';
const PREVIEW = { installation_id: 'inst', project: 'proj', url: 'https://ws.example/settings/apps/inst/versions/v' };
const APPS = `${CONSOLE}${API_BASE}/organizations/${ORG}/apps`;

/** 公開の応答（previews はサイトのバージョンだけ） */
const saved = (previews: readonly unknown[] = []) => ({ id: APP, version: VERSION, published_at: PUBLISHED_AT, published: true, warnings: [], previews });

/** 組織のアプリの一覧の1ページ */
const listed = (names: readonly string[]) => ({ data: names.map((name) => ({ id: APP, name, latest_published_at: PUBLISHED_AT, status: 'active', label: 'ブログ', keys: 0 })), next_cursor: null });

/** テンプレートの文書 */
const TEMPLATE = { id: '1f48896a-ab43-4d20-9175-7902599a0c9f', slug: 'standard', version: 2, name: '基本の構成', description: '標準の機能だけで始めます。', apps: { 'tunasand:forms': {} } };

/** ポートの文書 */
const PORT = {
  id: '7c1b6d2e-3f4a-4b5c-8d9e-0a1b2c3d4e5f', slug: 'transcribe', major: 1, kind: 'operation',
  operations: {
    transcribe: {
      args: [{ name: 'audio', schema: { type: 'string' } }], result: { type: 'object', properties: { text: { type: 'string' } } }, mode: 'sync',
      usage: [{ id: '0a6f0b1c-2d3e-4f50-8a9b-1c2d3e4f5a6b', slug: 'audio_minutes', unit: 'minutes', kind: 'event', amount: { from: 'input', pointer: '/audio/minutes' }, dimensions: [{ key: 'model', from: 'input', pointer: '/model' }], rated: true }],
    },
  },
  provide: { meters: [{ usage: 'audio_minutes', dimensions: ['model'] }] },
  ja: { label: '文字起こし', operations: { transcribe: '文字起こし' }, usage: { audio_minutes: '音声の分' } },
};

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** ログイン済みの資格（期限の遠いコンソールのアクセストークン）を置いた設定のディレクトリ */
function signedInEnv() {
  const dir = mkdtempSync(join(tmpdir(), 'tunasand-cli-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'credentials.json'), JSON.stringify({ console: CONSOLE, refreshToken: 'r', access: { token: 'tns_cat_x', expiresAt: Math.floor(Date.now() / 1000) + 3600 } }));
  return { dir, env: { TUNASAND_CONFIG_DIR: dir, TUNASAND_CREDENTIAL_STORE: 'file' } as Record<string, string | undefined> };
}

/** tunasand build の出力（dist/ のマニフェスト、短い名前、画面のコード） */
function builtApp(dir: string, name: string | null) {
  const dist = join(dir, 'app', 'dist');
  mkdirSync(join(dist, 'ui'), { recursive: true });
  writeFileSync(join(dist, 'tunasand-app.json'), JSON.stringify({ manifest_version: 1, runtime: 'hosted' }));
  if (name) writeFileSync(join(dist, 'app.json'), JSON.stringify({ name }));
  writeFileSync(join(dist, 'ui', 'index.js'), 'export {};');
  return join(dir, 'app');
}

/** 受けた要求（メソッド、URL、本文）と、GET に一覧を返す送り先 */
function recording(names: readonly string[]) {
  const sent: [string, string, unknown][] = [];
  const auth: string[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    sent.push([init.method!, url, init.body ? JSON.parse(String(init.body)) : null]);
    auth.push(String((init.headers as Record<string, string>).authorization));
    return Response.json(init.method === 'GET' ? listed(names) : saved());
  }) as typeof fetch;
  return { sent, auth, fetcher };
}

const UI = { ui: { files: [{ path: 'index.js', data: Buffer.from('export {};').toString('base64') }] } };
const MANIFEST = { manifest_version: 1, runtime: 'hosted' };

describe('tunasand app', () => {
  it('register はマニフェストのファイルを組織の登録簿に送り、publish は新しいバージョンを送り、list は1行ずつ出すこと', async () => {
    const { dir, env } = signedInEnv();
    const file = join(dir, 'tunasand-app.json');
    writeFileSync(file, JSON.stringify({ id: 'blog', name: 'ブログ' }));
    const sent: [string, string, unknown][] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      sent.push([init.method!, url.replace(/\?.*$/, ''), init.body ? JSON.parse(String(init.body)) : null]);
      return Response.json(init.method === 'GET' ? listed(['blog']) : saved());
    }) as typeof fetch;
    const out = vi.spyOn(terminal, 'out').mockImplementation(() => {});
    expect(await runLoginCli('app', ['register', '--org', ORG, '--app-name', 'blog', file], env, fetcher)).toBe(0);
    expect(await runLoginCli('publish', ['--org', ORG, '--app', APP, file], env, fetcher)).toBe(0);
    expect(await runLoginCli('app', ['list', '--org', ORG], env, fetcher)).toBe(0);
    expect(sent).toEqual([
      ['POST', APPS, { name: 'blog', manifest: { id: 'blog', name: 'ブログ' } }],
      ['POST', `${APPS}/${APP}/versions`, { manifest: { id: 'blog', name: 'ブログ' } }],
      ['GET', APPS, null],
    ]);
    expect(out.mock.calls.map(([line]) => line)).toEqual([`saved: ${APP} version ${VERSION}`, `saved: ${APP} version ${VERSION}`, `${APP}\tblog\t${PUBLISHED_AT}\tactive\tブログ`]);
    out.mockRestore();
  });

  it('register と publish はマニフェストの$schemaを外して送ること', async () => {
    const { dir, env } = signedInEnv();
    const file = join(dir, 'tunasand-app.json');
    writeFileSync(file, JSON.stringify({ $schema: './node_modules/@tunasand/spec/schemas/tunasand-app.schema.json', manifest_version: 1, runtime: 'hosted' }));
    const bodies: unknown[] = [];
    const fetcher = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return Response.json(saved());
    }) as typeof fetch;
    const out = vi.spyOn(terminal, 'out').mockImplementation(() => {});
    expect(await runLoginCli('app', ['register', '--org', ORG, file], env, fetcher)).toBe(0);
    expect(await runLoginCli('publish', ['--org', ORG, '--app', APP, file], env, fetcher)).toBe(0);
    expect(bodies).toEqual([{ name: null, manifest: { manifest_version: 1, runtime: 'hosted' } }, { manifest: { manifest_version: 1, runtime: 'hosted' } }]);
    out.mockRestore();
  });

  it('--org のスラッグは所属の組織の ID に引いて送り、ない組織は送らずに失敗すること', async () => {
    const { dir, env } = signedInEnv();
    const file = join(dir, 'tunasand-app.json');
    writeFileSync(file, JSON.stringify({ id: 'blog' }));
    const sent: string[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      sent.push(`${init.method} ${url}`);
      return Response.json(url.endsWith('/organizations') ? { data: [{ id: ORG, slug: 'kaisha', name: '会社', role: 'owner', access: 'allowed' }], next_cursor: null } : saved());
    }) as typeof fetch;
    const out = vi.spyOn(terminal, 'out').mockImplementation(() => {});
    const error = vi.spyOn(terminal, 'error').mockImplementation(() => {});
    expect(await runLoginCli('app', ['register', '--org', 'kaisha', file], env, fetcher)).toBe(0);
    expect(await runLoginCli('app', ['register', '--org', 'other', file], env, fetcher)).toBe(2);
    expect(sent).toEqual([`GET ${CONSOLE}${API_BASE}/organizations`, `POST ${CONSOLE}${API_BASE}/organizations/${ORG}/apps`, `GET ${CONSOLE}${API_BASE}/organizations`]);
    expect(error.mock.calls.map(([line]) => line)).toEqual(['not_found: other（tunasand org list）']);
    out.mockRestore();
    error.mockRestore();
  });

  it('publish はサイトのバージョンのプレビューの URL を1行ずつ出し、--json は1行の JSON で出すこと', async () => {
    const { dir, env } = signedInEnv();
    const file = join(dir, 'tunasand-app.json');
    writeFileSync(file, JSON.stringify({ id: 'blog' }));
    const fetcher = (async () => Response.json(saved([PREVIEW]))) as unknown as typeof fetch;
    const out = vi.spyOn(terminal, 'out').mockImplementation(() => {});
    expect(await runLoginCli('publish', ['--org', ORG, '--app', APP, file], env, fetcher)).toBe(0);
    expect(await runLoginCli('publish', ['--org', ORG, '--app', APP, '--json', file], env, fetcher)).toBe(0);
    expect(out.mock.calls.map(([line]) => line)).toEqual([
      `saved: ${APP} version ${VERSION}`,
      `preview: ${PREVIEW.url} installation inst project proj`,
      JSON.stringify({ id: APP, name: null, version: VERSION, published: true, published_at: PUBLISHED_AT, previews: [PREVIEW] }),
    ]);
    out.mockRestore();
  });

  it('app publish は受けず、送らずに失敗すること', async () => {
    const { dir, env } = signedInEnv();
    const file = join(dir, 'tunasand-app.json');
    writeFileSync(file, JSON.stringify({ id: 'blog' }));
    const fetcher = vi.fn() as unknown as typeof fetch;
    const error = vi.spyOn(terminal, 'error').mockImplementation(() => {});
    expect(await runLoginCli('app', ['publish', '--org', ORG, '--app', APP, file], env, fetcher)).toBe(1);
    expect(fetcher).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('読めないマニフェストは送らずに失敗すること', async () => {
    const { dir, env } = signedInEnv();
    const fetcher = vi.fn() as unknown as typeof fetch;
    const error = vi.spyOn(terminal, 'error').mockImplementation(() => {});
    expect(await runLoginCli('app', ['register', '--org', ORG, join(dir, 'missing.json')], env, fetcher)).toBe(1);
    expect(fetcher).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('publish は dist/ を読み、dist/app.json の名前で引いたアプリに新しいバージョンを送ること', async () => {
    const { dir, env } = signedInEnv();
    const app = builtApp(dir, 'blog');
    const { sent, fetcher } = recording(['blog']);
    const out = vi.spyOn(terminal, 'out').mockImplementation(() => {});
    expect(await runLoginCli('publish', ['--org', ORG, '--dir', app, '--json'], env, fetcher)).toBe(0);
    expect(sent).toEqual([
      ['GET', `${APPS}?limit=100`, null],
      ['POST', `${APPS}/${APP}/versions`, { manifest: MANIFEST, code: UI }],
    ]);
    expect(out.mock.calls.map(([line]) => line)).toEqual([JSON.stringify({ id: APP, name: 'blog', version: VERSION, published: true, published_at: PUBLISHED_AT, previews: [] })]);
    out.mockRestore();
  });

  it('publish は名前で引けないアプリを登録し、組織は TUNASAND_ORG から読むこと', async () => {
    const { dir, env } = signedInEnv();
    const app = builtApp(dir, 'blog');
    const { sent, fetcher } = recording(['other']);
    const out = vi.spyOn(terminal, 'out').mockImplementation(() => {});
    expect(await runLoginCli('publish', ['--dir', app], { ...env, TUNASAND_ORG: ORG }, fetcher)).toBe(0);
    expect(sent).toEqual([
      ['GET', `${APPS}?limit=100`, null],
      ['POST', APPS, { name: 'blog', manifest: MANIFEST, code: UI }],
    ]);
    out.mockRestore();
  });

  it('publish は名前のない dist/ を送らずに失敗すること', async () => {
    const { dir, env } = signedInEnv();
    const app = builtApp(dir, null);
    const fetcher = vi.fn() as unknown as typeof fetch;
    const error = vi.spyOn(terminal, 'error').mockImplementation(() => {});
    expect(await runLoginCli('publish', ['--org', ORG, '--dir', app], env, fetcher)).toBe(1);
    expect(fetcher).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('組織の公開の鍵は組織の JWT で引いて登録し、アプリの公開の鍵はアプリの ID だけを受けること', async () => {
    const { dir } = signedInEnv();
    const app = builtApp(dir, 'blog');
    const { sent, auth, fetcher } = recording([]);
    const keys = (await crypto.subtle.generateKey({ name: 'ML-DSA-65' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const organizationKey = JSON.stringify({ ...(await crypto.subtle.exportKey('jwk', keys.privateKey)), alg: 'ML-DSA-65' });
    const appKey = JSON.stringify({ kty: 'EC', crv: 'P-256', alg: 'ES256' });
    const out = vi.spyOn(terminal, 'out').mockImplementation(() => {});
    const error = vi.spyOn(terminal, 'error').mockImplementation(() => {});
    const keyed = (key: string) => ({ TUNASAND_PUBLISH_KEY: key, TUNASAND_CONSOLE_URL: CONSOLE, TUNASAND_ORG: ORG });
    expect(await runLoginCli('publish', ['--dir', app], keyed(organizationKey), fetcher)).toBe(0);
    expect(await runLoginCli('publish', ['--dir', app], keyed(appKey), fetcher)).toBe(1);
    expect(await runLoginCli('publish', ['--org', 'kaisha', '--dir', app], keyed(organizationKey), fetcher)).toBe(1);
    expect(sent.map(([method, url]) => `${method} ${url}`)).toEqual([`GET ${APPS}?limit=100`, `POST ${APPS}`]);
    const [, payload] = auth[0]!.replace(/^Bearer /, '').split('.');
    expect(JSON.parse(Buffer.from(payload!, 'base64url').toString())).toMatchObject({ iss: ORG, aud: CONSOLE });
    expect(error.mock.calls.map(([line]) => String(line).split(':')[0])).toEqual(['app_id_required', 'org_id_required']);
    out.mockRestore();
    error.mockRestore();
  });

  it('publish はテンプレートのディレクトリの template.json を組織のテンプレートの経路へ1回送り、--json は応答の published を出すこと', async () => {
    const { dir, env } = signedInEnv();
    const template = join(dir, 'standard');
    mkdirSync(template);
    writeFileSync(join(template, 'template.json'), JSON.stringify(TEMPLATE));
    const sent: [string, string, unknown][] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      sent.push([init.method!, url, JSON.parse(String(init.body))]);
      return Response.json({ id: TEMPLATE.id, slug: TEMPLATE.slug, version: TEMPLATE.version, published: sent.length === 1 }, { status: 201 });
    }) as typeof fetch;
    const out = vi.spyOn(terminal, 'out').mockImplementation(() => {});
    expect(await runLoginCli('publish', ['--org', ORG, '--dir', template, '--json'], env, fetcher)).toBe(0);
    expect(await runLoginCli('publish', ['--dir', template], { ...env, TUNASAND_ORG: ORG }, fetcher)).toBe(0);
    expect(sent).toEqual([
      ['POST', `${CONSOLE}${API_BASE}/organizations/${ORG}/templates`, TEMPLATE],
      ['POST', `${CONSOLE}${API_BASE}/organizations/${ORG}/templates`, TEMPLATE],
    ]);
    expect(out.mock.calls.map(([line]) => line)).toEqual([
      JSON.stringify({ id: TEMPLATE.id, slug: 'standard', version: 2, published: true }),
      `unchanged: ${TEMPLATE.id} standard version 2`,
    ]);
    out.mockRestore();
  });

  it('publish は形の違うテンプレートの文書と、アプリの公開の鍵のテンプレートを送らずに失敗すること', async () => {
    const { dir, env } = signedInEnv();
    writeFileSync(join(dir, 'template.json'), JSON.stringify({ ...TEMPLATE, version: 0 }));
    const fetcher = vi.fn() as unknown as typeof fetch;
    const error = vi.spyOn(terminal, 'error').mockImplementation(() => {});
    expect(await runLoginCli('publish', ['--org', ORG, '--dir', dir], env, fetcher)).toBe(1);
    writeFileSync(join(dir, 'template.json'), JSON.stringify(TEMPLATE));
    const appKey = JSON.stringify({ kty: 'EC', crv: 'P-256', alg: 'ES256' });
    expect(await runLoginCli('publish', ['--dir', dir], { TUNASAND_PUBLISH_KEY: appKey, TUNASAND_CONSOLE_URL: CONSOLE, TUNASAND_ORG: ORG }, fetcher)).toBe(1);
    expect(fetcher).not.toHaveBeenCalled();
    expect(error.mock.calls.map(([line]) => String(line))).toEqual([`${join(dir, 'template.json')}: /version (minimum: must be >= 1)`, 'organization_key_required: テンプレートの公開の鍵は組織の公開の鍵']);
    error.mockRestore();
  });

  it('publish はポートのディレクトリの port.json を組織のポートの経路へ1回ずつ送り、--json は応答の revision と published を出すこと', async () => {
    const { dir, env } = signedInEnv();
    const port = join(dir, 'transcribe');
    mkdirSync(port);
    writeFileSync(join(port, 'port.json'), JSON.stringify(PORT));
    const sent: [string, string, unknown][] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      sent.push([init.method!, url, JSON.parse(String(init.body))]);
      return Response.json({ id: PORT.id, slug: PORT.slug, major: PORT.major, revision: 3, published: sent.length === 1 }, { status: 201 });
    }) as typeof fetch;
    const out = vi.spyOn(terminal, 'out').mockImplementation(() => {});
    expect(await runLoginCli('publish', ['--org', ORG, '--dir', port, '--json'], env, fetcher)).toBe(0);
    expect(await runLoginCli('publish', ['--dir', port], { ...env, TUNASAND_ORG: ORG }, fetcher)).toBe(0);
    expect(sent).toEqual([
      ['POST', `${CONSOLE}${API_BASE}/organizations/${ORG}/ports`, PORT],
      ['POST', `${CONSOLE}${API_BASE}/organizations/${ORG}/ports`, PORT],
    ]);
    expect(out.mock.calls.map(([line]) => line)).toEqual([
      JSON.stringify({ id: PORT.id, slug: 'transcribe', major: 1, revision: 3, published: true }),
      `unchanged: ${PORT.id} transcribe major 1 revision 3`,
    ]);
    out.mockRestore();
  });

  it('publish は形の違うポートの文書と、アプリの公開の鍵のポートを送らずに失敗すること', async () => {
    const { dir, env } = signedInEnv();
    const dimension = { key: 'k', from: 'input', pointer: '/k' };
    const [usage] = PORT.operations.transcribe.usage;
    const operations = { transcribe: { ...PORT.operations.transcribe, usage: [{ ...usage, dimensions: Array.from({ length: 5 }, () => dimension) }] } };
    writeFileSync(join(dir, 'port.json'), JSON.stringify({ ...PORT, operations }));
    const fetcher = vi.fn() as unknown as typeof fetch;
    const error = vi.spyOn(terminal, 'error').mockImplementation(() => {});
    expect(await runLoginCli('publish', ['--org', ORG, '--dir', dir], env, fetcher)).toBe(1);
    writeFileSync(join(dir, 'port.json'), JSON.stringify(PORT));
    const appKey = JSON.stringify({ kty: 'EC', crv: 'P-256', alg: 'ES256' });
    expect(await runLoginCli('publish', ['--dir', dir], { TUNASAND_PUBLISH_KEY: appKey, TUNASAND_CONSOLE_URL: CONSOLE, TUNASAND_ORG: ORG }, fetcher)).toBe(1);
    expect(fetcher).not.toHaveBeenCalled();
    expect(error.mock.calls.map(([line]) => String(line))).toEqual([`${join(dir, 'port.json')}: /operations/transcribe/usage/0/dimensions (maxItems: must NOT have more than 4 items)`, 'organization_key_required: ポートの公開の鍵は組織の公開の鍵']);
    error.mockRestore();
  });
});
