import { readFileSync, writeFileSync } from 'node:fs';
import type { Collection } from '../schema/index.ts';
import { typesSourceOf, UnknownFieldTypeError } from '../schema/typesSource.ts';
import { terminal } from '../internal/terminal.ts';

/* スキーマの取得: 配信 API の型の定義をサーバーから生成してリポに置き、ずれを検査で止める（CLI は tunasand types、cli.ts）
   tunasand types --out <ファイル> [--check] [--url <公開の API の基点>]
   - 取得: GET <基点>/collections（基点は https://<プロジェクトの ID>--api.tunasand.app/v0）
     API の鍵は環境変数 TUNASAND_API_KEY、URL は --url か環境変数 TUNASAND_DELIVERY_URL
   - --check: 書き込まず、ファイルが生成の結果と違えばずれ（CI と pre-push で、サーバーのスキーマの変更に気づく）
   - 終了の状態: TYPES_EXIT_CODES（サーバーに届かないときは unreachable で、呼ぶ側が検査を省くかを決められる）
   - 生成: 本体のスキーマの型の文と同じ文（表示名・上限・URL の形は含めない） */

/**
 * tunasand types の終了の状態
 * - drift: --check でファイルがサーバーのスキーマと違う
 * - failed: 引数と鍵の不足、サーバーの拒否（4xx）、応答の形の誤り、SDK が生成できない項目の型、ファイルの読み書きの失敗
 * - unreachable: サーバーに届かない（接続の失敗、5xx）
 */
export const TYPES_EXIT_CODES = { ok: 0, drift: 1, failed: 2, unreachable: 3 } as const satisfies Record<string, number>;

/** 標準出力と標準エラーの文 */
const MESSAGES = {
  usage: 'usage: tunasand types --out <file> [--check] [--url <delivery API URL>]（API key: TUNASAND_API_KEY）',
  missingUrl: 'missing_url: --url か TUNASAND_DELIVERY_URL に配信 API の URL（例: https://example.com/<プロジェクト>）',
  missingKey: 'missing_api_key: 環境変数 TUNASAND_API_KEY',
  fetchFailed: (status: number, body: string) => `fetch_failed: ${status} ${body.slice(0, 200)}`,
  invalidResponse: 'invalid_response: delivery API /collections response has no data',
  unreachable: (url: string, reason: string) => `workspace_unreachable: ${url} ${reason}`,
  unknownFieldType: (path: string, type: string) => `unknown_field_type: ${path} の型 ${type} をこの SDK は生成できない（@tunasand/sdk を上げる）`,
  drift: (file: string) => `schema_drift: ${file} がサーバーのスキーマと違う（tunasand types --out ${file} で生成し直す）`,
  upToDate: (file: string) => `up_to_date: ${file}`,
  written: (file: string) => `written: ${file}`,
} as const;

/** 引数（--name value と --flag） */
function argsOf(argv: readonly string[]): Readonly<{ out?: string; url?: string; check: boolean }> {
  const value = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return { out: value('--out'), url: value('--url'), check: argv.includes('--check') };
}

/** 配信 API の /collections の応答の失敗（status は HTTP の状態） */
class TypesResponseError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * 配信 API の型の一覧（/collections、表示名・選択肢・上限・ページの URL の形を含む。実行時に読む値もここから）
 * - 例外: 2xx でなければ `fetch_failed: <状態> <本文>`、本文に data がなければ `invalid_response`
 * - 接続の失敗は fetcher の例外のまま
 */
export async function fetchDeliveredCollections(url: string, apiKey: string, fetcher: typeof fetch = fetch): Promise<readonly Collection[]> {
  const res = await fetcher(`${url.replace(/\/+$/, '')}/collections`, { headers: { authorization: `Bearer ${apiKey}` } });
  if (!res.ok) throw new TypesResponseError(MESSAGES.fetchFailed(res.status, await res.text().catch(() => '')), res.status);
  const collections = ((await res.json().catch(() => null)) as { data?: unknown } | null)?.data;
  if (!Array.isArray(collections)) throw new TypesResponseError(MESSAGES.invalidResponse, res.status);
  return collections as readonly Collection[];
}

const messageOf = (e: unknown): string => {
  const cause = e instanceof Error && e.cause instanceof Error ? `（${e.cause.message}）` : '';
  return `${e instanceof Error ? e.message : String(e)}${cause}`;
};

/** 取得の失敗の終了の状態と文（接続の失敗と 5xx は unreachable） */
function fetchFailureOf(url: string, e: unknown): Readonly<{ code: number; message: string }> {
  if (!(e instanceof TypesResponseError)) return { code: TYPES_EXIT_CODES.unreachable, message: MESSAGES.unreachable(url, messageOf(e)) };
  return { code: e.status >= 500 ? TYPES_EXIT_CODES.unreachable : TYPES_EXIT_CODES.failed, message: e.message };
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
export async function runTypesCli(argv: readonly string[], env: Readonly<Record<string, string | undefined>>, fetcher: typeof fetch = fetch): Promise<number> {
  const { out, url = env.TUNASAND_DELIVERY_URL, check } = argsOf(argv);
  if (!out) return (terminal.error(MESSAGES.usage), TYPES_EXIT_CODES.failed);
  if (!url) return (terminal.error(MESSAGES.missingUrl), TYPES_EXIT_CODES.failed);
  const apiKey = env.TUNASAND_API_KEY;
  if (!apiKey) return (terminal.error(MESSAGES.missingKey), TYPES_EXIT_CODES.failed);
  let collections: readonly Collection[];
  try {
    collections = await fetchDeliveredCollections(url, apiKey, fetcher);
  } catch (e) {
    const failure = fetchFailureOf(url, e);
    terminal.error(failure.message);
    return failure.code;
  }
  try {
    return writeOrCheck(out, typesSourceOf({ collections }), check);
  } catch (e) {
    terminal.error(e instanceof UnknownFieldTypeError ? MESSAGES.unknownFieldType(e.path, e.fieldType) : messageOf(e));
    return TYPES_EXIT_CODES.failed;
  }
}
