import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import appDocument from '@tunasand/spec/openapi/app.json' with { type: 'json' };
import consoleDocument from '@tunasand/spec/openapi/console.json' with { type: 'json' };
import workspaceDocument from '@tunasand/spec/openapi/workspace.json' with { type: 'json' };
import richTextSchema from '@tunasand/spec/schemas/rich-text.schema.json' with { type: 'json' };
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildArtifact } from '../app/artifact.ts';
import { loginProjectTokens } from '../login.ts';
import { sealTo } from '../internal/sealedValue.ts';
import { terminal } from '../internal/terminal.ts';
import { CLI_AUTH_PATHS } from '../internal/login/wire.ts';
import { writeArtifact } from './artifact/artifact.ts';
import { checkSiteIndex, siteIndexJson } from './artifact/format/siteIndex.ts';
import { CREDENTIALS_EXIT_CODES, runCredentialsCli } from './credentials.ts';
import { EXPORT_FORMAT, IMPORT_ROWS_PER_APPEND, IMPORT_TARGETS } from './import/wire.ts';
import { IMPORT_EXIT_CODES, runImportCli } from './import.ts';
import { LOGIN_EXIT_CODES, runLoginCli } from './login.ts';
import { runSiteCli, SITE_EXIT_CODES } from './site.ts';
import { runTypesCli, TYPES_EXIT_CODES } from './types.ts';

/* CLI と本体の約束: CLI が呼ぶ操作が公開の OpenAPI の文書（@tunasand/spec）にあり、要求の本文と応答の形が文書に合うこと
   - CLI を本物のまま動かし、送り先だけを試験の応答に替える。送り先の前に文書の検査を挟み、要求と応答を文書に照らす
   - 応答の見本は文書の形で書く。文書が替われば、見本と CLI のどちらが合わなくなったかが試験の失敗で分かる
   - 文書が書かない所（OAuth の窓口の本文、プロジェクトのトークンの交換の応答）は、操作があることだけを確かめる */

type Schema = Readonly<Record<string, unknown>>;
type Media = Readonly<{ schema?: Schema }>;
type Operation = Readonly<{
  operationId: string;
  parameters?: readonly Readonly<{ in: string; name: string; required?: boolean }>[];
  requestBody?: Readonly<{ required?: boolean; content: Readonly<Record<string, Media>> }>;
  responses: Readonly<Record<string, Readonly<{ content?: Readonly<Record<string, Media>> }>>>;
}>;
type Document = Readonly<{ paths: Readonly<Record<string, Readonly<Record<string, Operation>>>>; components: unknown }>;

const CONSOLE_DOCUMENT = consoleDocument as unknown as Document;
const WORKSPACE_DOCUMENT = workspaceDocument as unknown as Document;
const APP_DOCUMENT = appDocument as unknown as Document;

/** 包の中のファイルの URL（文書の相対の参照 ../schemas/… の基底） */
const specUrl = (path: string) => pathToFileURL(createRequire(import.meta.url).resolve(`@tunasand/spec/${path}`)).href;
const DOCUMENT_URLS = new Map([
  [CONSOLE_DOCUMENT, specUrl('openapi/console.json')],
  [WORKSPACE_DOCUMENT, specUrl('openapi/workspace.json')],
  [APP_DOCUMENT, specUrl('openapi/app.json')],
]);
const RICH_TEXT_URL = specUrl('schemas/rich-text.schema.json');

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

/** 文書の経路（パスの引数は1つの区間で、`:` の動詞の手前まで） */
const routesOf = (document: Document) =>
  Object.entries(document.paths).flatMap(([path, item]) =>
    Object.entries(item)
      .filter(([method]) => METHODS.includes(method))
      .map(([method, operation]) => ({
        method: method.toUpperCase(),
        path,
        operation,
        pattern: new RegExp(`^${path.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]+\}/g, '[^/:]+')}$`),
      })),
  );

const ROUTES = new Map([[CONSOLE_DOCUMENT, routesOf(CONSOLE_DOCUMENT)], [WORKSPACE_DOCUMENT, routesOf(WORKSPACE_DOCUMENT)]]);

const operationOf = (document: Document, operationId: string) => {
  const route = routesOf(document).find((r) => r.operation.operationId === operationId);
  if (!route) throw new Error(`not_in_document: ${operationId}`);
  return route;
};

/** 要求の本文の JSON Schema（application/json） */
const bodySchemaOf = (document: Document, operationId: string) => operationOf(document, operationId).operation.requestBody?.content['application/json']?.schema as Schema & { properties: Record<string, Schema> };

const validators = new WeakMap<Schema, ValidateFunction>();

