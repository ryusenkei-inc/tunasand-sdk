import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Client, createClient } from '../../gen/console/client/index.ts';
import { listOrganizations, listProjects } from '../../gen/console/sdk.gen.ts';
import { isUuid } from '../wire.ts';
import { configDirOf, type CredentialStore, type StoredCredential } from './credentialStore.ts';
import { CLI_AUTH_PATHS, type CliHandoff, type CliProjectTokenResponse, type CliTokenResponse } from './wire.ts';
import { keyedHeaders } from '../idempotency.ts';

/* tunasand login の資格の使い方
   - コンソールのアクセストークン（1時間）を保存して使い回し、期限の前だけリフレッシュトークンで作り直す
     リフレッシュトークンは使うたびに替わる。CLI を並べて動かしても作り直しが重ならないよう、更新は期限の近いときだけにする
   - プロジェクトのアクセストークンは、コンソールの引き継ぎ（createCliHandoff）をサーバーの /auth/cli/token で交換して得る
   - コンソールの API は文書 console.json の /v0 の生成の関数で呼ぶ（client に consoleClientOf のクライアントを渡す）
   - 送り先のプロジェクトは設定のファイル（config.json の project）。tunasand project use で選ぶ */

type Env = Readonly<Record<string, string | undefined>>;

/** 本番のコンソール */
export const DEFAULT_CONSOLE = 'https://console.tunasand.jp';

/** 送り先のコンソールのオリジン（--console、TUNASAND_CONSOLE_URL、ログインの設定、本番の順） */
export const consoleOriginOf = (given: string | undefined, env: Env): string => (given || env.TUNASAND_CONSOLE_URL || readConfig(env).console || DEFAULT_CONSOLE).replace(/\/+$/, '');

/** --org の組織の ID（UUID の形はそのまま、ほかはスラッグとして所属の組織から引く。なければ null） */
export async function organizationIdOf(session: ConsoleClient, ref: string): Promise<string | null> {
  const id = ref.trim().toLowerCase();
  if (isUuid(id)) return id;
  return (await listOrganizations({ client: session.api })).data.find((o) => o.slug === ref)?.id ?? null;
}

/** 期限の何秒前に作り直すか */
const RENEW_BEFORE_SEC = 300;

/** 選んだプロジェクト（id はプロジェクトの ID、host はワークスペースのホスト） */
export type SelectedProject = Readonly<{ id: string; host: string; name: string | null }>;

/** 所属のプロジェクトから、ID かワークスペースのホストで引く（project use と --project。なければ null） */
export async function projectByRef(session: ConsoleClient, ref: string): Promise<SelectedProject | null> {
  const found = (await listProjects({ client: session.api })).data.find((p) => p.id === ref || p.host === ref);
  return found ? { id: found.id, host: found.host, name: found.name } : null;
}

/** 設定のファイル（値に資格を含めない） */
export type CliConfig = Readonly<{ console?: string; project?: SelectedProject }>;

/** User-Agent（コンソールのセッションの記録の道具の版） */
export const userAgentOf = (version: string) => `tunasand/${version}`;

/** 生成のクライアントが要求の URL を組むための基点（文書のパスは全体のパス。送るのはパスだけ、オリジンは資格のもの） */
const BASE = 'https://console.tunasand.invalid';

const configFileOf = (env: Env) => join(configDirOf(env), 'config.json');

export function readConfig(env: Env): CliConfig {
  const file = configFileOf(env);
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as CliConfig;
  } catch {
    return {};
  }
}

export function writeConfig(env: Env, config: CliConfig): void {
  const file = configFileOf(env);
  mkdirSync(configDirOf(env), { recursive: true });
  writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
}

/** 拒否と失敗（code はコード。値を含めない） */
export class LoginError extends Error {
  readonly code: string;
  constructor(code: string, detail = '') {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
  }
}

const nowSec = () => Math.floor(Date.now() / 1000);

