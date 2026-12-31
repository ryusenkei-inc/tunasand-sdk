import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { build as esbuild } from 'esbuild';
import schema from '@tunasand/spec/schemas/tunasand-app.schema.json' with { type: 'json' };
import { type AppManifest, manifestDocumentOf } from '../app/manifest.ts';
import { BUILD_FILE } from '../app/build.ts';
import { drawsCode, drawsFrame, type ManifestUi } from '../internal/screens.ts';
import { writeAppTypes } from './appTypes.ts';
import { buildSite } from './artifact/site.ts';
import { checkCode, type CodeProblem } from './artifact/check-code.ts';
import { manifestWithoutSchema } from './artifact/manifest.ts';

/* tunasand build と tunasand check（package.json の bin tunasand のサブコマンド。--dir のアプリ1つが対象）
   - build: <dir>/src/hosted.ts（既定のエクスポートがコード、app がマニフェスト、runtime は hosted だけ）を束ね、<dir>/dist/ を作り直す
     dist/tunasand-app.json: 登録の形のマニフェスト
     dist/app.json: アプリの短い名前（hosted.ts の app の name。tunasand publish が登録簿のアプリを引く）
     dist/build/: コードの束（server/index.js）と tunasand-build.json
     dist/artifact/: サイトの成果物（tunasand site build と同じ buildSite）
     dist/ui/: 画面のコード（src/screens.tsx の束 index.js。マニフェストに画面のコードで描く画面があるアプリだけ。束に zod を入れない）
     src/collections.ts（--types）: マニフェストのコレクションの保存の値の型（コレクションのあるアプリだけ。コンソールの検査の応答から、appTypes.ts）
   - check: dist/ を読み、tunasand-app.json をマニフェストの JSON Schema（@tunasand/spec、SDK の束に含める）に当て、画面の束の読み込みを検査する
     --manifest <tunasand-app.json> はそのマニフェストだけを検査する（サイト）
   - 公開は tunasand publish（dist/ を読む、login.ts） */

export const APP_EXIT_CODES = { ok: 0, failed: 1, refused: 2 } as const satisfies Readonly<Record<string, number>>;

/** ビルドの出力（アプリのディレクトリからのパス。tunasand publish も読む） */
export const APP_DIST = { dir: 'dist', manifest: 'tunasand-app.json', app: 'app.json', build: 'build', artifact: 'artifact', ui: 'ui' } as const;

const ENTRY = 'index.js';
const HOSTED_ENTRY = join('src', 'hosted.ts');
const SCREENS_ENTRY = join('src', 'screens.tsx');
/** アプリのコレクションの型のファイル（--types で変える） */
const APP_TYPES_FILE = join('src', 'collections.ts');

/** 画面の束が読んではいけないもの（実行環境の固有のモジュールと、外のURL） */
const UI_IMPORT_PROBLEMS: readonly CodeProblem[] = ['platform_import', 'node_import', 'remote_import'];

