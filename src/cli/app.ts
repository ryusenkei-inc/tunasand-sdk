import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { build as esbuild } from 'esbuild';
import schema from '@tunasand/spec/schemas/tunasand-app.schema.json' with { type: 'json' };
import { type AppManifest, type AppManifestDocument, manifestDocumentOf } from '../app/manifest.ts';
import { BUILD_FILE } from '../app/build.ts';
import { drawsCode, drawsFrame } from '../internal/screens.ts';
import { buildSite } from './artifact/site.ts';
import { checkCode, type CodeProblem } from './artifact/check-code.ts';
import { manifestWithoutSchema } from './artifact/manifest.ts';
import type { DocumentProblem } from './document.ts';
import { portDocumentOf, portFileOf } from './port.ts';
import { templateDocumentOf, templateFileOf } from './template.ts';

/* tunasand build と tunasand check（package.json の bin tunasand のサブコマンド。--dir のアプリ1つが対象）
   - build: 実行の入口（既定のエクスポートがコード、app がマニフェスト、runtime は hosted だけ）を束ね、<dir>/dist/ を作り直す
     入口は <dir>/src/hosted.ts で、なければ既定の入口（<dir>/src/server/index.ts の既定のエクスポートの AppServer を appServerCode で変換し、その app を出す）
     app は src/index.ts の defineApp が作った完全なマニフェストを持つ app をそのまま出す
     dist/tunasand-app.json: 登録の形のマニフェスト
     dist/app.json: アプリの短い名前（入口の app の name。tunasand publish が登録簿のアプリを引く）
     dist/build/: コードの束（server/index.js）と tunasand-build.json
     dist/artifact/: サイトの成果物（tunasand site build と同じ buildSite）
     dist/ui/: 画面のコード（src/screens.tsx の束 index.js。マニフェストに画面のコードで描く画面があるアプリだけ。束に zod を入れない）
   - build と check は、コードの束（appServerCode の組み立て）を読んで、宣言と処理の名前の過不足を検査する
   - check: dist/ を読み、tunasand-app.json をマニフェストの JSON Schema（@tunasand/spec、SDK の束に含める）に当て、画面の束とコードの束の読み込みを検査する
     --manifest <tunasand-app.json> はそのマニフェストだけを検査する（サイト）
     テンプレートのディレクトリ（template.json がある）とポートのディレクトリ（port.json がある）は、文書の形だけを検査する（template.ts、port.ts）
   - 公開は tunasand publish（dist/ を読む、login.ts） */

export const APP_EXIT_CODES = { ok: 0, failed: 1, refused: 2 } as const satisfies Readonly<Record<string, number>>;

/** ビルドの出力（アプリのディレクトリからのパス。tunasand publish も読む） */
export const APP_DIST = { dir: 'dist', manifest: 'tunasand-app.json', app: 'app.json', build: 'build', artifact: 'artifact', ui: 'ui' } as const;

const ENTRY = 'index.js';
/** アプリの入口（declaration は app の宣言だけ、hosted はコードと経路を足したマニフェスト、server は hosted がないときの既定の入口が読むサーバーの側） */
export const APP_ENTRIES = { declaration: join('src', 'index.ts'), hosted: join('src', 'hosted.ts'), server: join('src', 'server', 'index.ts') } as const;

/** 既定の実行の入口（アプリのディレクトリで解く。src/server/index.ts の既定のエクスポートが AppServer） */
const DEFAULT_HOSTED_ENTRY = `import { appServerCode } from '@tunasand/sdk/app/server';
import server from './src/server/index.ts';
export const app = server.app;
export default appServerCode(server);
`;
const SCREENS_ENTRY = join('src', 'screens.tsx');

/** 画面の束が読んではいけないもの（実行環境の固有のモジュールと、外のURL） */
const UI_IMPORT_PROBLEMS: readonly CodeProblem[] = ['platform_import', 'node_import', 'remote_import'];

const MESSAGES = {
  usage: 'usage: tunasand build [--dir <app>] [--env-dir <dir>] | check [--dir <app|template|port>] [--manifest <tunasand-app.json>]',
  entryMissing: (file: string) => `app_entry_missing: ${file}`,
  appMissing: (file: string) => `app_missing: ${file}`,
  notHosted: (file: string) => `app_runtime_not_hosted: ${file}`,
  screensMissing: (file: string) => `app_screens_missing: ${file}`,
  screensUnused: (file: string) => `app_screens_unused: ${file}`,
  uiZod: (file: string) => `ui_bundle_zod: ${file}`,
  notBuilt: (dir: string) => `app_not_built: ${dir}（tunasand build）`,
  manifestUnreadable: (file: string) => `manifest_unreadable: ${file}`,
  templateUnreadable: (file: string) => `template_unreadable: ${file}`,
  portUnreadable: (file: string) => `port_unreadable: ${file}`,
  manifestProblem: (file: string, path: string, message: string) => `${file}: ${path} (${message})`,
  serverProblem: (file: string, message: string) => `app_server_unreadable: ${file} (${message})`,
  uiProblem: (file: string, line: number, problem: string, detail: string) => `${file}:${line} [${problem}] ${detail}`,
  built: (dir: string) => `built: ${dir}`,
  checked: (dir: string) => `checked: ${dir}`,
} as const;

