import { readFileSync, writeFileSync } from 'node:fs';

/* tunasand graphql（package.json の bin tunasand のサブコマンド）: 配信の GraphQL のスキーマの取得
   tunasand graphql schema --out <ファイル> [--check] [--url <公開の API の基点>]
   - GET <基点>/graphql/schema の SDL を書く（GraphQL Code Generator の schema に渡す）。API キーは TUNASAND_API_KEY
   - --check: 書き込まず、ファイルが SDL と違えばずれ
   永続化クエリはサイトのコードの索引に含めて配置する（tunasand site build --graphql-documents） */

/**
 * tunasand graphql の終了の状態
 * - drift: schema --check でファイルが SDL と違う
 * - failed: 引数と環境変数の不足、接続の失敗、サーバーの障害
 * - rejected: サーバーが拒否した（権限、API キーの誤り）
 */
export const GRAPHQL_EXIT_CODES = { ok: 0, drift: 1, failed: 2, rejected: 3 } as const satisfies Record<string, number>;

const MESSAGES = {
  usage: 'usage: tunasand graphql schema --out <file> [--check] [--url <delivery API URL>]',
  missingEnv: (name: string) => `missing_env: ${name}`,
  fetchFailed: (status: number, body: string) => `fetch_failed: ${status} ${body.slice(0, 200)}`,
  invalidResponse: 'invalid_response: /graphql/schema response has no sdl',
  drift: (file: string) => `schema_drift: ${file} が配信の GraphQL のスキーマと違う（tunasand graphql schema --out ${file} で取得し直す）`,
  upToDate: (file: string) => `up_to_date: ${file}`,
  written: (file: string) => `written: ${file}`,
} as const;

type Env = Readonly<Record<string, string | undefined>>;
type Options = Readonly<Record<string, string>>;

/** 引数（--name value と、値のない --check） */
function argsOf(argv: readonly string[]): Readonly<{ command?: string; options: Options }> {
  const [command, ...rest] = argv;
  const options: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) {
    const name = rest[i]!;
    if (name === '--check') options[name.slice(2)] = 'true';
    else if (name.startsWith('--')) options[name.slice(2)] = rest[++i] ?? '';
  }
  return { ...(command && { command }), options };
}

const messageOf = (e: unknown): string => (e instanceof Error ? `${e.message}${e.cause instanceof Error ? `（${e.cause.message}）` : ''}` : String(e));

/** SDL を取得し、書くか --check でファイルと比べる */
async function schema(options: Options, env: Env, fetcher: typeof fetch): Promise<number> {
  const out = options.out;
  const url = options.url ?? env.TUNASAND_DELIVERY_URL;
  if (!out) return (console.error(MESSAGES.usage), GRAPHQL_EXIT_CODES.failed);
  if (!url) return (console.error(MESSAGES.missingEnv('TUNASAND_DELIVERY_URL')), GRAPHQL_EXIT_CODES.failed);
  if (!env.TUNASAND_API_KEY) return (console.error(MESSAGES.missingEnv('TUNASAND_API_KEY')), GRAPHQL_EXIT_CODES.failed);
  const res = await fetcher(`${url.replace(/\/+$/, '')}/graphql/schema`, { headers: { authorization: `Bearer ${env.TUNASAND_API_KEY}` } });
  if (!res.ok) return (console.error(MESSAGES.fetchFailed(res.status, await res.text().catch(() => ''))), res.status >= 500 ? GRAPHQL_EXIT_CODES.failed : GRAPHQL_EXIT_CODES.rejected);
  const sdl = ((await res.json().catch(() => null)) as { sdl?: unknown } | null)?.sdl;
  if (typeof sdl !== 'string') return (console.error(MESSAGES.invalidResponse), GRAPHQL_EXIT_CODES.failed);
  const source = sdl.endsWith('\n') ? sdl : `${sdl}\n`;
  if (options.check !== 'true') {
    writeFileSync(out, source);
    console.log(MESSAGES.written(out));
    return GRAPHQL_EXIT_CODES.ok;
  }
  let current: string | null;
  try {
    current = readFileSync(out, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    current = null;
  }
  if (current !== source) return (console.error(MESSAGES.drift(out)), GRAPHQL_EXIT_CODES.drift);
  console.log(MESSAGES.upToDate(out));
  return GRAPHQL_EXIT_CODES.ok;
}

/** CLI の本体（終了の状態 GRAPHQL_EXIT_CODES を返す。失敗は例外にせず標準エラーと終了の状態で返す） */
export async function runGraphqlCli(argv: readonly string[], env: Env, fetcher: typeof fetch = fetch): Promise<number> {
  const { command, options } = argsOf(argv);
  try {
    if (command === 'schema') return await schema(options, env, fetcher);
    console.error(MESSAGES.usage);
    return GRAPHQL_EXIT_CODES.failed;
  } catch (e) {
    console.error(messageOf(e));
    return GRAPHQL_EXIT_CODES.failed;
  }
}
