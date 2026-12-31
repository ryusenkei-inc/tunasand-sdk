import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sha256Hex, SITE_CODE_WARN_BYTES, SITE_IMAGE_WARN_BYTES, siteDigestOf, siteIndexJson } from './format/siteIndex.ts';
import { buildArtifact, readArtifact, writeArtifact } from './artifact.ts';
import { type SiteBuild, siteBuildOf } from '../../app/build.ts';
import { dotenvValues, runSiteBuildCli } from './site.ts';
import { contentTypeOf, isTextType } from './content-type.ts';
import { findingText } from './labels.ts';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'artifact-')); });
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const put = (files: Readonly<Record<string, string | Uint8Array>>) => {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
};
const SITE = {
  'server/entry.mjs': "import './chunks/b.mjs';\nexport default async () => new Response('ok');",
  'server/chunks/b.mjs': 'export const b = 1;',
  'client/index.html': '<p>top</p>',
  'client/500.html': '<p>500</p>',
  'client/_astro/a.css': 'a{}',
};
const BUILD: SiteBuild = { version: 1, entry: 'entry.mjs', server: 'server', client: 'client', pages: { 'index.html': '/', '500.html': '/500' },
  errors: { 500: '/500' }, immutable: ['/_astro/'] };
const none = { values: [], localPaths: [] };
const build = (over: Partial<SiteBuild> = {}) =>
  buildArtifact({ dir, build: { ...BUILD, ...over }, manifestVersion: 2, targets: none });
const found = async (files: Readonly<Record<string, string | Uint8Array>>, over: Partial<SiteBuild> = {}) => {
  put({ ...SITE, ...files });
  const { artifact, findings } = await build(over);
  expect(artifact === null).toBe(findings.length > 0);
  for (const f of findings) expect(findingText(f)).toMatch(/\[[a-z_]+\] .{8,}/);
  return findings.map(({ problem, file, line, detail }) => `${file}:${line} ${problem === 'index' ? `index ${detail}` : problem}`);
};

