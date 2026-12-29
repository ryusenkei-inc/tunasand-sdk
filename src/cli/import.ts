import { readFileSync } from 'node:fs';
import { loginClientOf } from '../internal/accountClient.ts';
import { DataApiError } from '../internal/apiClient.ts';
import { createDataClient, type ImportItemResult, jsonLines } from './import/data.ts';
import { IMPORT_TARGETS, type ImportTarget } from './import/wire.ts';
import { terminal } from '../internal/terminal.ts';

/* tunasand import（package.json の bin tunasand のサブコマンド）
   tunasand import <records|end_users|settings> --source <名前> [--dry-run] <ファイル…>
   - ファイルは JSON Lines（.jsonl、.ndjson）か JSON（行の配列、batches の配列の配列、{ "batches": [...] }、{ "rows": [...] }）
   - 複数のファイルを順に1つのインポートに入れる（先のファイルの行への参照 { "$origin": ... } を同じインポートの中で解く）
   - 呼ぶのは公開の API の /v0/imports で、MCP の一括の操作と同じ API
     @tunasand/sdk/api の importRows が50行ずつ追加し、Idempotency-Key で再送し、完了する
   - 出力は件数と、conflict と skipped と error の問題のある行の番号、コレクション、コード、パス、理由のコードだけ。値を出さない
   資格: tunasand login の資格。CI は TUNASAND_ACCOUNT_TOKEN と TUNASAND_DELIVERY_URL（公開の API の基点） */

export const IMPORT_EXIT_CODES = { ok: 0, failed: 1, rejected: 2, issues: 3 } as const satisfies Readonly<Record<string, number>>;

const MESSAGES = {
  usage: `usage: tunasand import <${IMPORT_TARGETS.join('|')}> --source <name> [--dry-run] <file...>`,
  invalidFile: (file: string) => `invalid_file: ${file}`,
} as const;

type Env = Readonly<Record<string, string | undefined>>;

/** ファイルの行（JSON Lines か JSON の配列と batches） */
export function rowsOfFile(file: string, text: string): unknown[] {
  if (/\.(jsonl|ndjson)$/i.test(file)) return jsonLines(text);
  const value = JSON.parse(text) as unknown;
  const list = Array.isArray(value) ? value : value && typeof value === 'object' ? ((value as { batches?: unknown }).batches ?? (value as { rows?: unknown }).rows) : undefined;
  if (!Array.isArray(list)) throw new Error(MESSAGES.invalidFile(file));
  return list.length > 0 && list.every(Array.isArray) ? list.flat() : list;
}

/** 問題のある行の出力（値を含めない） */
export function issueLinesOf(items: readonly ImportItemResult[]): string[] {
  const lines: string[] = [];
  for (const item of items) {
    const errors = item.issues.filter((i) => i.severity === 'error');
    if (item.status === 'conflict' || item.status === 'skipped' || errors.length) {
      const issues = errors.length ? errors : item.issues;
      if (!issues.length) lines.push(`${item.row}\t${item.collection}\t${item.status}\t-\t-\t-`);
      for (const issue of issues) lines.push(`${item.row}\t${item.collection}\t${item.status}\t${issue.code}\t${issue.path || '-'}\t${issue.problem ?? '-'}`);
    }
  }
  return lines;
}

async function credentialOf(env: Env, fetcher: typeof fetch): Promise<Readonly<{ base: string; token: string }> | Readonly<{ error: string }>> {
  if (env.TUNASAND_ACCOUNT_TOKEN) return env.TUNASAND_DELIVERY_URL ? { base: env.TUNASAND_DELIVERY_URL, token: env.TUNASAND_ACCOUNT_TOKEN } : { error: 'missing_env: TUNASAND_DELIVERY_URL' };
  const login = await loginClientOf(env, fetcher);
  return 'error' in login ? login : { base: login.apiBase, token: login.token };
}

/** CLI の本体（終了の状態を返す。process.exit を呼ばない。問題のある行があれば issues） */
export async function runImportCli(argv: readonly string[], env: Env, fetcher: typeof fetch = fetch): Promise<number> {
  const [target, ...rest] = argv;
  const files: string[] = [];
  let source = '';
  let dryRun = false;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--dry-run') dryRun = true;
    else if (rest[i] === '--source') source = rest[++i] ?? '';
    else files.push(rest[i]!);
  }
  if (!IMPORT_TARGETS.includes(target as ImportTarget) || !source || !files.length) return (terminal.error(MESSAGES.usage), IMPORT_EXIT_CODES.failed);
  let rows: unknown[];
  try {
    rows = files.flatMap((file) => rowsOfFile(file, readFileSync(file, 'utf8')));
  } catch (e) {
    return (terminal.error(e instanceof Error ? e.message : String(e)), IMPORT_EXIT_CODES.failed);
  }
  const credential = await credentialOf(env, fetcher);
  if ('error' in credential) return (terminal.error(credential.error), IMPORT_EXIT_CODES.failed);
  const data = createDataClient({ ...credential, fetch: (request) => fetcher(request) });
  try {
    const outcome = await data.importRows({ target: target as ImportTarget, source, dry_run: dryRun }, rows);
    terminal.out(JSON.stringify({ id: outcome.import.id, state: outcome.import.state, dry_run: outcome.import.dry_run, rows: outcome.import.rows, counts: outcome.import.counts }));
    const issues = issueLinesOf(outcome.items);
    for (const line of issues) terminal.out(line);
    return issues.length ? IMPORT_EXIT_CODES.issues : IMPORT_EXIT_CODES.ok;
  } catch (e) {
    if (!(e instanceof DataApiError)) throw e;
    terminal.error(`rejected: ${e.status} ${e.code ?? ''}`);
    return IMPORT_EXIT_CODES.rejected;
  }
}
