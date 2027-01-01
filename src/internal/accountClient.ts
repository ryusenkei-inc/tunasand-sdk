import type { WorkspaceClient } from '../app/server/declarations.ts';
import { bearerClient, exchangeDelegation } from '../api/delegation.ts';
import { credentialStoreOf } from './login/credentialStore.ts';
import { cliSessionOf, LoginError, projectByRef, readConfig, userAgentOf } from './login/session.ts';
import { API_BASE } from './apiBase.ts';

/* CLI のアカウントの資格（tunasand の api-key、secret、site、graphql、import）
   資格は次の順で決める
   - TUNASAND_ACCOUNT_TOKEN（アカウントの資格のトークン）と TUNASAND_WORKSPACE_URL（環境のサーバーの URL）。CI など人のいない環境
   - アプリのアカウントの TUNASAND_APP_ID、TUNASAND_APP_KEY（秘密鍵の JWK）、TUNASAND_DELEGATION（代理の委任の主張）の交換
   - どれもなければ tunasand login の資格で、project（--project の ID かホスト）か tunasand project use で選んだプロジェクトに送る */

type Env = Readonly<Record<string, string | undefined>>;

/** CLI の版（User-Agent。cli.ts が package.json から入れる） */
export const CLI_VERSION = { value: '0' };

const APP_ENV = ['TUNASAND_APP_ID', 'TUNASAND_APP_KEY', 'TUNASAND_DELEGATION'] as const;

/** login の資格のプロジェクトのクライアント（基点は公開の API のオリジン。projectRef は ID かホストで、省くと project use で選んだプロジェクト） */
export async function loginClientOf(env: Env, fetcher: typeof fetch, projectRef?: string): Promise<Readonly<{ client: WorkspaceClient; apiBase: string; token: string }> | Readonly<{ error: string }>> {
  const session = cliSessionOf(credentialStoreOf(env), fetcher, userAgentOf(CLI_VERSION.value));
  if (!session.signedIn()) return { error: 'login_required: tunasand login' };
  try {
    const project = projectRef === undefined ? readConfig(env).project : await projectByRef(session, projectRef);
    if (!project) return { error: projectRef === undefined ? 'project_not_selected: tunasand project use <id>' : `project_not_found: ${projectRef}（tunasand project list）` };
    const { token, apiBase } = await session.projectAccess(project);
    return { client: bearerClient({ base: apiBase.replace(new RegExp(`${API_BASE}/?$`), ''), token, fetch: (request) => fetcher(request) }), apiBase, token };
  } catch (e) {
    if (e instanceof LoginError) return { error: e.message };
    throw e;
  }
}

/** 管理の API のクライアント（欠けた環境変数か交換の失敗の文を返すこともある。projectRef は login の資格の送り先で、環境変数の資格とは併せない） */
export async function accountClientOf(env: Env, fetcher: typeof fetch, projectRef?: string): Promise<WorkspaceClient | Readonly<{ error: string }>> {
  const send = (request: Request) => fetcher(request);
  if (!env.TUNASAND_ACCOUNT_TOKEN && APP_ENV.every((name) => !env[name])) {
    const login = await loginClientOf(env, fetcher, projectRef);
    return 'error' in login ? login : login.client;
  }
  if (projectRef !== undefined) return { error: 'project_with_env: --project は tunasand login の資格で使う（環境変数の資格の送り先は TUNASAND_WORKSPACE_URL）' };
  // 公開の API の基点（末尾の /v0）を指定しても、login の資格と同じオリジンにする（経路は /v0 から始まる）
  const base = env.TUNASAND_WORKSPACE_URL?.replace(/\/+$/, '').replace(new RegExp(`${API_BASE}$`), '');
  if (!base) return { error: 'missing_env: TUNASAND_WORKSPACE_URL' };
  if (env.TUNASAND_ACCOUNT_TOKEN) return bearerClient({ base, token: env.TUNASAND_ACCOUNT_TOKEN, fetch: send });
  for (const name of APP_ENV) if (!env[name]) return { error: `missing_env: TUNASAND_ACCOUNT_TOKEN or ${name}` };
  const exchanged = await exchangeDelegation({ base, appId: env.TUNASAND_APP_ID!, key: { jwk: JSON.parse(env.TUNASAND_APP_KEY!) as JsonWebKey }, delegation: env.TUNASAND_DELEGATION!, fetch: send });
  if (!exchanged.ok) return { error: `exchange_failed: ${exchanged.status} ${exchanged.error}` };
  return bearerClient({ base, token: exchanged.token, fetch: send });
}