/** 値が文書の部品と文書の参照する本文のスキーマを含む JSON Schema に合わないところ（スキーマの基底は文書の URL） */
function mismatches(document: Document, schema: Schema, value: unknown): string[] {
  let validate = validators.get(schema);
  if (!validate) {
    const ajv = new Ajv2020({ strict: false, validateFormats: false, allErrors: true }).addSchema(richTextSchema, RICH_TEXT_URL);
    validate = ajv.compile({ $id: DOCUMENT_URLS.get(document), ...schema, components: document.components });
    validators.set(schema, validate);
  }
  return validate(value) ? [] : (validate.errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message ?? ''}`);
}

type Respond = (request: Request, body: unknown) => Response | Promise<Response>;

/** 送り先の前に挟む文書の検査（origin ごとの文書。呼ばれた操作の ID と、文書に合わないところを集める） */
function documented(documents: Readonly<Record<string, Document>>, respond: Respond) {
  const calls: string[] = [];
  const problems: string[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const document = documents[url.origin];
    const label = `${request.method} ${url.origin}${url.pathname}`;
    const route = document && ROUTES.get(document)?.find((r) => r.method === request.method && r.pattern.test(url.pathname));
    if (!document || !route) {
      problems.push(`${label}: 文書にない操作`);
      return Response.json({}, { status: 404 });
    }
    const { operation } = route;
    calls.push(operation.operationId);

    const text = request.body === null ? '' : await request.clone().text();
    const type = (request.headers.get('content-type') ?? '').split(';')[0]!.trim();
    const media = operation.requestBody?.content[type];
    // 文書は OAuth の窓口の form の本文を書かない
    if (text !== '' && type !== 'application/x-www-form-urlencoded') {
      if (!media) problems.push(`${label}: 本文の種類 ${type || '(なし)'} は文書にない`);
      else if (media.schema && type.endsWith('json')) for (const m of mismatches(document, media.schema, JSON.parse(text))) problems.push(`${label}: 要求 ${m}`);
    }
    if (text === '' && operation.requestBody?.required) problems.push(`${label}: 本文がない`);
    for (const p of operation.parameters ?? []) {
      if (p.in === 'header' && p.required && !request.headers.has(p.name)) problems.push(`${label}: ヘッダー ${p.name} がない`);
      if (p.in === 'query' && p.required && !url.searchParams.has(p.name)) problems.push(`${label}: クエリ ${p.name} がない`);
    }
    const queries = new Set((operation.parameters ?? []).filter((p) => p.in === 'query').map((p) => p.name));
    for (const name of new Set(url.searchParams.keys())) if (!queries.has(name)) problems.push(`${label}: クエリ ${name} は文書にない`);

    const response = await respond(request.clone(), text === '' || !type.endsWith('json') ? undefined : JSON.parse(text));
    const declared = operation.responses[String(response.status)] ?? operation.responses.default;
    if (!declared) problems.push(`${label}: 応答 ${response.status} は文書にない`);
    else {
      const schema = declared.content?.['application/json']?.schema;
      const body = await response.clone().text();
      if (schema && body !== '') for (const m of mismatches(document, schema, JSON.parse(body))) problems.push(`${label}: 応答 ${m}`);
    }
    return response;
  }) as typeof fetch;
  return { fetcher, calls, problems };
}

/** 経路ごとの応答（キーは「メソッド パス」。ない経路は 404） */
const serve = (routes: Readonly<Record<string, Respond>>): Respond => (request, body) => {
  const handler = routes[`${request.method} ${new URL(request.url).pathname}`];
  return handler ? handler(request, body) : Response.json({ code: 'not_found' }, { status: 404 });
};

const CONSOLE = 'https://console.example';
const WORKSPACE = 'https://workspace.example.jp';
const PROJECT_HOST = 'https://p1--trial.example.jp';
const ORG = '01a1e1a7-4c00-7b10-8b10-0000000000a1';
const APP = '01a1e1a7-4c00-7b10-8b10-0000000000c1';
const VERSION = '01a1e1a7-4c00-7b10-8b10-0000000000b1';
const PROJECT = '01a1e1a7-4c00-7b10-8b10-0000000000d1';
const NOW = '2026-12-30T00:00:00.000Z';

const DOCUMENTS = { [CONSOLE]: CONSOLE_DOCUMENT, [WORKSPACE]: WORKSPACE_DOCUMENT, [PROJECT_HOST]: WORKSPACE_DOCUMENT };
const MANIFEST = { manifest_version: 1, runtime: 'hosted', ja: { label: 'マイページ' } };

const dirs: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'tunasand-contract-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  vi.restoreAllMocks();
});

/** ログイン済みの資格（アクセストークンの期限は expiresIn 秒後）の設定のディレクトリ */
function signedIn(expiresIn = 3600) {
  const dir = tempDir();
  writeFileSync(join(dir, 'credentials.json'), JSON.stringify({ console: CONSOLE, refreshToken: 'r', access: { token: 'tns_cat_x', expiresAt: Math.floor(Date.now() / 1000) + expiresIn } }));
  return { dir, env: { TUNASAND_CONFIG_DIR: dir, TUNASAND_CREDENTIAL_STORE: 'file' } as Record<string, string | undefined> };
}

const written = (dir: string, name: string, content: unknown) => {
  const file = join(dir, name);
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  return file;
};

const reply = (body: unknown, status = 200) => Response.json(body, { status });
const noContent = () => new Response(null, { status: 204 });

describe('CLI の線の上の値と文書', () => {
  it('ログインの経路が、コンソールの文書の POST の操作と同じこと', () => {
    expect(
      Object.values(CLI_AUTH_PATHS).map((path) => routesOf(CONSOLE_DOCUMENT).find((r) => r.path === path)?.method),
    ).toEqual(['POST', 'POST', 'POST']);
    expect(Object.entries(CLI_AUTH_PATHS).map(([name, path]) => [name, routesOf(CONSOLE_DOCUMENT).find((r) => r.path === path)?.operation.operationId])).toEqual([
      ['token', 'create_cli_token'],
      ['revoke', 'revoke_cli_token'],
      ['handoff', 'create_cli_handoff'],
    ]);
  });

  it('インポートの対象、1回の追加の行の数、エクスポートの形の名前が、文書と同じこと', () => {
    const open = bodySchemaOf(WORKSPACE_DOCUMENT, 'create_import').properties.target;
    const append = bodySchemaOf(WORKSPACE_DOCUMENT, 'append_import').properties.rows;
    const start = bodySchemaOf(WORKSPACE_DOCUMENT, 'create_export').properties.format;
    expect(IMPORT_TARGETS).toEqual(open!.enum);
    expect(IMPORT_ROWS_PER_APPEND).toBe(append!.maxItems);
    expect(start!.enum).toContain(EXPORT_FORMAT.name);
  });

  it('成果物の索引の見本と正規の形が、文書の SiteIndex に合うこと', () => {
    const [a, b] = ['a'.repeat(64), 'b'.repeat(64)];
    const index = {
      version: 1, runtime: 'web-1', entry: 'entry.mjs', manifest_version: 3,
      modules: [{ path: 'z.wasm', type: 'wasm', sha256: b, bytes: 4 }, { path: 'entry.mjs', type: 'js', sha256: a, bytes: 10 }],
      files: [{ path: '/b.css', sha256: b, bytes: 4, content_type: 'text/css; charset=utf-8', immutable: true }, { path: '/404.html', sha256: a, bytes: 10, content_type: 'text/html; charset=utf-8', immutable: false }],
      errors: { 404: '/404.html' }, graphql_documents: [{ id: `sha256:${a}`, document: '{ a }' }],
      migrations: [{ database: 'DATA', name: '0002_b.sql', sha256: b, bytes: 4 }, { database: 'DATA', name: '0001_a.sql', sha256: a, bytes: 10 }],
      rules: { headers: [{ path: '/b.css', headers: { 'x-robots-tag': 'noindex', 'cache-control': 'no-store' } }], redirects: [{ path: '/old/*', to: '/new/:splat', status: 301 }], media: [{ path: '/logo.png', collection: 'site', record: 'home', field: 'logo' }] },
    };
    const schema = { $ref: '#/components/schemas/SiteIndex' };
    const checked = checkSiteIndex(index);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    expect(mismatches(APP_DOCUMENT, schema, JSON.parse(siteIndexJson(checked.index)))).toEqual([]);
    expect(mismatches(APP_DOCUMENT, schema, { ...index, version: 2 })).not.toEqual([]);
  });
});

describe('tunasand login、project、app と文書', () => {
  it('login はコードを交換し、logout は取り消し、プロジェクトのトークンはコンソールの引き継ぎを交換して得ること', async () => {
    const { env } = signedIn();
    const token = { access_token: 'tns_cat_y', token_type: 'Bearer', expires_in: 3600, refresh_token: 'r2' };
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      'POST /api/cli/token': () => reply(token),
      'POST /api/cli/revoke': () => reply({}),
    }));
    const errors: string[] = [];
    vi.spyOn(terminal, 'error').mockImplementation((line) => void errors.push(line));
    vi.spyOn(terminal, 'out').mockImplementation(() => undefined);
    const done = runLoginCli('login', ['--console', CONSOLE, '--no-browser'], env, fetcher);
    await vi.waitFor(() => expect(errors.some((line) => line.startsWith('open: '))).toBe(true));
    const open = new URL(errors.find((line) => line.startsWith('open: '))!.slice('open: '.length));
    const callback = await fetch(`${open.searchParams.get('redirect_uri')}?code=c&state=${open.searchParams.get('state')}`);
    expect(callback.status).toBe(200);
    expect(await done).toBe(LOGIN_EXIT_CODES.ok);
    expect(await runLoginCli('logout', [], env, fetcher)).toBe(LOGIN_EXIT_CODES.ok);
    expect(calls).toEqual(['create_cli_token', 'revoke_cli_token']);
    expect(problems).toEqual([]);
  });

  it('プロジェクトのトークンは、期限の切れたアクセストークンの更新、引き継ぎ、交換の順に文書の操作で得ること', async () => {
    const { env } = signedIn(-10);
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      'POST /api/cli/token': () => reply({ access_token: 'tns_cat_y', token_type: 'Bearer', expires_in: 3600, refresh_token: 'r2' }),
      'POST /api/cli/handoff': () => reply({ action: `${PROJECT_HOST}/auth/cli/token`, token: 'h', next: '/' }),
      'POST /auth/cli/token': () => reply({ access_token: 'tns_pat_1', api_base: `${PROJECT_HOST}/v0`, expires_in: 3600 }),
    }));
    expect(await loginProjectTokens(env, fetcher)({ id: PROJECT, host: 'p1--trial.example.jp' })).toEqual({ token: 'tns_pat_1', apiBase: `${PROJECT_HOST}/v0` });
    expect(calls).toEqual(['create_cli_token', 'create_cli_handoff', 'exchange_cli_token']);
    expect(problems).toEqual([]);
  });

  it('whoami、org、project の命令が、文書の操作で本文と応答の形が合うこと', async () => {
    const { env } = signedIn();
    const organization = { id: ORG, slug: 'kaisha', name: '会社', role: 'owner', member_count: 1, mfa_required: false, access: 'allowed' };
    const project = { id: PROJECT, organization_id: ORG, org: 'kaisha', slug: 'mypage', name: 'マイページ', host: 'p1--trial.example.jp', image: null, created_at: NOW, deleted_at: null, restore_until: null, summary: { domain: null, frozen: false, approvals: 0, updated_at: null, members: 1, member_initials: ['会'], sandboxes: 0 } };
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      'GET /v0/me': () => reply({ display_name: null, icon: null, email: 'owner@example.jp', provider: 'google', mfa: false }),
      'GET /v0/organizations': () => reply({ data: [organization], next_cursor: null }),
      'POST /v0/organizations': () => reply(organization, 201),
      'GET /v0/projects': () => reply({ data: [project], next_cursor: null }),
      'POST /v0/projects': () => reply({ id: PROJECT, slug: 'mypage', organization_id: ORG, label: 'マイページ', host: 'p1--trial.example.jp' }, 201),
    }));
    vi.spyOn(terminal, 'out').mockImplementation(() => undefined);
    const cli = (area: string, ...argv: string[]) => runLoginCli(area, argv, env, fetcher);
    expect(await cli('whoami')).toBe(LOGIN_EXIT_CODES.ok);
    expect(await cli('org', 'list')).toBe(LOGIN_EXIT_CODES.ok);
    expect(await cli('org', 'create', '--name', '会社', '--slug', 'kaisha')).toBe(LOGIN_EXIT_CODES.ok);
    expect(await cli('project', 'create', '--org', 'kaisha', '--slug', 'mypage', '--name', 'マイページ')).toBe(LOGIN_EXIT_CODES.ok);
    expect(await cli('project', 'list')).toBe(LOGIN_EXIT_CODES.ok);
    expect(await cli('project', 'use', PROJECT)).toBe(LOGIN_EXIT_CODES.ok);
    expect(calls).toEqual(['get_me', 'list_organizations', 'create_organization', 'list_organizations', 'create_project', 'list_projects', 'list_projects']);
    expect(problems).toEqual([]);
  });

  it('types --app が、コンソールの check_organization_app_manifests の本文と応答の形に合い、record_values_schema から型を書くこと', { timeout: 60_000 }, async () => {
    const { dir, env } = signedIn();
    mkdirSync(join(dir, 'src'));
    const manifest = { manifest_version: 1, runtime: 'hosted', label: 'マイページ', collections: [{ name: 'items', label: '品目', fields: [{ key: 'size', label: '大きさ', type: 'number' }] }] };
    written(dir, 'src/index.ts', `export const app = { name: 'mypage', manifest: ${JSON.stringify(manifest)} };\n`);
    const values = { type: 'object', properties: { size: { type: ['number', 'null'], 'x-problem': 'invalid_number' } }, additionalProperties: false };
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      [`POST /v0/organizations/${ORG}/app-manifests:check`]: () => reply({ collections: { items: { values_schema: values, record_values_schema: { ...values, properties: { _id: { type: 'string', readOnly: true }, ...values.properties }, required: ['_id'] }, delivered_values_schema: null } } }),
    }));
    vi.spyOn(terminal, 'out').mockImplementation(() => undefined);
    const file = join(dir, 'collections.ts');
    expect(await runTypesCli(['--app', '--dir', dir, '--org', ORG, '--out', file], env, fetcher)).toBe(TYPES_EXIT_CODES.ok);
    expect(readFileSync(file, 'utf8')).toContain('export interface Items {');
    expect(readFileSync(file, 'utf8')).toContain('export const COLLECTION_NAMES = ["items"] as const;');
    expect(calls).toEqual(['check_organization_app_manifests']);
    expect(problems).toEqual([]);
  });

  it('app register と publish と list が、文書の操作で本文と応答の形が合うこと（サーバーの側のコードは開始、足りない中身、完了）', async () => {
    const { dir, env } = signedIn();
    const manifest = written(dir, 'tunasand-app.json', MANIFEST);
    const saved = { id: APP, version: VERSION, published_at: NOW, warnings: [], published: true, previews: [] };
    const listed = { data: [{ id: APP, name: 'mypage', label: 'マイページ', latest_version_id: VERSION, latest_published_at: NOW, status: 'active', keys: 0, installed_projects: 0, installed_organizations: 0, created_at: NOW }], next_cursor: null };
    const src = join(dir, 'src');
    mkdirSync(join(src, 'server'), { recursive: true });
    writeFileSync(join(src, 'server', 'entry.mjs'), "export default async () => new Response('ok');");
    const { artifact } = await buildArtifact({ dir: src, build: { version: 1, entry: 'entry.mjs', server: 'server' }, manifestVersion: 1, targets: { values: [], localPaths: [] } });
    const built = join(dir, '.tunasand');
    writeArtifact(artifact!, built);
    const apps = `/v0/organizations/${ORG}/apps`;
    const upload = `${apps}/${APP}/uploads/u1`;
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      [`GET ${apps}`]: () => reply(listed),
      [`POST ${apps}`]: () => reply(saved, 201),
      [`POST ${apps}/${APP}/versions`]: () => reply(saved, 201),
      [`POST ${apps}/${APP}/uploads`]: () => reply({ upload: 'u1', missing: artifact!.index.modules.map((m) => m.sha256), expires_at: NOW }, 201),
      ...Object.fromEntries(artifact!.index.modules.map((m) => [`PUT ${upload}/files/${m.sha256}`, noContent])),
      [`POST ${upload}:finish`]: () => reply(saved, 201),
    }));
    vi.spyOn(terminal, 'out').mockImplementation(() => undefined);
    const cli = (area: string, ...argv: string[]) => runLoginCli(area, argv, env, fetcher);
    expect(await cli('app', 'register', '--org', ORG, '--app-name', 'mypage', manifest)).toBe(LOGIN_EXIT_CODES.ok);
    expect(await cli('app', 'list', '--org', ORG)).toBe(LOGIN_EXIT_CODES.ok);
    expect(await cli('publish', '--org', ORG, '--app', APP, manifest)).toBe(LOGIN_EXIT_CODES.ok);
    expect(await cli('publish', '--org', ORG, '--app', 'mypage', '--artifact', built, manifest)).toBe(LOGIN_EXIT_CODES.ok);
    expect(calls).toEqual([
      'create_organization_app', 'list_organization_apps', 'create_organization_app_version',
      'list_organization_apps', 'create_organization_app_upload', ...artifact!.index.modules.map(() => 'replace_organization_app_upload_file'), 'finish_organization_app_upload',
    ]);
    expect(problems).toEqual([]);
  });

  it('テンプレートのディレクトリの publish が、create_organization_template の本文と応答の形に合うこと', async () => {
    const { dir, env } = signedIn();
    const document = {
      id: '1f48896a-ab43-4d20-9175-7902599a0c9f', slug: 'media', version: 1, name: 'Webメディア', description: '記事を書き、公開の前に担当者が確認します。',
      apps: { 'tunasand:articles': {}, 'tunasand:review': {} },
      roles: [{ id: 'writer', label: 'ライター', permissions: { 'tunasand:articles:articles': { create: 'all', update: 'own' } }, display: { suites: ['app:tunasand:articles'] } }],
    };
    written(dir, 'template.json', document);
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      [`POST /v0/organizations/${ORG}/templates`]: () => reply({ id: document.id, slug: document.slug, version: document.version, published: true }, 201),
    }));
    vi.spyOn(terminal, 'out').mockImplementation(() => undefined);
    expect(await runLoginCli('publish', ['--org', ORG, '--dir', dir, '--json'], env, fetcher)).toBe(LOGIN_EXIT_CODES.ok);
    expect(calls).toEqual(['create_organization_template']);
    expect(problems).toEqual([]);
  });

  it('ポートのディレクトリの publish が、create_organization_port の本文と応答の形に合うこと', async () => {
    const { dir, env } = signedIn();
    const document = {
      id: '7c1b6d2e-3f4a-4b5c-8d9e-0a1b2c3d4e5f', slug: 'transcribe', major: 1, kind: 'operation',
      operations: {
        transcribe: {
          args: [{ name: 'audio', schema: { type: 'string' } }], result: { type: 'object', properties: { text: { type: 'string' } } }, mode: 'sync',
          usage: [{ id: '0a6f0b1c-2d3e-4f50-8a9b-1c2d3e4f5a6b', slug: 'audio_minutes', unit: 'minutes', kind: 'event', amount: { from: 'input', pointer: '/audio/minutes' }, dimensions: [{ key: 'model', from: 'input', pointer: '/model' }, { key: 'provider', from: 'provider' }], rated: true }],
        },
      },
      events: { transcribed: { type: 'object' } },
      provide: { capabilities: ['streaming'], meters: [{ usage: 'audio_minutes', dimensions: ['model'] }] },
      ja: { label: '文字起こし', operations: { transcribe: '文字起こし' }, usage: { audio_minutes: '音声の分' } },
    };
    written(dir, 'port.json', document);
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      [`POST /v0/organizations/${ORG}/ports`]: () => reply({ id: document.id, slug: document.slug, major: document.major, revision: 1, published: true }, 201),
    }));
    vi.spyOn(terminal, 'out').mockImplementation(() => undefined);
    expect(await runLoginCli('publish', ['--org', ORG, '--dir', dir, '--json'], env, fetcher)).toBe(LOGIN_EXIT_CODES.ok);
    expect(calls).toEqual(['create_organization_port']);
    expect(problems).toEqual([]);
  });

  it('app secret の list と set と delete が、持ち主の秘密値と接続のクライアントの操作で、値を出さないこと', async () => {
    const { dir, env } = signedIn();
    const file = written(dir, '.env', 'STRIPE_SECRET_KEY=publisher_0123456789wxyz\nSTRIPE_PUBLISHABLE_KEY=pk_test_cli\nCLIENT_ID=client-id\nCLIENT_SECRET=client-secret-value\n');
    const state = (configured: boolean) => ({ configured, client_id: null, tail: configured ? 'wxyz' : null, updated_at: configured ? NOW : null });
    const secret = { key: 'secret_key', label: '秘密鍵', public_label: '公開可能キー', live: state(true), sandbox: state(false) };
    const client = { ...state(true), kind: 'google', label: 'Google' };
    const apps = `/v0/organizations/${ORG}/apps`;
    const at = `${apps}/${APP}`;
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      [`GET ${apps}`]: () => reply({ data: [{ id: APP, name: 'checkout', label: '決済', latest_version_id: VERSION, latest_published_at: NOW, status: 'active', keys: 0, installed_projects: 0, installed_organizations: 0, created_at: NOW }], next_cursor: null }),
      [`GET ${at}/publisher-secrets`]: () => reply({ data: [secret], next_cursor: null }),
      [`GET ${at}/connection-clients`]: () => reply({ data: [client], next_cursor: null }),
      [`PATCH ${at}/publisher-secrets/secret_key`]: () => reply(secret),
      [`DELETE ${at}/publisher-secrets/secret_key`]: noContent,
      [`PATCH ${at}/connection-clients/google`]: () => reply(client),
      [`DELETE ${at}/connection-clients/google`]: noContent,
    }));
    const out: string[] = [];
    vi.spyOn(terminal, 'out').mockImplementation((line) => void out.push(line));
    const secretCli = (...argv: string[]) => runLoginCli('app', ['secret', ...argv, '--org', ORG, '--app', 'checkout'], env, fetcher);
    expect(await secretCli('list', '--env-file', file)).toBe(LOGIN_EXIT_CODES.ok);
    expect(await secretCli('set', '--name', 'publisher:secret_key', '--mode', 'live', '--from-env', 'STRIPE_SECRET_KEY', '--public-value-from-env', 'STRIPE_PUBLISHABLE_KEY', '--env-file', file)).toBe(LOGIN_EXIT_CODES.ok);
    expect(await secretCli('set', '--name', 'connection:google', '--client-id-from-env', 'CLIENT_ID', '--client-secret-from-env', 'CLIENT_SECRET', '--env-file', file)).toBe(LOGIN_EXIT_CODES.ok);
    expect(await secretCli('delete', '--name', 'publisher:secret_key', '--mode', 'live')).toBe(LOGIN_EXIT_CODES.ok);
    expect(await secretCli('delete', '--name', 'publisher:secret_key')).toBe(LOGIN_EXIT_CODES.ok);
    expect(await secretCli('delete', '--name', 'connection:google')).toBe(LOGIN_EXIT_CODES.ok);
    expect(calls.filter((id) => id !== 'list_organization_apps').sort()).toEqual([
      'delete_organization_app_connection_client', 'delete_organization_app_publisher_secret', 'list_organization_app_connection_clients', 'list_organization_app_publisher_secrets',
      'update_organization_app_connection_client', 'update_organization_app_publisher_secret', 'update_organization_app_publisher_secret',
    ]);
    expect(problems).toEqual([]);
    expect(out.join('\n')).not.toMatch(/publisher_0123456789wxyz|client-secret-value/);
  });
});

describe('tunasand api-key、secret、import、site と文書', () => {
  const ENV = { TUNASAND_WORKSPACE_URL: WORKSPACE, TUNASAND_ACCOUNT_TOKEN: 'tns_ut_x' };
  const KEY = 'tns_sk_live_value_0000000000000000000000000000';
  const apiKey = (deliveredTo: string | null) => ({ id: 'k1', label: '試験', kind: 'server', permissions: { '*': { access: 'read', drafts: false, entitled: false, submit: false } }, tail: '0000', created_at: NOW, revoked_at: null, expires_at: NOW, delivered_to: deliveredTo });
  let out: string[];
  beforeEach(() => {
    out = [];
    vi.spyOn(console, 'log').mockImplementation((line: string) => void out.push(line));
    vi.spyOn(console, 'error').mockImplementation((line: string) => void out.push(line));
  });

  it('api-key の create と rotate と delete と secret set が、文書の操作で本文と応答の形が合い、値を出力に出さないこと', async () => {
    const dir = tempDir();
    let listed: string | null = 'sealed';
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      'POST /v0/api-keys:issue-sealed': async (_request, body) => reply({ ...apiKey('sealed'), sealed: await sealTo((body as { public_key: JsonWebKey }).public_key, KEY) }, 201),
      'POST /v0/api-keys:deliver': () => reply(apiKey('channel:c1/channel_access_token'), 201),
      'GET /v0/api-keys': () => reply({ data: [apiKey(listed)], next_cursor: null }),
      'POST /v0/api-keys/k1:rotate-delivered': () => reply(apiKey('channel:c1/channel_access_token')),
      'DELETE /v0/api-keys/k1': noContent,
      'PATCH /v0/channels/c1/secrets/channel_secret': () => reply({ key: 'channel_secret', label: 'チャネルシークレット', configured: true, updated_at: NOW }),
      'PATCH /v0/installations/i1/secrets/api_token': () => reply({ tail: 'wxyz' }),
    }));
    const file = join(dir, '.env');
    writeFileSync(file, 'LINE_SECRET=line-secret-value\n');
    const READ = JSON.stringify({ '*': { access: 'read' } });
    const cli = (area: 'api-key' | 'secret', ...argv: string[]) => runCredentialsCli(area, argv, ENV, fetcher);
    expect(await cli('api-key', 'create', '--label', '試験', '--permissions', READ, '--expires-in-days', '30', '--env-file', file, '--env-key', 'TUNASAND_API_KEY')).toBe(CREDENTIALS_EXIT_CODES.ok);
    expect(await cli('api-key', 'create', '--label', '試験', '--permissions', READ, '--channel', 'c1', '--key', 'channel_access_token')).toBe(CREDENTIALS_EXIT_CODES.ok);
    expect(await cli('api-key', 'rotate', '--id', 'k1', '--env-file', file, '--env-key', 'ROTATED')).toBe(CREDENTIALS_EXIT_CODES.ok);
    listed = 'channel:c1/channel_access_token';
    expect(await cli('api-key', 'rotate', '--id', 'k1')).toBe(CREDENTIALS_EXIT_CODES.ok);
    expect(await cli('api-key', 'delete', '--id', 'k1')).toBe(CREDENTIALS_EXIT_CODES.ok);
    expect(await cli('secret', 'set', '--channel', 'c1', '--key', 'channel_secret', '--from-env', 'LINE_SECRET', '--env-file', file)).toBe(CREDENTIALS_EXIT_CODES.ok);
    writeFileSync(file, `${readFileSync(file, 'utf8')}API_TOKEN=api-token-value\n`);
    expect(await cli('secret', 'set', '--installation', 'i1', '--key', 'api_token', '--from-env', 'API_TOKEN', '--env-file', file)).toBe(CREDENTIALS_EXIT_CODES.ok);
    expect(calls).toEqual([
      'issue_api_keys_sealed', 'deliver_api_keys',
      'list_api_keys', 'issue_api_keys_sealed', 'delete_api_key',
      'list_api_keys', 'rotate_api_key_delivered',
      'delete_api_key', 'update_channel_secret', 'update_installation_secret',
    ]);
    expect(problems).toEqual([]);
    expect(out.join('\n')).not.toMatch(/tns_sk_live|line-secret-value|api-token-value/);
  });

  it('import の dry-run と本番が、インポートを開き、追加し、完了する文書の操作で本文と応答の形が合うこと', async () => {
    const dir = tempDir();
    const counts = { created: 0, updated: 0, unchanged: 0, conflict: 0, skipped: 0, ready: 0 };
    const opened = { id: 'imp1', target: 'end_users', source: 'migration', dry_run: false, state: 'open', rows: 0, counts, created_at: NOW, appended_at: NOW, completed_at: null, expires_at: null, progress: null };
    const items = [{ row: 1, status: 'created', collection: 'end_users', id: 'e1', issues: [] }, { row: 2, status: 'skipped', collection: 'end_users', id: null, issues: [{ code: 'invalid_value', path: 'origin_id', severity: 'error' }] }];
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      'POST /v0/imports': (_request, body) => reply({ ...opened, dry_run: (body as { dry_run: boolean }).dry_run }, 201),
      'POST /v0/imports/imp1:append': () => reply({ ...opened, rows: 2, items }),
      'POST /v0/imports/imp1:complete': () => reply({ ...opened, state: 'completed', rows: 2, counts: { ...counts, created: 1, skipped: 1 }, completed_at: NOW }),
    }));
    const file = written(dir, 'people.jsonl', `${JSON.stringify({ origin_id: 'student:1' })}\n${JSON.stringify({ origin_id: '' })}\n`);
    const env = { ...ENV, TUNASAND_DELIVERY_URL: `${WORKSPACE}/v0` };
    expect(await runImportCli(['end_users', '--source', 'migration', '--dry-run', file], env, fetcher)).toBe(IMPORT_EXIT_CODES.issues);
    expect(await runImportCli(['end_users', '--source', 'migration', file], env, fetcher)).toBe(IMPORT_EXIT_CODES.issues);
    expect(calls).toEqual(['create_import', 'append_import', 'complete_import', 'create_import', 'append_import', 'complete_import']);
    expect(problems).toEqual([]);
  });

  it('site switch が、インストールを取得し、計画を作り、計画のダイジェストで適用する操作を文書の経路で呼ぶこと', async () => {
    const installation = { id: 'i1', app_id: APP, label: 'サイト', description: null, category: 'content', state: 'active', version_id: 'v1', pending_version_id: null, latest_version_id: 'v2', auto_update: false, aggregate_projects: [], consented: [], pending: [], capability_classes: {}, parts: [], mapped: {}, unresolved: [], roles: [], permissions: [], created_at: NOW, uninstalled_at: null, restore_until: null, data_deleted_at: null, data_handling_consent: null, requires: [], required_by: [], settings: {} };
    const app = { id: APP, organization_id: 'o1', publisher: null, name: 'site', label: 'サイト', description: null, category: 'content', verified: false, latest_version_id: 'v2', provides: [], channel_kinds: [], countries: null, created_at: NOW, requested_at: null };
    const node = { app, manifest: {}, installation_id: 'i1', label: 'サイト', version_id: 'v2', from_version_id: 'v1', major: 1, action: 'update', refusal: null, reason: { requested: true }, capabilities: [{ capability: 'read:records', class: 'internal' }], added: [], data_handling: { definitions: [], consent_required: false }, ports: [], schema_changes: [], slugs: {}, site: true, older: false, defaults: {}, price: null };
    const plan = { nodes: [node], providers: {}, conflicts: [], total: { amounts: [], usage: [] }, digest: 'sha256:plan' };
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      'GET /v0/installations/i1': () => reply(installation),
      'POST /v0/installations:preview': () => reply(plan),
      'POST /v0/installations:apply': () => reply({ data: [installation] }),
    }));
    expect(await runSiteCli(['switch', '--installation', 'i1', '--version', 'v2'], ENV, fetcher)).toBe(SITE_EXIT_CODES.ok);
    expect(await runSiteCli(['switch', '--installation', 'i1', '--version', 'v1'], ENV, fetcher)).toBe(SITE_EXIT_CODES.ok);
    expect(calls).toEqual(['get_installation', 'preview_installations', 'apply_installations', 'get_installation', 'preview_installations', 'apply_installations']);
    expect(problems).toEqual([]);
  });

  it('types が、get_schema の文書の操作で応答の形が合い、配信の値の JSON Schema から型を書くこと', async () => {
    const TAG = '01a1e1a7-4c00-7b10-8b10-0000000000e1';
    const resolved = {
      kind: 'standard', title_field: 'name', body_field: null, image_field: null, publishable: false, singleton: false, list: true, stored: true, delivered: true, traits: [],
      layout: { sections: [], hidden: [] }, rules: [], values_schema: { type: 'object' }, record_values_schema: { type: 'object' }, page_path_template: '/tags/{_slug}', record_pages: true, added_field_audience: 'public', fields: {},
      page_value_keys: ['_slug'], slug_editable: true, capabilities: [], summary_fields: [], value_fields: ['name'], title_field_candidates: ['name'], image_field_candidates: [], sources_field: null,
      end_user_fields: [], person_field: null, profile_eligible: false, calendar_attachments: {}, field_keys: {},
      delivered_values_schema: { type: 'object', properties: { _id: { type: 'string' }, _slug: { type: 'string' }, name: { type: ['string', 'null'] } }, required: ['_id', '_slug'], additionalProperties: false },
    };
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      'GET /v0/schema': () => reply({ schema: { collections: [{ id: TAG, slug: 'tag', label: 'タグ', fields: [{ key: 'name', label: '名前', type: 'text' }] }] }, revision: 1, resolved_collections: { [TAG]: resolved } }),
    }));
    const file = join(tempDir(), 'content-types.ts');
    expect(await runTypesCli(['--out', file], ENV, fetcher)).toBe(TYPES_EXIT_CODES.ok);
    expect(readFileSync(file, 'utf8')).toContain('export interface Tag {');
    expect(calls).toEqual(['get_schema']);
    expect(problems).toEqual([]);
  });

  it('types --project が、project use によらず login の資格でプロジェクトを引き、引き継ぎと交換のトークンで get_schema を呼ぶこと', async () => {
    const { dir, env } = signedIn();
    const project = { id: PROJECT, organization_id: ORG, org: 'kaisha', slug: 'mypage', name: 'マイページ', host: 'p1--trial.example.jp', image: null, created_at: NOW, deleted_at: null, restore_until: null, summary: { domain: null, frozen: false, approvals: 0, updated_at: null, members: 1, member_initials: ['会'], sandboxes: 0 } };
    const { fetcher, calls, problems } = documented(DOCUMENTS, serve({
      'GET /v0/projects': () => reply({ data: [project], next_cursor: null }),
      'POST /api/cli/handoff': () => reply({ action: `${PROJECT_HOST}/auth/cli/token`, token: 'h', next: '/' }),
      'POST /auth/cli/token': () => reply({ access_token: 'tns_pat_1', api_base: `${PROJECT_HOST}/v0`, expires_in: 3600 }),
      'GET /v0/schema': () => reply({ schema: { collections: [] }, revision: 1, resolved_collections: {} }),
    }));
    vi.spyOn(terminal, 'out').mockImplementation(() => undefined);
    expect(await runTypesCli(['--project', 'p1--trial.example.jp', '--out', join(tempDir(), 'content-types.ts')], env, fetcher)).toBe(TYPES_EXIT_CODES.ok);
    expect(calls).toEqual(['list_projects', 'create_cli_handoff', 'exchange_cli_token', 'get_schema']);
    expect(problems).toEqual([]);
    expect(existsSync(join(dir, 'config.json'))).toBe(false);
  });
});