describe('成果物の作成', () => {
  it('索引、実体、束を作る', async () => {
    put(SITE);
    const { artifact } = await build();
    const { index, contents, bundle } = artifact!;
    expect(index.modules.map((m) => [m.path, m.type])).toEqual([['chunks/b.mjs', 'js'], ['entry.mjs', 'js']]);
    expect(index.files.map((f) => [f.path, f.content_type, f.immutable])).toEqual([
      ['/', 'text/html; charset=utf-8', false], ['/500', 'text/html; charset=utf-8', false], ['/_astro/a.css', 'text/css; charset=utf-8', true],
    ]);
    expect(index).toMatchObject({ version: 1, runtime: 'web-1', entry: 'entry.mjs', errors: { 500: '/500' }, manifest_version: 2 });
    expect(Buffer.from(bundle).toString()).toBe(SITE['server/chunks/b.mjs'] + SITE['server/entry.mjs']);
    for (const { sha256, bytes } of [...index.modules, ...index.files]) {
      const body = contents.get(sha256)!();
      expect([await sha256Hex(body), body.byteLength]).toEqual([sha256, bytes]);
    }
    // 変数、秘密値、互換の設定、オリジンを持たない
    expect(Object.keys(index).sort()).toEqual(['entry', 'errors', 'files', 'graphql_documents', 'manifest_version', 'migrations', 'modules', 'runtime', 'version']);
  });

  it('経路の規則を、パスを正規の形に、ヘッダーの名前を小文字にして索引に入れる', async () => {
    put(SITE);
    const filename = encodeURIComponent('【Example Site】月3万円完全ロードマップ.pdf');
    const { artifact } = await build({ rules: {
      headers: [{ path: '/ダウンロード/*', headers: { 'Content-Disposition': `inline; filename*=UTF-8''${filename}`, 'Cache-Control': 'max-age=3600' } as never }],
      redirects: [{ path: '/old', to: '/', status: 301 }],
      media: [{ path: '/ダウンロード/roadmap.pdf', collection: 'downloads', record: 'roadmap', field: 'file' }],
    } });
    const { rules } = artifact!.index;
    expect(rules?.headers[0]).toEqual({ path: `/${encodeURIComponent('ダウンロード')}/*`, headers: { 'content-disposition': `inline; filename*=UTF-8''${filename}`, 'cache-control': 'max-age=3600' } });
    expect(rules?.media[0]?.path).toBe(`/${encodeURIComponent('ダウンロード')}/roadmap.pdf`);
    expect(rules?.redirects).toEqual([{ path: '/old', to: '/', status: 301 }]);
  });

  it('%符号化したパス（レコードの_path）と復号した文字のパスを、ページ、失敗の応答、変わらないファイル、規則で同じ正規の形にする', async () => {
    put({ ...SITE, 'client/post.html': '<p>記事</p>', 'client/記事/a.css': 'a{}' });
    const encoded = `/${encodeURIComponent('記事')}/${encodeURIComponent('春(2026)')}`;
    const { artifact } = await build({
      pages: { ...BUILD.pages, 'post.html': encoded },
      errors: { 500: '/500' },
      immutable: [`/${encodeURIComponent('記事')}/`],
      rules: { redirects: [{ path: '/記事/春(2026)/old', to: '/', status: 301 }, { path: `${encoded}/older`, to: '/', status: 301 }] },
    });
    const { files, rules } = artifact!.index;
    const canonical = `/${encodeURIComponent('記事')}/${encodeURIComponent('春')}(2026)`;
    expect(files.map((f) => [f.path, f.immutable])).toContainEqual([canonical, true]);
    expect(files.map((f) => [f.path, f.immutable])).toContainEqual([`/${encodeURIComponent('記事')}/a.css`, true]);
    expect(rules?.redirects.map((r) => r.path)).toEqual([`${canonical}/old`, `${canonical}/older`]);
  });

  it.each([
    ['区間に/を符号化したもの', '/a%2Fb'],
    ['%符号化の誤り', '/100%'],
  ])('ページのパスが%sなら作らないこと', async (_, page) => {
    expect(await found({ 'client/post.html': '<p>記事</p>' }, { pages: { ...BUILD.pages, 'post.html': page } })).toEqual(['post.html:0 file_path']);
  });

  it.each([
    [{ headers: [{ path: '/*', headers: { 'set-cookie': 'a=1' } }] }, 'rules.headers[0].headers.set-cookie:0 index header_not_allowed'],
    [{ redirects: [{ path: '/a', to: '//evil.example', status: 301 }] }, 'rules.redirects[0].to:0 index invalid_redirect'],
    [{ media: [{ path: '/', collection: 'downloads', record: 'r', field: 'file' }] }, 'rules.media[0].path:0 index duplicate_path'],
  ])('正しくない規則 %j は成果物を作らない', async (rules, expected) => {
    expect(await found({}, { rules: rules as SiteBuild['rules'] })).toEqual([expected]);
  });

  it('同じ出力からは、同じ成果物になる', async () => {
    put(SITE);
    const [one, two] = [await build(), await build()];
    expect(await siteDigestOf(one.artifact!.index)).toBe(await siteDigestOf(two.artifact!.index));
  });

  it('静的ファイルのないサイトと、wasm などのモジュール', async () => {
    put({ 'server/entry.mjs': "import './m/x.wasm';\nexport default 1;", 'server/m/x.wasm': new Uint8Array([0]), 'server/t.txt': 't', 'server/d.bin': 'd' });
    const { artifact } = await buildArtifact({ dir, build: { version: 1, entry: 'entry.mjs', server: 'server' }, manifestVersion: 1, targets: none });
    expect(artifact!.index.modules.map((m) => [m.path, m.type])).toEqual([['d.bin', 'data'], ['entry.mjs', 'js'], ['m/x.wasm', 'wasm'], ['t.txt', 'text']]);
    expect(artifact!.index.files).toEqual([]);
  });

  it.each<readonly [string, Readonly<Record<string, string>>, Partial<SiteBuild>, readonly string[]]>([
    ['コードの検査', { 'server/c.mjs': "a;\nimport 'node:fs';" }, {}, ['c.mjs:2 node_import']],
    ['入口の default', { 'server/entry.mjs': 'export const a = 1;' }, {}, ['entry.mjs:1 no_default_export']],
    ['コードの秘密値', { 'server/c.mjs': `const a = "ghp_${'a'.repeat(36)}";` }, {}, ['c.mjs:1 token']],
    ['静的ファイルの秘密値', { 'client/a.js': `const a = "ghp_${'a'.repeat(36)}";` }, {}, ['a.js:1 token']],
    ['開発のオリジン', { 'client/sitemap.xml': '<loc>http://localhost:4321/</loc>' }, {}, ['sitemap.xml:1 local_origin']],
    ['開発のオリジン（画面のコード）', { 'client/a.js': 'const a = "http://localhost:4321/";' }, {}, []],
    ['オリジン', { 'client/a.html': 'https://www.example.com/' }, { origins: ['https://www.example.com'] }, ['a.html:1 origin']],
    ['source map', { 'server/a.mjs.map': '{}', 'client/a.js.map': '{}' }, {}, ['a.mjs.map:0 map_file', 'a.js.map:0 map_file']],
    ['秘密値のファイル', { 'client/.env': 'A=1', 'client/.env.production': 'A=1', 'client/deep/server.pem': 'x', 'server/.dev.vars': 'x' }, {},
      ['.dev.vars:0 secret_file', '.env:0 secret_file', '.env.production:0 secret_file', 'deep/server.pem:0 secret_file']],
    ['.git', { 'client/.git/config': 'x' }, {}, ['.git:0 secret_file']],
    ['ほかの基盤の設定', { 'client/_headers': 'x', 'client/_redirects': 'x', 'client/a/_headers': 'x' }, {}, ['_headers:0 unused_file', '_redirects:0 unused_file']],
    ['コードの種類', { 'server/wrangler.json': '{}', 'server/README': 'x' }, {}, ['README:0 unsupported_module', 'wrangler.json:0 unsupported_module']],
    ['コードの名前', { 'server/日本.mjs': 'x' }, {}, ['日本.mjs:0 module_path']],
    ['静的ファイルの名前', { 'client/a#b.txt': 'x' }, {}, ['a#b.txt:0 file_path']],
    ['ないページ', {}, { pages: { ...BUILD.pages, 'none.html': '/none' } }, ['none.html:0 missing_page']],
    ['ないディレクトリ', {}, { client: 'none', pages: {}, errors: {} }, ['none:0 missing_dir']],
    ['ない失敗のページ', {}, { errors: { 404: '/404' } }, ['errors.404:0 index missing_error_file']],
    ['重なる URL', {}, { pages: { ...BUILD.pages, '500.html': '/' } }, ['/:0 index duplicate_path']],
    ['ない入口', {}, { entry: 'none.mjs' }, ['entry:0 index missing_entry']],
  ])('%s', async (_, files, over, expected) => expect(await found(files, over)).toEqual(expected));

  it('リンクを入れない', async () => {
    put(SITE);
    const outside = mkdtempSync(join(tmpdir(), 'outside-'));
    writeFileSync(join(outside, 'secret.txt'), 'x');
    symlinkSync(outside, join(dir, 'client', 'link'), 'junction');
    expect((await build()).findings).toMatchObject([{ problem: 'linked_file', file: 'link' }]);
    rmSync(outside, { recursive: true, force: true });
  });

  it('確認済みの式だけを通し、当たらない宣言を拒む', async () => {
    const files = { 'server/c.mjs': "const f = () => { new  Function(body) };\nconst g = () => import('node:stream');\nconst h = () => eval(x);" };
    const one = (problem: string, code: string) => ({ problem, code, reason: 'r' });
    expect(await found(files)).toEqual(['c.mjs:1 eval', 'c.mjs:2 node_import', 'c.mjs:3 eval']);
    const all = [one('eval', 'new Function(body)'), one('node_import', "import('node:stream')"), one('eval', 'eval(x)')];
    expect(await found(files, { reviewed: all })).toEqual([]);
    expect((await build({ reviewed: all })).reviewed.map(({ file, line, reason, code }) => [file, line, code, reason])).toEqual([
      ['c.mjs', 1, 'new Function(body)', 'r'], ['c.mjs', 2, "import('node:stream')", 'r'], ['c.mjs', 3, 'eval(x)', 'r']]);
    expect(await found(files, { reviewed: all.slice(0, 2) })).toEqual(['c.mjs:3 eval']);
    expect(await found(files, { reviewed: [...all, one('eval', 'other()')] })).toEqual(['eval:0 unused_review']);
    expect(await found(files, { reviewed: [...all.slice(1), one('wasm_compile', 'new Function(body)')] })).toEqual(['c.mjs:1 eval', 'wasm_compile:0 unused_review']);
    // アダプターが知っている式（known）は、当たらなくても拒まない
    expect(await found(files, { reviewed: [all[0]!, all[2]!], known: [all[1]!, one('eval', 'other()')] })).toEqual([]);
    // 読み込みのときに必ず通るものと、ほかの種類は、確認済みにできない
    const other = { 'server/c.mjs': "import 'node:stream';\nimport('cloudflare:workers');" };
    expect(await found(other, { reviewed: [one('node_import', 'node:stream'), one('platform_import', 'cloudflare:workers')] }))
      .toEqual(['c.mjs:1 node_import', 'c.mjs:2 platform_import', 'node_import:0 unused_review', 'platform_import:0 unused_review']);
  });
});

