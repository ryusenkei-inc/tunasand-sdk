import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createApiClient } from '../api/client.ts';
import type { Client } from '../gen/workspace/client/index.ts';
import { issueApiKeysSealed, deleteApiKey, deliverApiKeys, listApiKeys, rotateApiKeyDelivered, updateChannelSecret, updateInstallationSecret } from '../gen/workspace/sdk.gen.ts';
import type { IssueApiKeysSealedData, DeliverApiKeysData } from '../gen/workspace/types.gen.ts';
import { accountClientOf } from '../internal/accountClient.ts';
import { DataApiError } from '../internal/apiClient.ts';
import { openSealed, sealingKeyPair } from '../internal/sealedValue.ts';
import { terminal } from '../internal/terminal.ts';

/* tunasand api-key と tunasand secret（package.json の bin tunasand のサブコマンド）
   AI が値を読まずに認証情報を発行し、秘密値を入れる経路
   値は標準出力にも標準エラーにも出さない。出すのは鍵の ID と末尾だけ
   - api-key create: 使い捨ての鍵の組を作り、公開鍵で封じた値を受けて手元の .env のキーに書く（--env-file、--env-key）
     --installation か --channel と --key を指定すると、Tunasand の中の秘密値へ発行する（値は手元にも来ない）
   - api-key rotate: 秘密値へ発行した鍵はその届け先へ再発行し、手元の鍵は新しく発行して .env を書き換え、古い鍵を削除する
   - api-key delete: 鍵を取り消す
   - secret set: 手元の .env のキー（--env-file なしは環境変数）の値を、インストールかチャネルの秘密値へ書く
   資格はアカウントの代理（accountClient.ts） */

export const CREDENTIALS_EXIT_CODES = { ok: 0, failed: 1, rejected: 2 } as const satisfies Readonly<Record<string, number>>;

const MESSAGES = {
  usage: 'usage: tunasand api-key <create --label <name> (--env-file <file> --env-key <name> | --installation <id> --key <key> | --channel <id> --key <key>) [--permissions <json>] [--expires-in-days <n>]|rotate --id <id> [--env-file <file> --env-key <name>]|delete --id <id>>; tunasand secret set (--installation <id>|--channel <id>) --key <key> --from-env <name> [--env-file <file>]',
  rejected: (status: number, body: string) => `rejected: ${status} ${body.slice(0, 2000)}`,
  envKeyExists: (file: string, name: string) => `env_key_exists: ${file} ${name}（再発行は tunasand api-key rotate）`,
  envValueMissing: (name: string) => `env_value_missing: ${name}`,
  issued: (id: string, tail: string, to: string) => `issued: ${id} ${tail} → ${to}`,
  revoked: (id: string) => `revoked: ${id}`,
  secretSet: (owner: string, key: string) => `secret_set: ${owner} ${key}`,
} as const;

type Env = Readonly<Record<string, string | undefined>>;

/** 引数（--name value） */
function argsOf(argv: readonly string[]): Readonly<{ command?: string; options: Readonly<Record<string, string>> }> {
  const [command, ...rest] = argv;
  const options: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) if (rest[i]!.startsWith('--')) options[rest[i]!.slice(2)] = rest[++i] ?? '';
  return { ...(command && { command }), options };
}

const ENV_LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;

