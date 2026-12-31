import { readFileSync, writeFileSync } from 'node:fs';
import type { Schema } from '../gen/workspace/types.gen.ts';
import { accountClientOf } from '../internal/accountClient.ts';
import { API_BASE } from '../internal/apiBase.ts';
import { apiSend } from '../internal/apiClient.ts';
import { terminal } from '../internal/terminal.ts';
import { ConflictingDefinitionError, typesSourceOf } from './typesSource.ts';

/* 配信 API の値の型の生成: サーバーが返す配信の値の JSON Schema から型の定義を作ってリポに置き、ずれを検査で止める（CLI は tunasand types、main.ts）
   tunasand types --out <ファイル> [--check]
   - 取得: GET /v0/schema（get_schema）の resolved_collections の delivered_values_schema
     資格は api と同じ（tunasand login と project use、CI は TUNASAND_WORKSPACE_URL と TUNASAND_ACCOUNT_TOKEN）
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
  usage: 'usage: tunasand types --out <file> [--check]',
  fetchFailed: (status: number, body: string) => `fetch_failed: ${status} ${body.slice(0, 200)}`,
  invalidResponse: `invalid_response: ${API_BASE}/schema response has no resolved_collections`,
  unreachable: (reason: string) => `workspace_unreachable: ${reason}`,
  conflictingDefinition: (name: string) => `conflicting_definition: 配信の値の JSON Schema の部品 ${name} がコレクションによって違う`,
  drift: (file: string) => `schema_drift: ${file} がサーバーのスキーマと違う（tunasand types --out ${file} で生成し直す）`,
  upToDate: (file: string) => `up_to_date: ${file}`,
  written: (file: string) => `written: ${file}`,
} as const;

type Env = Readonly<Record<string, string | undefined>>;
type Failure = Readonly<{ code: number; message: string }>;

/** 引数（--name value と --flag） */
function argsOf(argv: readonly string[]): Readonly<{ out?: string; check: boolean }> {
  const i = argv.indexOf('--out');
  return { out: i >= 0 ? argv[i + 1] : undefined, check: argv.includes('--check') };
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

/** 生成の結果をファイルに書くか、--check でファイルと比べる（戻り値は終了の状態） */
function writeOrCheck(out: string, source: string, check: boolean): number {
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
  if (current !== source) return (terminal.error(MESSAGES.drift(out)), TYPES_EXIT_CODES.drift);
  terminal.out(MESSAGES.upToDate(out));
  return TYPES_EXIT_CODES.ok;
}

/** CLI の本体（戻り値は終了の状態 TYPES_EXIT_CODES、失敗は例外にせず標準エラーと終了の状態で返す） */
export async function runTypesCli(argv: readonly string[], env: Env, fetcher: typeof fetch = fetch): Promise<number> {
  const { out, check } = argsOf(argv);
  if (!out) return (terminal.error(MESSAGES.usage), TYPES_EXIT_CODES.failed);
  const schema = await schemaOf(env, fetcher);
  if ('code' in schema) return (terminal.error(schema.message), schema.code);
  try {
    return writeOrCheck(out, await typesSourceOf(schema), check);
  } catch (e) {
    terminal.error(e instanceof ConflictingDefinitionError ? MESSAGES.conflictingDefinition(e.definition) : messageOf(e));
    return TYPES_EXIT_CODES.failed;
  }
}