type Env = Readonly<Record<string, string | undefined>>;
type Options = Readonly<Record<string, string>>;

/** 引数（--name value だけ。知らない名前、値のないもの、2回目は null） */
function optionsOf(argv: readonly string[], names: readonly string[]): Options | null {
  const options: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i]!.slice(2);
    const value = argv[i + 1];
    if (!argv[i]!.startsWith('--') || !names.includes(name) || value === undefined || value.startsWith('--') || Object.hasOwn(options, name)) return null;
    options[name] = value;
  }
  return options;
}

type AppEntry = Readonly<{ app?: Readonly<{ name?: string | null; manifest?: AppManifest }> }>;

/** 画面のコードの束（ブラウザーの ES のモジュール1つ。画面は remote DOM か frame の DOM で、束に zod を入れない） */
async function buildScreens(dir: string, out: string): Promise<void> {
  const { metafile } = await esbuild({
    entryPoints: [join(dir, SCREENS_ENTRY)],
    outfile: join(out, APP_DIST.ui, ENTRY),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    minify: true,
    legalComments: 'none',
    metafile: true,
    logLevel: 'error',
  });
  // 読んだファイル（metafile.inputs）でなく、出力に残ったファイルで判定する（SDK の入口の再輸出は、使わない塊も読む）
  const bundled = Object.values(metafile.outputs).flatMap((output) => Object.entries(output.inputs).filter(([, input]) => input.bytesInOutput > 0).map(([path]) => path));
  const zod = bundled.find((input) => input.includes('node_modules/zod/'));
  if (zod) throw new Error(MESSAGES.uiZod(zod));
}

/** 入口の app（登録の形のマニフェストと短い名前） */
export type BundledApp = Readonly<{ name: string | null; manifest: AppManifestDocument }>;

/** 束ねる入口（file は束ねるファイル。source は既定の入口の本文で、アプリのディレクトリで解き、file は問題の文に出すサーバーの側のファイル） */
type BundleEntry = Readonly<{ file: string; source?: string }>;

/** build の入口（src/hosted.ts があればそれ、なければ src/server/index.ts を読む既定の入口。どちらもなければ null） */
function hostedEntryOf(dir: string): BundleEntry | null {
  const hosted = join(dir, APP_ENTRIES.hosted);
  if (existsSync(hosted)) return { file: hosted };
  const server = join(dir, APP_ENTRIES.server);
  return existsSync(server) ? { file: server, source: DEFAULT_HOSTED_ENTRY } : null;
}

/** <dir>/<entry> を <server>/index.js に束ねて読み、app を返す（build は hosted の入口、tunasand types --app は declaration の入口。失敗は文） */
export async function appOf(dir: string, entry: string, server: string): Promise<BundledApp | Readonly<{ error: string }>> {
  const file = join(dir, entry);
  return existsSync(file) ? bundledAppOf(dir, { file }, server) : { error: MESSAGES.entryMissing(file) };
}

async function bundledAppOf(dir: string, { file, source }: BundleEntry, server: string): Promise<BundledApp | Readonly<{ error: string }>> {
  mkdirSync(server, { recursive: true });
  await esbuild({
    ...(source === undefined ? { entryPoints: [file] } : { stdin: { contents: source, resolveDir: dir, sourcefile: 'tunasand-hosted-entry.ts', loader: 'ts' } }),
    outfile: join(server, ENTRY),
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2024',
    minify: true,
    legalComments: 'none',
    logLevel: 'error',
  });
  const { app } = (await import(pathToFileURL(join(server, ENTRY)).href)) as AppEntry;
  if (!app?.manifest) return { error: MESSAGES.appMissing(file) };
  if (app.manifest.runtime !== 'hosted') return { error: MESSAGES.notHosted(file) };
  return { name: app.name ?? null, manifest: manifestDocumentOf(app.manifest) };
}

/** アプリの dist/ を作り直す */
async function buildApp(dir: string, envDir: string, env: Env): Promise<number> {
  const out = join(dir, APP_DIST.dir);
  rmSync(out, { recursive: true, force: true });
  const entry = hostedEntryOf(dir);
  if (!entry) return (console.error(MESSAGES.entryMissing(join(dir, APP_ENTRIES.server))), APP_EXIT_CODES.failed);
  const app = await bundledAppOf(dir, entry, join(out, APP_DIST.build, 'server'));
  if ('error' in app) return (console.error(app.error), APP_EXIT_CODES.failed);
  writeFileSync(join(out, APP_DIST.manifest), `${JSON.stringify(app.manifest, null, 2)}\n`);
  writeFileSync(join(out, APP_DIST.app), `${JSON.stringify({ name: app.name }, null, 2)}\n`);
  const description = join(out, APP_DIST.build, BUILD_FILE);
  writeFileSync(description, `${JSON.stringify({ version: 1, entry: ENTRY, server: 'server' }, null, 2)}\n`);

  const needed = (app.manifest.ui ?? []).some((ui) => drawsCode(ui) || drawsFrame(ui));
  const present = existsSync(join(dir, SCREENS_ENTRY));
  if (needed !== present) return (console.error(needed ? MESSAGES.screensMissing(SCREENS_ENTRY) : MESSAGES.screensUnused(SCREENS_ENTRY)), APP_EXIT_CODES.failed);
  if (present) await buildScreens(dir, out);

  const site = await buildSite({ from: description, out: join(out, APP_DIST.artifact), manifestVersion: 1, envDir }, env);
  if (site !== APP_EXIT_CODES.ok) return site;
  console.log(MESSAGES.built(out));
  return APP_EXIT_CODES.ok;
}