const MESSAGES = {
  usage: 'usage: tunasand build [--dir <app>] [--env-dir <dir>] [--org <org>] [--types <file>] | check [--dir <app>] [--manifest <tunasand-app.json>]',
  entryMissing: (file: string) => `app_entry_missing: ${file}`,
  appMissing: (file: string) => `app_missing: ${file}`,
  notHosted: (file: string) => `app_runtime_not_hosted: ${file}`,
  screensMissing: (file: string) => `app_screens_missing: ${file}`,
  screensUnused: (file: string) => `app_screens_unused: ${file}`,
  uiZod: (file: string) => `ui_bundle_zod: ${file}`,
  notBuilt: (dir: string) => `app_not_built: ${dir}（tunasand build）`,
  manifestUnreadable: (file: string) => `manifest_unreadable: ${file}`,
  manifestProblem: (file: string, path: string, message: string) => `${file}: ${path} (${message})`,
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

type HostedEntry = Readonly<{ app?: Readonly<{ name?: string | null; manifest?: AppManifest }> }>;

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

/** アプリの dist/ を作り直す */
async function buildApp(dir: string, envDir: string, options: Options, env: Env, fetcher: typeof fetch): Promise<number> {
  const entry = join(dir, HOSTED_ENTRY);
  if (!existsSync(entry)) return (console.error(MESSAGES.entryMissing(entry)), APP_EXIT_CODES.failed);
  const out = join(dir, APP_DIST.dir);
  const server = join(out, APP_DIST.build, 'server');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(server, { recursive: true });
  await esbuild({ entryPoints: [entry], outfile: join(server, ENTRY), bundle: true, format: 'esm', platform: 'neutral', target: 'es2024', minify: true, legalComments: 'none', logLevel: 'error' });
  const { app } = (await import(pathToFileURL(join(server, ENTRY)).href)) as HostedEntry;
  if (!app?.manifest) return (console.error(MESSAGES.appMissing(entry)), APP_EXIT_CODES.failed);
  if (app.manifest.runtime !== 'hosted') return (console.error(MESSAGES.notHosted(entry)), APP_EXIT_CODES.failed);
  writeFileSync(join(out, APP_DIST.manifest), `${JSON.stringify(manifestDocumentOf(app.manifest), null, 2)}\n`);
  writeFileSync(join(out, APP_DIST.app), `${JSON.stringify({ name: app.name ?? null }, null, 2)}\n`);
  const description = join(out, APP_DIST.build, BUILD_FILE);
  writeFileSync(description, `${JSON.stringify({ version: 1, entry: ENTRY, server: 'server' }, null, 2)}\n`);

  const needed = ((app.manifest.ui ?? []) as readonly ManifestUi[]).some((ui) => drawsCode(ui) || drawsFrame(ui));
  const present = existsSync(join(dir, SCREENS_ENTRY));
  if (needed !== present) return (console.error(needed ? MESSAGES.screensMissing(SCREENS_ENTRY) : MESSAGES.screensUnused(SCREENS_ENTRY)), APP_EXIT_CODES.failed);
  if (present) await buildScreens(dir, out);

  const typesFailure = await writeAppTypes(resolve(dir, options.types ?? APP_TYPES_FILE), app.name ?? null, join(out, APP_DIST.manifest), options, env, fetcher);
  if (typesFailure) return (console.error(typesFailure), APP_EXIT_CODES.failed);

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

/** アプリの dist/ か、--manifest のファイルの検査 */
function checkApp(dir: string, manifest: string | undefined): number {
  const out = join(dir, APP_DIST.dir);
  if (manifest === undefined && !existsSync(join(out, APP_DIST.manifest))) return (console.error(MESSAGES.notBuilt(out)), APP_EXIT_CODES.failed);
  const problems = manifest === undefined ? [...manifestFileProblems(join(out, APP_DIST.manifest)), ...uiProblems(join(out, APP_DIST.ui))] : manifestFileProblems(manifest);
  for (const problem of problems) console.error(problem);
  if (problems.length) return APP_EXIT_CODES.refused;
  console.log(MESSAGES.checked(manifest ?? out));
  return APP_EXIT_CODES.ok;
}

/** CLI の本体（command は build か check。終了の状態を返す。process.exit を呼ばない） */
export async function runAppCli(command: 'build' | 'check', argv: readonly string[], env: Env, fetcher: typeof fetch = fetch): Promise<number> {
  const options = optionsOf(argv, command === 'build' ? ['dir', 'env-dir', 'org', 'console', 'types'] : ['dir', 'manifest']);
  if (!options) return (console.error(MESSAGES.usage), APP_EXIT_CODES.failed);
  const dir = resolve(options.dir ?? '.');
  try {
    if (command === 'check') return checkApp(dir, options.manifest === undefined ? undefined : resolve(options.manifest));
    return await buildApp(dir, resolve(options['env-dir'] ?? dir), options, env, fetcher);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    return APP_EXIT_CODES.failed;
  }
}