/** コンソールのトークンの窓口（grant は authorization_code か refresh_token の本文） */
export async function consoleToken(consoleOrigin: string, grant: Readonly<Record<string, string>>, fetcher: typeof fetch, userAgent: string): Promise<CliTokenResponse> {
  const res = await fetcher(`${consoleOrigin}${CLI_AUTH_PATHS.token}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': userAgent }, body: new URLSearchParams(grant).toString() });
  const body = (await res.json().catch(() => ({}))) as Partial<CliTokenResponse> & { error?: string };
  if (!res.ok || !body.access_token) throw new LoginError(body.error === 'invalid_grant' ? 'login_required' : 'token_failed', body.error ?? String(res.status));
  return body as CliTokenResponse;
}

/** コンソールの API（api は生成の関数に渡すクライアント、handoff はプロジェクトのトークンの引き継ぎ。失敗は LoginError） */
export type ConsoleClient = Readonly<{
  api: Client;
  handoff: (project: string) => Promise<CliHandoff>;
}>;

/** ログインの資格 */
export type CliSession = ConsoleClient &
  Readonly<{
    signedIn: () => boolean;
    consoleOrigin: () => string | null;
    projectAccess: (project: SelectedProject) => Promise<Readonly<{ token: string; apiBase: string }>>;
  }>;

/** 要求の本文（JSON は文字列、ほかはバイト列。本文のない要求は undefined） */
async function bodyOf(request: Request): Promise<BodyInit | undefined> {
  if (request.body === null) return undefined;
  return request.headers.get('content-type')?.includes('json') ? request.text() : new Uint8Array(await request.arrayBuffer());
}

/** 資格を付けてコンソールの API を呼ぶクライアント（access はオリジンとトークン） */
function consoleClientOf(access: () => Promise<Readonly<{ origin: string; token: string }>>, fetcher: typeof fetch, userAgent: string): ConsoleClient {
  const send = async (path: string, init: Readonly<{ method: string; headers: Headers; body: BodyInit | undefined }>) => {
    const { origin, token } = await access();
    const headers: Record<string, string> = {};
    keyedHeaders(init.method, init.headers).forEach((value, name) => { headers[name] = value; });
    // Tunasand はバイト列の本文を長さを示したものだけ受ける
    if (init.body instanceof Uint8Array) headers['content-length'] = String(init.body.byteLength);
    const res = await fetcher(`${origin}${path}`, { method: init.method, headers: { ...headers, authorization: `Bearer ${token}`, 'user-agent': userAgent }, body: init.body });
    if (!res.ok) throw new LoginError(res.status === 401 ? 'login_required' : 'rejected', `${res.status} ${(await res.text()).slice(0, 2000)}`);
    return res;
  };
  const api = createClient({
    baseUrl: BASE,
    throwOnError: true,
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      return send(`${url.pathname}${url.search}`, { method: request.method, headers: request.headers, body: await bodyOf(request) });
    },
  });
  const handoff = async (project: string) => (await (await send(CLI_AUTH_PATHS.handoff, { method: 'POST', headers: new Headers({ 'content-type': 'application/json' }), body: JSON.stringify({ project }) })).json()) as CliHandoff;
  return { api, handoff };
}

/** アプリの鍵の JWT の資格のクライアント（CI の公開。jwt は aud がコンソールのオリジンの JWT を作る） */
export const appKeyClientOf = (consoleOrigin: string, jwt: (audience: string) => Promise<string>, fetcher: typeof fetch, userAgent: string): ConsoleClient =>
  consoleClientOf(async () => ({ origin: consoleOrigin, token: await jwt(consoleOrigin) }), fetcher, userAgent);

/** ログインの資格（store から読み、期限の近いアクセストークンを作り直して保存する） */
export function cliSessionOf(store: CredentialStore, fetcher: typeof fetch, userAgent: string): CliSession {
  let current = store.read();
  const save = (next: StoredCredential) => {
    current = next;
    store.write(next);
  };

  /** コンソールのアクセストークン（ログインしていなければ login_required） */
  const consoleAccess = async (): Promise<Readonly<{ origin: string; token: string }>> => {
    if (!current) throw new LoginError('login_required');
    if (current.access && current.access.expiresAt - RENEW_BEFORE_SEC > nowSec()) return { origin: current.console, token: current.access.token };
    const issued = await consoleToken(current.console, { grant_type: 'refresh_token', refresh_token: current.refreshToken }, fetcher, userAgent).catch((e: unknown) => {
      if (e instanceof LoginError && e.code === 'login_required') store.clear();
      throw e;
    });
    save({ ...current, refreshToken: issued.refresh_token ?? current.refreshToken, access: { token: issued.access_token, expiresAt: nowSec() + issued.expires_in } });
    return { origin: current.console, token: issued.access_token };
  };

  /** コンソールの API のクライアント（コンソールのアクセストークンを付ける） */
  const client = consoleClientOf(consoleAccess, fetcher, userAgent);

  /** プロジェクトのアクセストークンと公開の API の基点（期限の近いものは交換し直す） */
  const projectAccess = async (project: SelectedProject): Promise<Readonly<{ token: string; apiBase: string }>> => {
    if (!current) throw new LoginError('login_required');
    const cached = current.project;
    if (cached?.id === project.id && cached.expiresAt - RENEW_BEFORE_SEC > nowSec()) return { token: cached.token, apiBase: cached.apiBase };
    const handoff = await client.handoff(project.id);
    const res = await fetcher(handoff.action, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': userAgent }, body: JSON.stringify({ token: handoff.token }) });
    const body = (await res.json().catch(() => ({}))) as Partial<CliProjectTokenResponse>;
    if (!res.ok || !body.access_token || !body.api_base) throw new LoginError('exchange_failed', String(res.status));
    save({ ...current!, project: { id: project.id, token: body.access_token, apiBase: body.api_base, expiresAt: nowSec() + (body.expires_in ?? 0) } });
    return { token: body.access_token, apiBase: body.api_base };
  };

  return {
    signedIn: () => current !== null,
    consoleOrigin: () => current?.console ?? null,
    ...client,
    projectAccess,
  };
}