describe('マイグレーション', () => {
  it('データベースごとのマイグレーションを、索引と実体に含める', async () => {
    put({ ...SITE, 'migrations/DATA/0001_init.sql': 'CREATE TABLE notes (body TEXT);', 'migrations/DATA/0002_more.sql': 'CREATE INDEX notes_body ON notes (body);' });
    const { artifact } = await build({ migrations: 'migrations' });
    expect(artifact!.index.migrations?.map((m) => `${m.database}/${m.name}`)).toEqual(['DATA/0001_init.sql', 'DATA/0002_more.sql']);
    const sql = new TextDecoder().decode(artifact!.contents.get(artifact!.index.migrations![0]!.sha256)!());
    expect(sql).toBe('CREATE TABLE notes (body TEXT);');
    writeArtifact(artifact!, join(dir, 'out'));
    const read = await readArtifact(join(dir, 'out'));
    expect(read.index.migrations).toHaveLength(2);
  });

  it('名前の形と使えない文を拒む', async () => {
    expect(await found({ 'migrations/DATA/init.sql': 'SELECT 1;', 'migrations/DATA/0001_tx.sql': 'BEGIN; CREATE TABLE a (v TEXT); COMMIT;',
      'migrations/0001_flat.sql': 'SELECT 1;' }, { migrations: 'migrations' })).toEqual(['0001_flat.sql:0 migration', 'DATA/0001_tx.sql:0 migration', 'DATA/init.sql:0 migration']);
  });

  it('データベースの宣言の名前の形でないものを拒む', async () => {
    expect(await found({ 'migrations/data/0001_a.sql': 'SELECT 1;' }, { migrations: 'migrations' })).toEqual(['data/0001_a.sql:0 index invalid_migration']);
  });
});