/** .env のキーと値の組（前後の引用符は外す。同じキーは最初の行） */
export function envFileEntries(text: string): ReadonlyMap<string, string> {
  const entries = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = ENV_LINE.exec(line);
    if (m && !entries.has(m[1]!)) entries.set(m[1]!, m[2]!.trim().replace(/^(['"])(.*)\1$/, '$2'));
  }
  return entries;
}

/** .env のキーの値（なければ null。前後の引用符は外す） */
export const envFileValue = (text: string, name: string): string | null => envFileEntries(text).get(name) ?? null;

/** .env のキーの値を置き換えるか末尾に足した本文（改行の形は元の本文に合わせる） */
export function withEnvFileValue(text: string, name: string, value: string): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text === '' ? [] : text.split(/\r?\n/);
  const at = lines.findIndex((line) => ENV_LINE.exec(line)?.[1] === name);
  if (at >= 0) lines[at] = `${name}=${value}`;
  else {
    if (lines.at(-1) === '') lines.pop();
    lines.push(`${name}=${value}`, '');
  }
  return lines.join(eol);
}

const readText = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

/** 鍵の作成の本文の共通の項目 */
const issueFields = (options: Readonly<Record<string, string>>): Omit<DeliverApiKeysData['body'], 'to'> => ({
  label: options.label!,
  ...(options.permissions && { permissions: JSON.parse(options.permissions) as DeliverApiKeysData['body']['permissions'] }),
  ...(options['expires-in-days'] && { expires_in_days: Number(options['expires-in-days']) }),
});

/** 秘密値の届け先（--installation か --channel と --key。なければ null） */
const destinationOf = (options: Readonly<Record<string, string>>) => {
  const owner = options.installation ? 'installation' : options.channel ? 'channel' : null;
  return owner && options.key ? { owner, id: options[owner]!, key: options.key } as const : null;
};

/** 手元へ発行して .env のキーに書く（値は封じた暗号文で受け、標準出力に出さない） */
async function issueToEnvFile(client: Client, fields: Omit<IssueApiKeysSealedData['body'], 'public_key'>, file: string, name: string) {
  const { privateKey, publicJwk } = await sealingKeyPair();
  const { sealed, ...issued } = await issueApiKeysSealed({ client, body: { ...fields, public_key: publicJwk as IssueApiKeysSealedData['body']['public_key'] } });
  writeFileSync(file, withEnvFileValue(readText(file), name, await openSealed(privateKey, sealed)), { mode: 0o600 });
  return issued;
}

async function create(client: Client, options: Readonly<Record<string, string>>): Promise<number> {
  const to = destinationOf(options);
  if (to) {
    const issued = await deliverApiKeys({ client, body: { ...issueFields(options), to } });
    terminal.out(MESSAGES.issued(issued.id, issued.tail, issued.delivered_to ?? ''));
    return CREDENTIALS_EXIT_CODES.ok;
  }
  const [file, name] = [options['env-file'], options['env-key']];
  if (!options.label || !file || !name) return (terminal.error(MESSAGES.usage), CREDENTIALS_EXIT_CODES.failed);
  if (envFileValue(readText(file), name) !== null) return (terminal.error(MESSAGES.envKeyExists(file, name)), CREDENTIALS_EXIT_CODES.rejected);
  const issued = await issueToEnvFile(client, issueFields(options), file, name);
  terminal.out(MESSAGES.issued(issued.id, issued.tail, `${file} ${name}`));
  return CREDENTIALS_EXIT_CODES.ok;
}

async function rotate(client: Client, options: Readonly<Record<string, string>>): Promise<number> {
  const id = options.id!;
  const current = (await listApiKeys({ client })).data.find((k) => k.id === id);
  if (current?.delivered_to && current.delivered_to !== 'sealed') {
    const rotated = await rotateApiKeyDelivered({ client, path: { api_key: id } });
    terminal.out(MESSAGES.issued(rotated.id, rotated.tail, rotated.delivered_to ?? ''));
    return CREDENTIALS_EXIT_CODES.ok;
  }
  const [file, name] = [options['env-file'], options['env-key']];
  if (!current || !file || !name) return (terminal.error(MESSAGES.usage), CREDENTIALS_EXIT_CODES.failed);
  const issued = await issueToEnvFile(client, { label: current.label, permissions: current.permissions }, file, name);
  await deleteApiKey({ client, path: { api_key: id } });
  terminal.out(MESSAGES.issued(issued.id, issued.tail, `${file} ${name}`));
  terminal.out(MESSAGES.revoked(id));
  return CREDENTIALS_EXIT_CODES.ok;
}

async function setSecret(client: Client, options: Readonly<Record<string, string>>, env: Env): Promise<number> {
  const to = destinationOf(options);
  const name = options['from-env'];
  if (!to || !name) return (terminal.error(MESSAGES.usage), CREDENTIALS_EXIT_CODES.failed);
  const value = options['env-file'] ? envFileValue(readText(options['env-file']), name) : (env[name] ?? null);
  if (!value) return (terminal.error(MESSAGES.envValueMissing(name)), CREDENTIALS_EXIT_CODES.failed);
  const body = { value };
  await (to.owner === 'installation' ? updateInstallationSecret({ client, path: { installation: to.id, key: to.key }, body }) : updateChannelSecret({ client, path: { channel: to.id, key: to.key }, body }));
  terminal.out(MESSAGES.secretSet(`${to.owner}:${to.id}`, to.key));
  return CREDENTIALS_EXIT_CODES.ok;
}

async function revoke(client: Client, options: Readonly<Record<string, string>>): Promise<number> {
  await deleteApiKey({ client, path: { api_key: options.id! } });
  terminal.out(MESSAGES.revoked(options.id!));
  return CREDENTIALS_EXIT_CODES.ok;
}

type Command = (client: Client, options: Readonly<Record<string, string>>, env: Env) => Promise<number>;

/** サブコマンド（id を要するものは --id がなければ使い方を出す） */
const COMMANDS: Readonly<Record<string, Readonly<{ run: Command; needsId?: true }>>> = {
  'api-key create': { run: create },
  'api-key rotate': { run: rotate, needsId: true },
  'api-key delete': { run: revoke, needsId: true },
  'secret set': { run: setSecret },
};

/** CLI の本体（area は api-key か secret。終了の状態を返す。process.exit を呼ばない） */
export async function runCredentialsCli(area: 'api-key' | 'secret', argv: readonly string[], env: Env, fetcher: typeof fetch = fetch): Promise<number> {
  const { command, options } = argsOf(argv);
  const found = COMMANDS[`${area} ${command ?? ''}`];
  if (!found || (found.needsId && !options.id)) return (terminal.error(MESSAGES.usage), CREDENTIALS_EXIT_CODES.failed);
  const account = await accountClientOf(env, fetcher);
  if ('error' in account) return (terminal.error(account.error), CREDENTIALS_EXIT_CODES.failed);
  try {
    return await found.run(createApiClient(account), options, env);
  } catch (e) {
    if (!(e instanceof DataApiError)) throw e;
    terminal.error(MESSAGES.rejected(e.status, e.body));
    return CREDENTIALS_EXIT_CODES.rejected;
  }
}
