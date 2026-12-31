import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { AppManifest } from '../gen/console/types.gen.ts';
import type { Schema } from '../gen/workspace/types.gen.ts';
import { accountClientOf } from '../internal/accountClient.ts';
import { API_BASE } from '../internal/apiBase.ts';
import { apiSend } from '../internal/apiClient.ts';
import { LoginError } from '../internal/login/session.ts';
import { terminal } from '../internal/terminal.ts';
import { APP_DIST } from './app.ts';
import { checkedManifestOf } from './appTypes.ts';
import { appTypesSourceOf, ConflictingDefinitionError, typesSourceOf } from './typesSource.ts';

/* 値の型の生成: サーバーが返す値の JSON Schema から型の定義を作ってリポに置き、ずれを検査で止める（CLI は tunasand types、main.ts）
   tunasand types --out <ファイル> [--check]: プロジェクトの配信の値の型
   - 取得: GET /v0/schema（get_schema）の resolved_collections の delivered_values_schema
     資格は api と同じ（tunasand login と project use、CI は TUNASAND_WORKSPACE_URL と TUNASAND_ACCOUNT_TOKEN）
   tunasand types --app [--dir <アプリ>] [--org <組織>] [--out <ファイル>] [--check]: アプリのコレクションの保存の値の型（既定は <アプリ>/src/collections.ts）
   - 取得: tunasand build の dist/ のマニフェストを、コンソールの check_organization_app_manifests で検査した応答の values_schema（appTypes.ts）
   - build、check、publish はこの命令を呼ばず、ネットワークを読まない。出力はコミットする
   - --check: 書き込まず、ファイルが生成の結果と違えばずれ（CI と pre-push で、サーバーのスキーマの変更に気づく）
   - 終了の状態: TYPES_EXIT_CODES（サーバーに届かないときは unreachable で、呼ぶ側が検査を省くかを決められる） */

/**
 * tunasand types の終了の状態
 * - drift: --check でファイルがサーバーのスキーマと違う
 * - failed: 引数と資格の不足、サーバーの拒否（4xx）、応答の形の誤り、同じ名前の違う部品、ファイルの読み書きの失敗
 * - unreachable: サーバーに届かない（接続の失敗、5xx）
 */
export const TYPES_EXIT_CODES = { ok: 0, drift: 1, failed: 2, unreachable: 3 } as const satisfies Record<string, number>;

/** 標準出力と標準エラーの文 */
const MESSAGES = {
  usage: 'usage: tunasand types --out <file> [--check] | --app [--dir <app>] [--org <org>] [--out <file>] [--check]',
  notBuilt: (dir: string) => `app_not_built: ${dir}（tunasand build）`,
  fetchFailed: (status: number, body: string) => `fetch_failed: ${status} ${body.slice(0, 200)}`,
  invalidResponse: `invalid_response: ${API_BASE}/schema response has no resolved_collections`,
  unreachable: (reason: string) => `workspace_unreachable: ${reason}`,
  conflictingDefinition: (name: string) => `conflicting_definition: 配信の値の JSON Schema の部品 ${name} がコレクションによって違う`,
  drift: (file: string, command: string) => `schema_drift: ${file} がサーバーのスキーマと違う（${command} で生成し直す）`,
  upToDate: (file: string) => `up_to_date: ${file}`,
  written: (file: string) => `written: ${file}`,
} as const;

/** アプリのコレクションの型の既定のファイル（アプリのディレクトリから） */
const APP_TYPES_FILE = join('src', 'collections.ts');

type Env = Readonly<Record<string, string | undefined>>;
type Failure = Readonly<{ code: number; message: string }>;

type Args = Readonly<{ out?: string; dir?: string; org?: string; console?: string; check: boolean; app: boolean }>;

/** 引数（--name value と --flag） */
function argsOf(argv: readonly string[]): Args {
  const value = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return { out: value('out'), dir: value('dir'), org: value('org'), console: value('console'), check: argv.includes('--check'), app: argv.includes('--app') };
}

const messageOf = (e: unknown): string => {
  const cause = e instanceof Error && e.cause instanceof Error ? `（${e.cause.message}）` : '';
  return `${e instanceof Error ? e.message : String(e)}${cause}`;
};