describe('成果物の書き出しと読み取り', () => {
  const written = async () => {
    put(SITE);
    const { artifact } = await build();
    const out = join(dir, 'out');
    writeArtifact(artifact!, out);
    return { artifact: artifact!, out };
  };

  it('書いたものを読める', async () => {
    const { artifact, out } = await written();
    expect(readdirSync(out).sort()).toEqual(['blobs', 'bundle', 'index.json']);
    expect(readFileSync(join(out, 'index.json'), 'utf8')).toBe(siteIndexJson(artifact.index));
    const read = await readArtifact(out);
    expect(read.index).toEqual(artifact.index);
    expect(read.code).toEqual({ main: 'entry.mjs', bundle: { sha256: await sha256Hex(artifact.bundle), bytes: artifact.bundle.byteLength },
      modules: [{ ...artifact.index.modules[0]!, start: 0 }, { ...artifact.index.modules[1]!, start: artifact.index.modules[0]!.bytes }] });
    expect(Buffer.from(read.blob(artifact.index.files[0]!.sha256)).toString()).toBe('<p>top</p>');
  });

  it('前の成果物と替え、残りを置かない。ディレクトリを改名しない（Windows の EPERM）', async () => {
    const { artifact, out } = await written();
    writeFileSync(join(out, 'blobs', 'old'), 'x');
    const before = statSync(out).ino;
    writeArtifact(artifact, out);
    expect(existsSync(join(out, 'blobs', 'old'))).toBe(false);
    expect(statSync(out).ino).toBe(before);
    expect(readdirSync(dir).filter((n) => n.startsWith('out'))).toEqual(['out']);
    expect((await readArtifact(out)).index).toEqual(artifact.index);
  });

  it('成果物でないものがあるディレクトリを消さない', async () => {
    const { artifact, out } = await written();
    writeFileSync(join(out, 'mine.txt'), 'x');
    expect(() => writeArtifact(artifact, out)).toThrow('out_not_artifact');
    expect(existsSync(join(out, 'mine.txt'))).toBe(true);
  });

  it('書けなければ、前の成果物を残す', async () => {
    const { artifact, out } = await written();
    const failing = new Map([['x', (): Uint8Array => { throw new Error('read'); }]]);
    expect(() => writeArtifact({ ...artifact, contents: failing }, out)).toThrow('read');
    expect((await readArtifact(out)).index).toEqual(artifact.index);
    expect(readdirSync(dir).filter((n) => n.startsWith('out'))).toEqual(['out']);
  });

  it.each([
    ['ない索引', (out: string) => rmSync(join(out, 'index.json')), 'invalid_artifact: index.json'],
    ['変えた索引', (out: string) => writeFileSync(join(out, 'index.json'), `${readFileSync(join(out, 'index.json'), 'utf8')}\n`), 'invalid_artifact: not_canonical'],
    ['変えた束', (out: string) => writeFileSync(join(out, 'bundle'), 'x'), 'invalid_artifact: bundle'],
    ['長さの違う実体', (out: string) => writeFileSync(join(out, 'blobs', readdirSync(join(out, 'blobs'))[0]!), 'x'), 'invalid_artifact: blobs/'],
    ['ない実体', (out: string) => rmSync(join(out, 'blobs', readdirSync(join(out, 'blobs'))[0]!)), 'invalid_artifact: blobs/'],
  ])('%s を拒む', async (_, change, message) => {
    const { out } = await written();
    change(out);
    await expect(readArtifact(out)).rejects.toThrow(message);
  });

  it('長さの違う索引を拒む', async () => {
    const { artifact, out } = await written();
    const [first, ...rest] = artifact.index.files;
    writeFileSync(join(out, 'index.json'), siteIndexJson({ ...artifact.index, files: [{ ...first!, bytes: first!.bytes + 1 }, ...rest] }));
    await expect(readArtifact(out)).rejects.toThrow(`blobs/${first!.sha256}`);
  });

  it('長さが同じで中身の違う実体を拒む', async () => {
    const { artifact, out } = await written();
    const { sha256, bytes } = artifact.index.files[0]!;
    writeFileSync(join(out, 'blobs', sha256), 'x'.repeat(bytes));
    await expect(readArtifact(out)).rejects.toThrow(`blobs/${sha256}`);
  });
});