/** マニフェストの文書がスキーマに通らない箇所（通れば空。`$schema` は送る前に外すので、検査の前に外す） */
export function manifestProblems(document: unknown): readonly Readonly<{ path: string; message: string }>[] {
  const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
  return validate(manifestWithoutSchema(document)) ? [] : (validate.errors ?? []).map((e) => ({ path: e.instancePath || '/', message: `${e.keyword}: ${e.message ?? ''}`.trim() }));
}

/** マニフェストのファイルの問題の行（読めなければその行） */
function manifestFileProblems(file: string): string[] {
  let document: unknown;
  try {
    document = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return [MESSAGES.manifestUnreadable(file)];
  }
  return manifestProblems(document).map((p) => MESSAGES.manifestProblem(file, p.path, p.message));
}

/** 画面の束の読み込みの問題の行（実行環境の固有のモジュールと、外のURL） */
function uiProblems(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const paths = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.js'))
    .map((e) => relative(dir, join(e.parentPath, e.name)).split('\\').join('/'));
  const modules = new Set(paths);
  return paths.flatMap((path) =>
    checkCode(path, readFileSync(join(dir, path), 'utf8'), modules, false)
      .filter((f) => UI_IMPORT_PROBLEMS.includes(f.problem))
      .map((f) => MESSAGES.uiProblem(join(dir, path), f.line, f.problem, f.detail)),
  );
}

/** コードの束の読み込みの問題の行（束の読み込みは appServerCode の組み立てで宣言と処理の名前の過不足を例外にする。束がなければ空） */
async function serverProblems(dir: string): Promise<string[]> {
  const file = join(dir, ENTRY);
  if (!existsSync(file)) return [];
  try {
    await import(pathToFileURL(file).href);
    return [];
  } catch (e) {
    return [MESSAGES.serverProblem(file, e instanceof Error ? e.message : String(e))];
  }
}

/** アプリの dist/ か、--manifest のファイルの検査 */
async function checkApp(dir: string, manifest: string | undefined): Promise<number> {
  const out = join(dir, APP_DIST.dir);
  if (manifest === undefined && !existsSync(join(out, APP_DIST.manifest))) return (console.error(MESSAGES.notBuilt(out)), APP_EXIT_CODES.failed);
  const problems = manifest === undefined ? [...manifestFileProblems(join(out, APP_DIST.manifest)), ...uiProblems(join(out, APP_DIST.ui)), ...(await serverProblems(join(out, APP_DIST.build, 'server')))] : manifestFileProblems(manifest);
  for (const problem of problems) console.error(problem);
  if (problems.length) return APP_EXIT_CODES.refused;
  console.log(MESSAGES.checked(manifest ?? out));
  return APP_EXIT_CODES.ok;
}

/** テンプレートかポートの文書の形の検査 */
function checkDocument(file: string, read: Readonly<{ document: unknown } | { unreadable: true } | { problems: readonly DocumentProblem[] }>, unreadable: string): number {
  if ('unreadable' in read) return (console.error(unreadable), APP_EXIT_CODES.failed);
  if ('document' in read) return (console.log(MESSAGES.checked(file)), APP_EXIT_CODES.ok);
  for (const p of read.problems) console.error(MESSAGES.manifestProblem(file, p.path, p.message));
  return APP_EXIT_CODES.refused;
}

/** CLI の本体（command は build か check。終了の状態を返す。process.exit を呼ばない） */
export async function runAppCli(command: 'build' | 'check', argv: readonly string[], env: Env): Promise<number> {
  const options = optionsOf(argv, command === 'build' ? ['dir', 'env-dir'] : ['dir', 'manifest']);
  if (!options) return (console.error(MESSAGES.usage), APP_EXIT_CODES.failed);
  const dir = resolve(options.dir ?? '.');
  const template = templateFileOf(dir);
  const port = portFileOf(dir);
  try {
    if (command === 'check' && options.manifest === undefined) {
      if (template) return checkDocument(template, await templateDocumentOf(template), MESSAGES.templateUnreadable(template));
      if (port) return checkDocument(port, await portDocumentOf(port), MESSAGES.portUnreadable(port));
    }
    if (command === 'check') return await checkApp(dir, options.manifest === undefined ? undefined : resolve(options.manifest));
    return await buildApp(dir, resolve(options['env-dir'] ?? dir), env);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    return APP_EXIT_CODES.failed;
  }
}
