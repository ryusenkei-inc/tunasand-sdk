import { readFileSync } from 'node:fs';
import { accountClientOf } from '../internal/accountClient.ts';
import { terminal } from '../internal/terminal.ts';
import { API_BASE } from '../internal/apiBase.ts';
import { keyedHeaders } from '../internal/idempotency.ts';

/* tunasand api（package.json の bin tunasand のサブコマンド）
   tunasand api <get|post|patch|put|delete> </v0/…> [<本文の JSON のファイル>]
   - 公開の API を1回呼び、応答の本文を表示する。レコードの読み書き、出典、公開など、専用の命令のない操作に使う
   - 資格は api-key・secret と同じ
     （tunasand login と project use、CI は TUNASAND_WORKSPACE_URL と TUNASAND_ACCOUNT_TOKEN）
   - 権限、検査、本番の申請は画面と MCP と同じ（API が判定する） */

/** 終了の状態（rejected は API の 4xx と 5xx） */
export const API_EXIT_CODES = { ok: 0, failed: 1, rejected: 2 } as const satisfies Readonly<Record<string, number>>;

const METHODS = ['get', 'post', 'patch', 'put', 'delete'] as const;
const BODY_METHODS: ReadonlySet<string> = new Set(['post', 'patch', 'put']);

const MESSAGES = {
  usage: `usage: tunasand api <${METHODS.join('|')}> <${API_BASE}/...> [<body.json>]`,
  status: (status: number) => `status: ${status}`,
};

type Env = Readonly<Record<string, string | undefined>>;

/** CLI の本体（終了の状態を返す。process.exit を呼ばない） */
export async function runApiCli(argv: readonly string[], env: Env, fetcher: typeof fetch = fetch): Promise<number> {
  const [method, path, file] = argv;
  if (!METHODS.includes(method as (typeof METHODS)[number]) || !path?.startsWith(`${API_BASE}/`) || (file !== undefined && !BODY_METHODS.has(method!))) return (terminal.error(MESSAGES.usage), API_EXIT_CODES.failed);
  const client = await accountClientOf(env, fetcher);
  if ('error' in client) return (terminal.error(client.error), API_EXIT_CODES.failed);
  const body = file === undefined ? undefined : readFileSync(file, 'utf8');
  const res = await client.fetch(path as `${typeof API_BASE}/${string}`, { method: method!.toUpperCase(), headers: keyedHeaders(method!, body === undefined ? {} : { 'content-type': 'application/json' }), ...(body !== undefined && { body }) });
  const text = await res.text();
  if (text) terminal.out(text);
  if (res.ok) return API_EXIT_CODES.ok;
  terminal.error(MESSAGES.status(res.status));
  return API_EXIT_CODES.rejected;
}