describe('tunasand-build.json', () => {
  it('正しい形だけを読む', () => {
    expect(siteBuildOf(BUILD)).toEqual(BUILD);
    const review = { problem: 'eval', code: 'x', reason: 'r' };
    expect(siteBuildOf({ ...BUILD, reviewed: [review], known: [review], origins: ['https://a.example'], rules: { redirects: [] } })).not.toBeNull();
    for (const bad of [null, [], 'x', { ...BUILD, version: 2 }, { ...BUILD, extra: 1 }, { ...BUILD, entry: '' }, { ...BUILD, entry: undefined }, { ...BUILD, server: '../x' },
      { ...BUILD, server: '/x' }, { ...BUILD, server: 'C:/x' }, { ...BUILD, client: 'a\\b' }, { ...BUILD, client: 1 }, { ...BUILD, pages: [] }, { ...BUILD, pages: { a: 1 } },
      { ...BUILD, errors: 'x' }, { ...BUILD, immutable: [''] }, { ...BUILD, immutable: 'x' }, { ...BUILD, origins: [1] }, { ...BUILD, reviewed: {} },
      { ...BUILD, reviewed: [{ ...review, reason: ' ' }] }, { ...BUILD, reviewed: [{ ...review, more: 'x' }] }, { ...BUILD, reviewed: [{ problem: 'eval', code: 'x' }] },
      { ...BUILD, reviewed: [null] }, { ...BUILD, known: [{ problem: 'eval', code: 'x' }] }, { ...BUILD, reviewed: [{ ...review, code: 1 }] },
      { ...BUILD, rules: [] }, { ...BUILD, rules: null }]) expect([bad, siteBuildOf(bad)]).toEqual([bad, null]);
  });
});

