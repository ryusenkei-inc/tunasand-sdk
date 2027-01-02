import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { manifestProblems, runAppCli } from './app.ts';
import { readArtifact } from './artifact/artifact.ts';
import { runTypesCli, TYPES_EXIT_CODES } from './types.ts';

/* 見本のアプリ（SDK のパッケージの中の一時のディレクトリ。束は SDK の入口を自分のパッケージの名前で読む）で tunasand build と tunasand check を流す */

const SDK_ROOT = fileURLToPath(new URL('../../', import.meta.url));

const MANIFEST = { manifest_version: 1, runtime: 'hosted', label: '見本', description: '見本のアプリ', ui: [{ slot: 'page', key: 'home', label: 'ホーム' }] };

const ROUTES = "{ list: { method: 'GET', path: '/items', credentials: PERSON, summary: 'List items.', response: { status: 200 } } }";
const HANDLERS = "routes: { list: async () => new Response('[]') }";
const declarationOf = (manifest: unknown, routes?: string) => `import { defineApp, NO_SETTINGS, PERSON } from '@tunasand/sdk/app/server';
export const app = defineApp({ key: 'sample', name: 'sample', manifest: ${JSON.stringify(manifest)}, settings: NO_SETTINGS${routes ? `, routes: ${routes}` : ''} });
`;
const hostedOf = (handlers: string) => `import { appServerCode } from '@tunasand/sdk/app/server';
import { app } from './index.ts';
export { app };
export default appServerCode({ app, create: () => ({ ${handlers} }) });
`;
const serverOf = (handlers: string) => `import type { AppServer } from '@tunasand/sdk/app/server';
import { app } from '../index.ts';
const server: AppServer<typeof app> = { app, create: () => ({ ${handlers} }) };
export default server;
`;
const appFiles = (manifest: unknown, routes?: string) => ({ 'src/index.ts': declarationOf(manifest, routes), 'src/hosted.ts': hostedOf(routes ? HANDLERS : '') });
/** テンプレートの文書（公開の経路の本文の形） */
const TEMPLATE = { id: '1f48896a-ab43-4d20-9175-7902599a0c9f', slug: 'standard', version: 2, name: '基本の構成', description: '標準の機能だけで始めます。', apps: { 'tunasand:forms': {} } };
/** ポートの文書（公開の経路の本文の形。操作の使用量 usage と提供の meters を含む） */
const PORT = {
  id: '7c1b6d2e-3f4a-4b5c-8d9e-0a1b2c3d4e5f', slug: 'transcribe', major: 1, kind: 'operation',
  operations: {
    transcribe: {
      args: [{ name: 'audio', schema: { type: 'string' } }], result: { type: 'object', properties: { text: { type: 'string' } } }, mode: 'sync',
      usage: [{ id: '0a6f0b1c-2d3e-4f50-8a9b-1c2d3e4f5a6b', slug: 'audio_minutes', unit: 'minutes', kind: 'event', amount: { from: 'input', pointer: '/audio/minutes' }, dimensions: [{ key: 'model', from: 'input', pointer: '/model' }, { key: 'provider', from: 'provider' }], rated: true }],
    },
  },
  provide: { meters: [{ usage: 'audio_minutes', dimensions: ['model'] }] },
  ja: { label: '文字起こし', operations: { transcribe: '文字起こし' }, usage: { audio_minutes: '音声の分' } },
};
const SCREENS = `import { startRemoteScreens } from '@tunasand/sdk/app/screen';
void startRemoteScreens({ 'page:home': () => null });
`;