/** get_schema の応答（失敗は終了の状態と文。接続の失敗と 5xx は unreachable） */
async function schemaOf(env: Env, fetcher: typeof fetch): Promise<Schema | Failure> {
  const client = await accountClientOf(env, fetcher);
  if ('error' in client) return { code: TYPES_EXIT_CODES.failed, message: client.error };
  let res: Response;
  try {
    res = await apiSend(client, 'GET', `${API_BASE}/schema`);
  } catch (e) {
    return { code: TYPES_EXIT_CODES.unreachable, message: MESSAGES.unreachable(messageOf(e)) };
  }
  if (!res.ok) return { code: res.status >= 500 ? TYPES_EXIT_CODES.unreachable : TYPES_EXIT_CODES.failed, message: MESSAGES.fetchFailed(res.status, await res.text().catch(() => '')) };
  const body = (await res.json().catch(() => null)) as Partial<Schema> | null;
  return body?.schema && body.resolved_collections ? (body as Schema) : { code: TYPES_EXIT_CODES.failed, message: MESSAGES.invalidResponse };
}

/** プロジェクトの get_schema の応答から配信の値の型（失敗は終了の状態と文） */
async function projectSourceOf(env: Env, fetcher: typeof fetch): Promise<string | Failure> {
  const schema = await schemaOf(env, fetcher);
  return 'code' in schema ? schema : typesSourceOf(schema);
}

/** アプリのマニフェストの検査の応答からアプリのコレクションの型（失敗は終了の状態と文。接続の失敗は unreachable） */
async function appSourceOf(dir: string, args: Args, env: Env, fetcher: typeof fetch): Promise<string | Failure> {
  const dist = join(dir, APP_DIST.dir);
  const file = join(dist, APP_DIST.manifest);
  if (!existsSync(file)) return { code: TYPES_EXIT_CODES.failed, message: MESSAGES.notBuilt(dist) };
  const manifest = JSON.parse(readFileSync(file, 'utf8')) as AppManifest;
  const { name } = JSON.parse(readFileSync(join(dist, APP_DIST.app), 'utf8')) as Readonly<{ name: string | null }>;
  try {
    const checked = await checkedManifestOf(manifest, name, args, env, fetcher);
    return 'error' in checked ? { code: TYPES_EXIT_CODES.failed, message: checked.error } : await appTypesSourceOf(checked);
  } catch (e) {
    return { code: e instanceof LoginError ? TYPES_EXIT_CODES.failed : TYPES_EXIT_CODES.unreachable, message: e instanceof LoginError ? e.message : MESSAGES.unreachable(messageOf(e)) };
  }
}

/** 生成の結果をファイルに書くか、--check でファイルと比べる（戻り値は終了の状態。command は生成し直す命令） */
function writeOrCheck(out: string, source: string, check: boolean, command: string): number {
  if (!check) {
    writeFileSync(out, source);
    terminal.out(MESSAGES.written(out));
    return TYPES_EXIT_CODES.ok;
  }
  let current: string | null = null;
  try {
    current = readFileSync(out, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    current = null;
  }
  if (current !== source) return (terminal.error(MESSAGES.drift(out, command)), TYPES_EXIT_CODES.drift);
  terminal.out(MESSAGES.upToDate(out));
  return TYPES_EXIT_CODES.ok;
}

/** CLI の本体（戻り値は終了の状態 TYPES_EXIT_CODES、失敗は例外にせず標準エラーと終了の状態で返す） */
export async function runTypesCli(argv: readonly string[], env: Env, fetcher: typeof fetch = fetch): Promise<number> {
  const args = argsOf(argv);
  const dir = resolve(args.dir ?? '.');
  const out = args.app ? (args.out ?? join(dir, APP_TYPES_FILE)) : args.out;
  if (!out) return (terminal.error(MESSAGES.usage), TYPES_EXIT_CODES.failed);
  try {
    const source = args.app ? await appSourceOf(dir, args, env, fetcher) : await projectSourceOf(env, fetcher);
    if (typeof source !== 'string') return (terminal.error(source.message), source.code);
    return writeOrCheck(out, source, args.check, `tunasand types ${args.app ? '--app ' : ''}--out ${out}`);
  } catch (e) {
    terminal.error(e instanceof ConflictingDefinitionError ? MESSAGES.conflictingDefinition(e.definition) : messageOf(e));
    return TYPES_EXIT_CODES.failed;
  }
}