describe('CLI', () => {
  const io = () => {
    const lines: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((s: string) => { lines.push(s); });
    vi.spyOn(console, 'error').mockImplementation((s: string) => { lines.push(s); });
    return lines;
  };
  const from = () => ['--from', join(dir, 'tunasand-build.json'), '--out', join(dir, 'out'), '--env-dir', dir];

  it('作って、ハッシュと大きさを出す', async () => {
    const lines = io();
    put({ ...SITE, 'tunasand-build.json': JSON.stringify(BUILD) });
    expect(await runSiteBuildCli(['build', ...from(), '--manifest-version', '3'], {})).toBe(0);
    const { index } = await readArtifact(join(dir, 'out'));
    expect(index.manifest_version).toBe(3);
    expect(lines.join('\n')).toContain(await siteDigestOf(index));
  });

  it('コードが大きさの目安を超えたら、警告を出して作る', async () => {
    const lines = io();
    put({ ...SITE, 'server/chunks/b.mjs': `export const b = '${'x'.repeat(SITE_CODE_WARN_BYTES)}';`, 'tunasand-build.json': JSON.stringify(BUILD) });
    expect(await runSiteBuildCli(['build', ...from(), '--manifest-version', '3'], {})).toBe(0);
    expect(lines.filter((l) => l.startsWith('warning: code_large'))).toHaveLength(1);
    const small = io();
    put({ ...SITE, 'tunasand-build.json': JSON.stringify(BUILD) });
    expect(await runSiteBuildCli(['build', ...from(), '--manifest-version', '3'], {})).toBe(0);
    expect(small.some((l) => l.startsWith('warning:'))).toBe(false);
  });

  it('画像が大きさの目安を超えたら、ファイルごとに警告を出して作る（SVG は数えない）', async () => {
    const lines = io();
    const big = 'x'.repeat(SITE_IMAGE_WARN_BYTES + 1);
    put({ ...SITE, 'client/hero.png': big, 'client/logo.svg': big, 'client/small.png': 'x', 'tunasand-build.json': JSON.stringify(BUILD) });
    expect(await runSiteBuildCli(['build', ...from(), '--manifest-version', '3'], {})).toBe(0);
    expect(lines.filter((l) => l.startsWith('warning: asset_large'))).toEqual([expect.stringContaining('/hero.png')]);
  });

  it('予約のパス（/_tunasand/ の下）のファイルは、ファイルごとに警告を出して作る', async () => {
    const lines = io();
    put({ ...SITE, 'client/_tunasand/sw.js': 'x', 'client/_tunasandx.js': 'x', 'tunasand-build.json': JSON.stringify(BUILD) });
    expect(await runSiteBuildCli(['build', ...from(), '--manifest-version', '3'], {})).toBe(0);
    expect(lines.filter((l) => l.startsWith('warning: reserved_path'))).toEqual([expect.stringContaining('/_tunasand/sw.js')]);
  });

  it('永続化クエリの一覧を、ID の順に索引に含める', async () => {
    io();
    const documents = ['{ b }', '{ a }'];
    const idOf = (d: string) => `sha256:${createHash('sha256').update(d).digest('hex')}`;
    put({ ...SITE, 'tunasand-build.json': JSON.stringify(BUILD), 'persisted-documents.json': JSON.stringify(Object.fromEntries(documents.map((d) => [idOf(d), d]))) });
    expect(await runSiteBuildCli(['build', ...from(), '--manifest-version', '3', '--graphql-documents', join(dir, 'persisted-documents.json')], {})).toBe(0);
    const { index } = await readArtifact(join(dir, 'out'));
    expect(index.graphql_documents).toEqual(documents.map((d) => ({ id: idOf(d), document: d })).sort((a, b) => (a.id < b.id ? -1 : 1)));
  });

  it('誤りがあれば、直し方を出し、作らない。環境の値は、名前だけを出す', async () => {
    const lines = io();
    put({ ...SITE, 'tunasand-build.json': JSON.stringify(BUILD), '.env': 'A=1\nDATA="very-secret" # c\nPUBLIC_X=public-value\n', 'client/a.txt': 'very-secret public-value',
      'client/b.txt': 'named-secret' });
    expect(await runSiteBuildCli(['build', ...from(), '--manifest-version', '3'], { API_KEY: 'named-secret', OTHER: 'other-value' })).toBe(2);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^a\.txt:1 \[environment_value\] 環境の値 DATA \(\.env\) /);
    expect(lines[1]).toMatch(/^b\.txt:1 \[environment_value\] 環境の値 API_KEY /);
    expect(lines.join('')).not.toMatch(/very-secret|named-secret/);
    expect(existsSync(join(dir, 'out'))).toBe(false);
  });

  it.each([['作ったとき', '3', {}, 0], ['作らなかったとき', '3', { 'server/d.mjs': "import 'node:fs';" }, 2]])('%s も、宣言で通したものを一覧で出す', async (_, version, files, code) => {
    const lines = io();
    const reviewed = [{ problem: 'eval', code: 'eval(x)', reason: '通らない分岐' }];
    put({ ...SITE, 'server/c.mjs': 'const f = () => eval(x);', ...files, 'tunasand-build.json': JSON.stringify({ ...BUILD, reviewed }) });
    expect(await runSiteBuildCli(['build', ...from(), '--manifest-version', version], {})).toBe(code);
    expect(lines[0]).toContain('reviewed: 1 件');
    expect(lines[0]).toContain('実行の境界は実行環境のまま');
    expect(lines[0]).toContain('c.mjs:1 [eval] eval(x) — 通らない分岐');
  });

  it('宣言がなければ、一覧を出さない', async () => {
    const lines = io();
    put({ ...SITE, 'tunasand-build.json': JSON.stringify(BUILD) });
    await runSiteBuildCli(['build', ...from(), '--manifest-version', '3'], {});
    expect(lines.join('')).not.toContain('reviewed');
  });

  it('ビルドした PC のホームのパスを探す', async () => {
    const lines = io();
    put({ ...SITE, 'tunasand-build.json': JSON.stringify(BUILD), 'server/c.mjs': `const a = ${JSON.stringify((await import('node:os')).homedir())};` });
    expect(await runSiteBuildCli(['build', ...from(), '--manifest-version', '3'], {})).toBe(2);
    expect(lines[0]).toContain('[local_path]');
  });

  it.each([
    [['build'], 'usage'], [['build', '--manifest-version', '0'], 'usage'], [['build', '--manifest-version', '1.5'], 'usage'], [['build', '--unknown', '1'], 'usage'],
    [['build', '--manifest-version', '1', '--manifest-version', '2'], 'usage'], [['build', '--manifest-version'], 'usage'], [['build', 'x', 'y'], 'usage'],
    [['build', '--out', '--x', '--manifest-version', '1'], 'usage'],
    [['build', '--manifest-version', '1', '--from', 'none.json'], 'none.json がない'],
  ])('%j は、使い方か理由を出して終わる', async (argv, message) => {
    const lines = io();
    expect(await runSiteBuildCli(argv, {})).toBe(1);
    expect(lines.join('\n')).toContain(message);
  });

  it('形の正しくない tunasand-build.json', async () => {
    const lines = io();
    for (const text of ['{', '{}']) {
      put({ 'tunasand-build.json': text });
      expect(await runSiteBuildCli(['build', ...from(), '--manifest-version', '1'], {})).toBe(1);
    }
    expect(lines.join('\n')).toContain('形が正しくない');
  });

  it('.env を読む', () => {
    put({ '.env': 'A=1\r\n# C=3\nexport B = "two # 2" # x\nD=\'d\'\nE=e # c\nbad line\n', '.env.local': 'A=other', '.dev.vars': 'V=v', '.env.example': 'S=s', 'x.env': 'N=n' });
    expect(dotenvValues(dir)).toEqual({ 'A (.env)': '1', 'B (.env)': 'two # 2', 'D (.env)': 'd', 'E (.env)': 'e', 'A (.env.local)': 'other', 'V (.dev.vars)': 'v' });
  });
});

describe('Content-Type', () => {
  it.each([['a.html', 'text/html; charset=utf-8'], ['A.CSS', 'text/css; charset=utf-8'], ['a.svg', 'image/svg+xml; charset=utf-8'], ['a.woff2', 'font/woff2'],
    ['a.tar.gz', 'application/octet-stream'], ['a', 'application/octet-stream'], ['a.constructor', 'application/octet-stream']])('%s は %s', (path, type) => {
    expect(contentTypeOf(path)).toBe(type);
    expect(isTextType(type)).toBe(type.includes('charset'));
  });
});