let dir: string;
let lines: string[];
beforeEach(() => {
  dir = mkdtempSync(join(SDK_ROOT, '.app-'));
  lines = [];
  vi.spyOn(console, 'log').mockImplementation((s: string) => { lines.push(s); });
  vi.spyOn(console, 'error').mockImplementation((s: string) => { lines.push(s); });
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const put = (files: Readonly<Record<string, string>>) => {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
};
const dist = (path: string) => join(dir, 'dist', path);
const build = () => runAppCli('build', ['--dir', dir], {});
const check = (...argv: string[]) => runAppCli('check', ['--dir', dir, ...argv], {});

describe('tunasand build', () => {
  it('dist/にマニフェスト、短い名前、コードの束、成果物、画面の束を書くこと', { timeout: 60_000 }, async () => {
    put({ ...appFiles(MANIFEST), 'src/screens.tsx': SCREENS });
    expect(await build()).toBe(0);
    expect(JSON.parse(readFileSync(dist('tunasand-app.json'), 'utf8'))).toMatchObject({ manifest_version: 1, runtime: 'hosted', ui: [{ slot: 'page', key: 'home' }], ja: { label: '見本', ui: { 'page:home': 'ホーム' } } });
    expect(JSON.parse(readFileSync(dist('app.json'), 'utf8'))).toEqual({ name: 'sample' });
    expect(JSON.parse(readFileSync(dist('build/tunasand-build.json'), 'utf8'))).toEqual({ version: 1, entry: 'index.js', server: 'server' });
    expect((await readArtifact(dist('artifact'))).index.entry).toBe('index.js');
    expect(existsSync(dist('ui/index.js'))).toBe(true);
    expect(lines).toContain(`built: ${join(dir, 'dist')}`);
  });

  it('src/index.tsの定義の経路の宣言とマニフェストから導く経路の行をdist/tunasand-app.jsonのroutesとschedulesにすること', { timeout: 60_000 }, async () => {
    const list_values = [{ key: 'mark', route: '/list-values/mark' }];
    const collections = [{ name: 'daily_views', label: '日別', kind: 'aggregate', fields: [] }];
    put(appFiles({ ...MANIFEST, ui: [], list_values, collections }, ROUTES));
    put({ 'src/hosted.ts': hostedOf(`routes: { list: async () => new Response('[]') }, recordListValues: { mark: async () => new Map() }, aggregates: { daily_views: { label: 'a', rebuild: async () => 0 } }`) });
    expect(await build()).toBe(0);
    expect(JSON.parse(readFileSync(dist('tunasand-app.json'), 'utf8'))).toMatchObject({
      routes: [{ method: 'GET', path: '/items', credentials: 'person', summary: 'List items.' }, { method: 'GET', path: '/list-values/mark', credentials: 'person' }],
      list_values,
      schedules: [{ name: 'aggregate-daily_views', every: 'frequent' }],
    });
  });

  it('宣言と処理の名前の過不足（経路の宣言の処理がない）はコードの束の読み込みで見つけて作らないこと', { timeout: 60_000 }, async () => {
    put({ ...appFiles({ ...MANIFEST, ui: [] }, ROUTES), 'src/hosted.ts': hostedOf('') });
    expect(await build()).toBe(1);
    expect(lines.join('\n')).toContain('code_route_unhandled: list');
    expect(existsSync(dist('tunasand-app.json'))).toBe(false);
  });

  it('src/hosted.tsがなければ、src/server/index.tsの既定のエクスポートのサーバーを既定の入口で束ねること', { timeout: 60_000 }, async () => {
    put({ 'src/index.ts': declarationOf({ ...MANIFEST, ui: [] }, ROUTES), 'src/server/index.ts': serverOf(HANDLERS) });
    expect(await build()).toBe(0);
    expect(JSON.parse(readFileSync(dist('app.json'), 'utf8'))).toEqual({ name: 'sample' });
    expect(JSON.parse(readFileSync(dist('tunasand-app.json'), 'utf8'))).toMatchObject({ routes: [{ method: 'GET', path: '/items', credentials: 'person' }] });
    expect(await check()).toBe(0);
  });

  it('既定の入口でも、宣言と処理の名前の過不足はコードの束の読み込みで見つけて作らないこと', { timeout: 60_000 }, async () => {
    put({ 'src/index.ts': declarationOf({ ...MANIFEST, ui: [] }, ROUTES), 'src/server/index.ts': serverOf('') });
    expect(await build()).toBe(1);
    expect(lines.join('\n')).toContain('code_route_unhandled: list');
  });

  it('src/hosted.tsがあれば、src/server/index.tsでなくsrc/hosted.tsを入口にすること', { timeout: 60_000 }, async () => {
    put({ ...appFiles({ ...MANIFEST, ui: [] }, ROUTES), 'src/server/index.ts': 'export const unused = 1;\n' });
    expect(await build()).toBe(0);
    expect(JSON.parse(readFileSync(dist('tunasand-app.json'), 'utf8'))).toMatchObject({ routes: [{ path: '/items' }] });
  });

  it('先にdist/を消すこと', { timeout: 60_000 }, async () => {
    put({ ...appFiles({ ...MANIFEST, ui: [] }), 'dist/old.txt': 'x' });
    expect(await build()).toBe(0);
    expect(existsSync(dist('old.txt'))).toBe(false);
    expect(existsSync(dist('ui'))).toBe(false);
  });

  it('コレクションのあるアプリも資格とネットワークなしで作り、型を書かないこと', { timeout: 60_000 }, async () => {
    const offline = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    put({ ...appFiles({ ...MANIFEST, ui: [], collections: [{ name: 'items', label: '品目', fields: [{ key: 'size', label: '大きさ', type: 'number' }] }] }) });
    expect(await build()).toBe(0);
    expect(await check()).toBe(0);
    expect(offline).not.toHaveBeenCalled();
    expect(existsSync(join(dir, 'src/collections.ts'))).toBe(false);
  });

  it('tunasand types --appは、dist/とbuildの成功を要らず、src/index.tsのappから作ったマニフェストの検査の応答から型を書き、サーバーのコードが消えた入口を読んでいても作れること', { timeout: 60_000 }, async () => {
    const ORG = '01a1e1a7-4c00-7b10-8b10-0000000000a1';
    put({ ...appFiles({ ...MANIFEST, collections: [{ name: 'items', label: '品目', fields: [{ key: 'size', label: '大きさ', type: 'number' }] }] }, ROUTES) });
    put({ 'src/hosted.ts': `import { pageHeadOf } from '@tunasand/sdk/seo';\nimport { COLLECTION_NAMES } from './collections.ts';\nexport const names = [pageHeadOf, COLLECTION_NAMES];\n${hostedOf(HANDLERS)}` });
    expect(await build()).toBe(1);
    expect(lines.join('\n')).toContain('@tunasand/sdk/seo');
    rmSync(join(dir, 'dist'), { recursive: true, force: true });

    const config = join(dir, '.config');
    mkdirSync(config);
    writeFileSync(join(config, 'credentials.json'), JSON.stringify({ console: 'https://console.example', refreshToken: 'r', access: { token: 'tns_cat_x', expiresAt: Math.floor(Date.now() / 1000) + 3600 } }));
    const env = { TUNASAND_CONFIG_DIR: config, TUNASAND_CREDENTIAL_STORE: 'file' };
    const requests: Request[] = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(new Request(input, init));
      return Response.json({ collections: { items: { values_schema: { type: 'object', properties: { size: { type: 'number' } }, additionalProperties: false }, record_values_schema: { type: 'object', properties: { _id: { type: 'string', readOnly: true }, size: { type: ['number', 'null'] } }, required: ['_id'], additionalProperties: false }, delivered_values_schema: null } } });
    }) as typeof fetch;
    expect(await runTypesCli(['--app', '--dir', dir], env, fetcher)).toBe(TYPES_EXIT_CODES.failed);
    expect(lines.join('\n')).toContain('org_required');
    expect(await runTypesCli(['--app', '--dir', dir, '--org', ORG], env, fetcher)).toBe(TYPES_EXIT_CODES.ok);
    expect(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([`POST /v0/organizations/${ORG}/app-manifests:check`]);
    expect(await requests[0]!.json()).toMatchObject({ name: 'sample', manifest: { routes: [{ method: 'GET', path: '/items', credentials: 'person', summary: 'List items.' }], collections: [{ name: 'items', fields: [{ key: 'size', type: 'number' }] }] } });
    expect(readFileSync(join(dir, 'src/collections.ts'), 'utf8')).toContain('export interface Items {\n_id: string\nsize?: (number | null)\n}');
    expect(await runTypesCli(['--app', '--dir', dir, '--org', ORG, '--check'], env, fetcher)).toBe(TYPES_EXIT_CODES.ok);
    expect(existsSync(join(dir, 'dist'))).toBe(false);

    put({ 'src/index.ts': `import { COLLECTION_NAMES } from './gone.ts';\nexport const names = COLLECTION_NAMES;\n${declarationOf(MANIFEST)}` });
    expect(await runTypesCli(['--app', '--dir', dir, '--org', ORG], env, fetcher)).toBe(TYPES_EXIT_CODES.failed);
    expect(requests).toHaveLength(2);
    rmSync(join(dir, 'src/index.ts'));
    expect(await runTypesCli(['--app', '--dir', dir, '--org', ORG], env, fetcher)).toBe(TYPES_EXIT_CODES.failed);
    expect(lines.join('\n')).toContain(`app_entry_missing: ${join(dir, 'src/index.ts')}`);
    expect(requests).toHaveLength(2);
  });

  it.each([
    ['画面の宣言があってsrc/screens.tsxがない', { ...appFiles(MANIFEST) }, 'app_screens_missing'],
    ['画面の宣言がなくsrc/screens.tsxがある', { ...appFiles({ ...MANIFEST, ui: [] }), 'src/screens.tsx': SCREENS }, 'app_screens_unused'],
    ['画面の束にzodが入る', { ...appFiles(MANIFEST), 'src/screens.tsx': `import { z } from 'zod';\nexport const s = z.string().parse('a');\n${SCREENS}` }, 'ui_bundle_zod'],
    ['runtimeがhostedでない', { ...appFiles({ ...MANIFEST, runtime: 'bundled', ui: [] }) }, 'app_runtime_not_hosted'],
    ['src/hosted.tsとsrc/server/index.tsがない', { 'src/index.ts': declarationOf({ ...MANIFEST, ui: [] }) }, 'app_entry_missing'],
    ['src/server/index.tsに既定のエクスポートがない', { 'src/index.ts': declarationOf({ ...MANIFEST, ui: [] }), 'src/server/index.ts': 'export const server = 1;\n' }, 'No matching export'],
  ])('%sときは作らないこと', { timeout: 60_000 }, async (_, files, code) => {
    put(files);
    expect(await build()).toBe(1);
    expect(lines.join('\n')).toContain(code);
  });
});

describe('tunasand check', () => {
  it('作ったdist/を通すこと', { timeout: 60_000 }, async () => {
    put({ ...appFiles(MANIFEST), 'src/screens.tsx': SCREENS });
    expect(await build()).toBe(0);
    expect(await check()).toBe(0);
    expect(lines).toContain(`checked: ${join(dir, 'dist')}`);
  });

  it('コードの束の読み込みが失敗する（宣言と処理の名前の過不足）dist/を拒むこと', async () => {
    put({ 'dist/tunasand-app.json': JSON.stringify({ manifest_version: 1, runtime: 'hosted', ja: { label: 'k' } }), 'dist/build/server/index.js': "throw new Error('code_route_unhandled: list');" });
    expect(await check()).toBe(2);
    expect(lines.join('\n')).toContain('app_server_unreadable');
    expect(lines.join('\n')).toContain('code_route_unhandled: list');
  });

  it('ビルドしていなければapp_not_builtで止まること', async () => {
    expect(await check()).toBe(1);
    expect(lines.join('\n')).toContain('app_not_built');
  });

  it('スキーマに通らないマニフェストと、Nodeのモジュールと外のURLを読む画面の束を拒むこと', async () => {
    put({ 'dist/tunasand-app.json': JSON.stringify({ ...MANIFEST, unknown_key: 1 }), 'dist/ui/index.js': "import 'node:fs';\nimport('https://cdn.example/x.js');\nexport {};" });
    expect(await check()).toBe(2);
    const text = lines.join('\n');
    expect(text).toContain(`${dist('tunasand-app.json')}: / (additionalProperties`);
    expect(text).toContain('[node_import] node:fs');
    expect(text).toContain('[remote_import] https://cdn.example/x.js');
  });

  it('--manifestのファイルだけを検査すること', async () => {
    put({ 'site/tunasand-app.json': JSON.stringify({ $schema: './node_modules/@tunasand/spec/schemas/tunasand-app.schema.json', manifest_version: 1, runtime: 'hosted', ja: { label: 'サイト' } }) });
    expect(await check('--manifest', join(dir, 'site', 'tunasand-app.json'))).toBe(0);
  });

  it('template.jsonのあるディレクトリは、dist/なしで文書の形だけを検査して通すこと', async () => {
    put({ 'template.json': JSON.stringify(TEMPLATE) });
    expect(await check()).toBe(0);
    expect(lines).toEqual([`checked: ${join(dir, 'template.json')}`]);
  });

  it('形の違うテンプレートの文書を箇所つきで拒み、読めない文書はtemplate_unreadableで止まること', async () => {
    const file = join(dir, 'template.json');
    put({ 'template.json': JSON.stringify({ ...TEMPLATE, version: 0, apps: { articles: {} }, extra: true }) });
    expect(await check()).toBe(2);
    expect(lines).toEqual(expect.arrayContaining([expect.stringContaining(`${file}: /extra (additionalProperties`), expect.stringContaining(`${file}: /version (minimum`), expect.stringContaining(`${file}: /apps (pattern`)]));
    lines.length = 0;
    put({ 'template.json': '{' });
    expect(await check()).toBe(1);
    expect(lines).toEqual([`template_unreadable: ${file}`]);
  });

  it('port.jsonのあるディレクトリは、dist/なしで文書の形だけを検査して通すこと', async () => {
    put({ 'port.json': JSON.stringify(PORT) });
    expect(await check()).toBe(0);
    expect(lines).toEqual([`checked: ${join(dir, 'port.json')}`]);
  });

  it('形の違うポートの文書を箇所つきで拒み、読めない文書はport_unreadableで止まること', async () => {
    const file = join(dir, 'port.json');
    const dimension = { key: 'k', from: 'input', pointer: '/k' };
    const [usage] = PORT.operations.transcribe.usage;
    const operations = { transcribe: { ...PORT.operations.transcribe, usage: [{ ...usage, unit: 'seconds', dimensions: Array.from({ length: 5 }, () => dimension) }] } };
    put({ 'port.json': JSON.stringify({ ...PORT, operations, provide: { meters: [{ usage: 'audio_minutes' }] }, major: 0, extra: true }) });
    expect(await check()).toBe(2);
    expect(lines).toEqual(expect.arrayContaining([
      expect.stringContaining(`${file}: /extra (additionalProperties`),
      expect.stringContaining(`${file}: /major (minimum`),
      expect.stringContaining(`${file}: /operations/transcribe/usage/0/unit (enum`),
      expect.stringContaining(`${file}: /operations/transcribe/usage/0/dimensions (maxItems`),
      expect.stringContaining(`${file}: /provide/meters/0 (required`),
    ]));
    lines.length = 0;
    put({ 'port.json': '{' });
    expect(await check()).toBe(1);
    expect(lines).toEqual([`port_unreadable: ${file}`]);
  });

  it('port.jsonのあるディレクトリでも--manifestは、そのマニフェストだけを検査すること', async () => {
    put({ 'port.json': JSON.stringify(PORT), 'site/tunasand-app.json': JSON.stringify({ manifest_version: 1, runtime: 'hosted', ja: { label: 'サイト' } }) });
    expect(await check('--manifest', join(dir, 'site', 'tunasand-app.json'))).toBe(0);
    expect(lines).toEqual([`checked: ${join(dir, 'site', 'tunasand-app.json')}`]);
  });

  it.each([[['--unknown', 'x']], [['--dir']], [['--dir', 'a', '--dir', 'b']]])('引数 %j は使い方を出して終わること', async (argv) => {
    expect(await runAppCli('check', argv, {})).toBe(1);
    expect(lines.join('\n')).toContain('usage');
  });
});

describe('マニフェストの検査', () => {
  const document = { manifest_version: 1, runtime: 'hosted', capabilities: { document_request: ['submit'] }, hosting: { database: ['SESSIONS'] }, ja: { label: 'サイト', description: '公式サイト' } };
  const pathsOf = (value: unknown) => manifestProblems(value).map((p) => p.path);

  it('`@tunasand/spec`のスキーマに通る文書は問題がないこと', () => {
    expect(pathsOf(document)).toEqual([]);
    expect(pathsOf({ $schema: './node_modules/@tunasand/spec/schemas/tunasand-app.schema.json', ...document })).toEqual([]);
  });

  it.each([
    ['知らない項目', { ...document, unknown_key: 1 }, '/'],
    ['値の候補の外', { ...document, runtime: 'site' }, '/runtime'],
    ['必須の項目がない', { ...document, ja: {} }, '/ja'],
    ['オブジェクトでない文書', null, '/'],
    ['経路の引数の名前が[a-z][a-z0-9_]*でない', { ...document, routes: [{ method: 'GET', path: '/students/:endUser' }] }, '/routes/0/path'],
  ])('%sを拒むこと', (_, value, path) => {
    expect(pathsOf(value)).toContain(path);
  });
});
