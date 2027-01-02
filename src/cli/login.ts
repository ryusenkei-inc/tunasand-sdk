import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  createOrganization,
  createOrganizationApp,
  createOrganizationAppUpload,
  createOrganizationAppVersion,
  createOrganizationPort,
  createOrganizationTemplate,
  createProject,
  deleteOrganizationAppConnectionClient,
  deleteOrganizationAppPublisherSecret,
  finishOrganizationAppUpload,
  getMe,
  listOrganizationAppConnectionClients,
  listOrganizationAppPublisherSecrets,
  listOrganizationApps,
  listOrganizations,
  listProjects,
  replaceOrganizationAppUploadFile,
  updateOrganizationAppConnectionClient,
  updateOrganizationAppPublisherSecret,
} from '../gen/console/sdk.gen.ts';
import type { AppManifest } from '../gen/console/types.gen.ts';
import { ChannelModeSchema } from '../gen/app/schemas.gen.ts';
import { siteIndexJson } from './artifact/format/siteIndex.ts';
import { isUuid } from '../internal/wire.ts';
import { APP_SECRET_TAIL, CLI_AUTH_PATHS, CLI_CALLBACK_PATH, PUBLISHER_SECRET_PREFIXES, secretPathParamsOf } from '../internal/login/wire.ts';
import { ORGANIZATION_KEY_ALG, sendEach, signOrganizationJwt, signPublishJwt } from './site.ts';
import { APP_DIST } from './app.ts';
import { readArtifact } from './artifact/artifact.ts';
import { manifestWithoutSchema } from './artifact/manifest.ts';
import { portDocumentOf, portFileOf } from './port.ts';
import { templateDocumentOf, templateFileOf } from './template.ts';
import { CLI_VERSION } from '../internal/accountClient.ts';
import { envFileEntries } from './credentials.ts';
import { terminal } from '../internal/terminal.ts';
import { credentialStoreOf } from '../internal/login/credentialStore.ts';
import { appKeyClientOf, type CliSession, cliSessionOf, type ConsoleClient, consoleOriginOf, consoleToken, LoginError, organizationIdOf, projectByRef, readConfig, type SelectedProject, userAgentOf, writeConfig } from '../internal/login/session.ts';

/* tunasand login、logout、whoami、org、project、app、publish（package.json の bin tunasand のサブコマンド）
   - login: ブラウザーでコンソールの承認の画面（/cli）を開き、ループバック（127.0.0.1 の空いたポート）で認可のコードを受けて交換する（PKCE S256）
     --no-browser は URL を標準エラーに出すだけ。--console は送り先のコンソール（既定は本番）
   - logout: リフレッシュトークンを取り消し、保存した資格を消す
   - org list|create、project list|create|use: コンソールの API を login の資格で呼ぶ。project use は以後の命令の送り先を決める
   - app list|register: 組織のアプリの登録簿（組織の owner だけ）。register はマニフェスト（tunasand-app.json）と、--ui <ディレクトリ> の画面のコードを送る
   - publish: アプリの tunasand build の出力（--dir のアプリの dist/）を1つのバージョンで上げる
     dist/tunasand-app.json（マニフェスト）、dist/artifact/（サーバーの側のコード。公開の受付に索引を送り、Tunasand にない中身だけを送る）、dist/ui/（画面のコード）
     サイトは成果物を --artifact <ディレクトリ>、マニフェストを引数 <tunasand-app.json> で渡す
     --app はアプリの ID か短い名前（なければ dist/app.json の name）。名前で引けなければ、組織の資格で登録してから上げる
     出力はバージョンの ID と、サイトのバージョンならプレビューのページの URL を1行ずつ。--json は1行の JSON（id、name、version、published、published_at、previews）
     CI の資格は TUNASAND_PUBLISH_KEY の秘密鍵の JWK: 組織の公開の鍵（ML-DSA-65、組織の JWT。登録もできる）か、アプリの公開の鍵（tunasand site keygen、アプリの JWT。--app はアプリの ID）
     テンプレートのディレクトリ（--dir に template.json がある）は、文書の形を確かめてから組織のテンプレートの公開の経路へ送る（資格は login か組織の公開の鍵）
     出力は ID、slug、版と、最新と同じ文書なら unchanged。--json は1行の JSON（id、slug、version、published）
     ポートのディレクトリ（--dir に port.json がある）も同じ形で、組織のポートの公開の経路へ送る。出力は ID、slug、メジャー、リビジョン。--json は1行の JSON（id、slug、major、revision、published）
   - --org は組織の ID（UUID）かスラッグ（org list の組織から引く）。なければ TUNASAND_ORG。公開の鍵の資格は ID だけ
   - app secret list|set|delete: アプリの持ち主の秘密値（--app はアプリの ID か名前空間）。set の値は環境変数か --env-file の .env から読む
     set と delete は tunasand login の本人の確認から10分の間だけ通る。list --env-file は .env の値の末尾が登録の末尾と同じキーを並べる
   資格の値と秘密値は標準出力にも標準エラーにも出さない（出すのは名前、モード、末尾だけ） */

export const LOGIN_EXIT_CODES = { ok: 0, failed: 1, rejected: 2 } as const satisfies Readonly<Record<string, number>>;

/** 承認を待つ上限（ミリ秒） */
const LOGIN_WAIT_MS = 600_000;

const MESSAGES = {
  usage:
    'usage: tunasand login [--console <url>] [--no-browser] | logout | whoami | org <list|create --name <name> --slug <slug>> | project <list|create --org <id> --slug <slug> --name <name> [--apps <a,b>]|use <id>> | app <list --org <id>|register --org <id> [--app-name <name>] [--ui <dir>] <tunasand-app.json>> | publish [--org <id>] [--app <id|name>] [--dir <app|template|port>] [--artifact <dir>] [--json] [<tunasand-app.json>] | app secret <list --org <id> --app <id|name> [--env-file <file>]|set --org <id> --app <id|name> --name publisher:<key> --mode <live|sandbox> --from-env <name> [--public-value-from-env <name>] [--env-file <file>]|set --org <id> --app <id|name> --name connection:<kind> --client-id-from-env <name> --client-secret-from-env <name> [--env-file <file>]|delete --org <id> --app <id|name> --name <name> [--mode <mode>]>',
  open: (url: string) => `open: ${url}`,
  waiting: 'waiting: ブラウザーで「許可する」を押す',
  loggedIn: (console: string, store: string) => `logged_in: ${console}（保存先 ${store}）`,
  loggedOut: 'logged_out',
  denied: 'login_denied',
  timeout: 'login_timeout',
  whoami: (console: string, store: string, project: string) => `console: ${console}\nstore: ${store}\nproject: ${project}`,
  notLoggedIn: 'not_logged_in: tunasand login',
  using: (project: SelectedProject) => `using: ${project.id} ${project.host}`,
  projectNotFound: (ref: string) => `not_found: ${ref}（tunasand project list）`,
  appSaved: (id: string, version: string) => `saved: ${id} version ${version}`,
  preview: (url: string, installation: string, project: string) => `preview: ${url} installation ${installation} project ${project}`,
  appWarning: (path: string, message: string) => `warning: ${path}: ${message}`,
  manifestUnreadable: (file: string) => `manifest_unreadable: ${file}`,
  uiUnreadable: (dir: string) => `ui_unreadable: ${dir}`,
  appNotFound: (ref: string) => `not_found: ${ref}（tunasand app list）`,
  appNameMissing: (file: string) => `app_name_missing: ${file}（tunasand build か --app）`,
  appIdRequired: 'app_id_required: アプリの公開の鍵の --app はアプリの ID',
  organizationKeyRequired: (kind: string) => `organization_key_required: ${kind}の公開の鍵は組織の公開の鍵`,
  templateUnreadable: (file: string) => `template_unreadable: ${file}`,
  documentProblem: (file: string, path: string, message: string) => `${file}: ${path} (${message})`,
  portUnreadable: (file: string) => `port_unreadable: ${file}`,
  portPublished: (id: string, slug: string, major: number, revision: number, published: boolean) => `${published ? 'published' : 'unchanged'}: ${id} ${slug} major ${major} revision ${revision}`,
  templatePublished: (id: string, slug: string, version: number, published: boolean) => `${published ? 'published' : 'unchanged'}: ${id} ${slug} version ${version}`,
  orgIdRequired: 'org_id_required: 公開の鍵の --org は組織の ID',
  orgNotFound: (ref: string) => `not_found: ${ref}（tunasand org list）`,
  envValueMissing: (name: string) => `env_value_missing: ${name}`,
  secretSaved: (name: string, mode: string, tail: string | null) => `saved: ${name} ${mode} ${tail ?? '-'}`,
  secretDeleted: (name: string, mode: string) => `deleted: ${name} ${mode}`,
  reauthRequired: 'reauth_required: tunasand login（秘密値の登録と削除はログインから10分の間）',
} as const;

type Env = Readonly<Record<string, string | undefined>>;
type Options = Readonly<Record<string, string>>;

function argsOf(argv: readonly string[]): Readonly<{ command?: string; positional: readonly string[]; options: Options }> {
  const [command, ...rest] = argv;
  const options: Record<string, string> = {};
  const positional: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    if (arg === '--no-browser' || arg === '--json') options[arg.slice(2)] = 'true';
    else if (arg.startsWith('--')) options[arg.slice(2)] = rest[++i] ?? '';
    else positional.push(arg);
  }
  return { ...(command && { command }), positional, options };
}

const base64Url = (bytes: ArrayBuffer | Uint8Array) => Buffer.from(bytes as Uint8Array).toString('base64url');
const randomValue = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));

/** 既定のブラウザーで開く（Windows は引数をシェルに通さない rundll32） */
function openBrowser(url: string): void {
  const [command, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(command, args, { stdio: 'ignore', detached: true, windowsHide: true })
    .on('error', () => undefined)
    .unref();
}

/** ループバックでコードを1回受ける（state が合わない要求は拒む） */
function awaitCallback(state: string): Promise<Readonly<{ redirectUri: string; result: Promise<Readonly<{ code: string } | { error: string }>> }>> {
  return new Promise((resolveStart) => {
    let settle: (value: Readonly<{ code: string } | { error: string }>) => void = () => undefined;
    const result = new Promise<Readonly<{ code: string } | { error: string }>>((r) => (settle = r));
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (url.pathname !== CLI_CALLBACK_PATH || url.searchParams.get('state') !== state) {
        res.writeHead(404).end();
        return;
      }
      const code = url.searchParams.get('code');
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end(code ? 'Tunasand CLI: OK' : 'Tunasand CLI: denied');
      server.close();
      clearTimeout(timer);
      settle(code ? { code } : { error: url.searchParams.get('error') ?? 'access_denied' });
    });
    const timer = setTimeout(() => {
      server.close();
      settle({ error: 'timeout' });
    }, LOGIN_WAIT_MS);
    server.listen(0, '127.0.0.1', () => resolveStart({ redirectUri: `http://127.0.0.1:${(server.address() as AddressInfo).port}${CLI_CALLBACK_PATH}`, result }));
  });
}

async function login(options: Options, env: Env, fetcher: typeof fetch): Promise<number> {
  const consoleOrigin = consoleOriginOf(options.console, env);
  const verifier = randomValue();
  const challenge = base64Url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = randomValue();
  const { redirectUri, result } = await awaitCallback(state);
  const url = `${consoleOrigin}/cli?${new URLSearchParams({ redirect_uri: redirectUri, code_challenge: challenge, state })}`;
  terminal.error(MESSAGES.open(url));
  if (options['no-browser'] !== 'true') openBrowser(url);
  terminal.error(MESSAGES.waiting);
  const received = await result;
  if ('error' in received) return (terminal.error(received.error === 'timeout' ? MESSAGES.timeout : MESSAGES.denied), LOGIN_EXIT_CODES.rejected);
  const userAgent = userAgentOf(CLI_VERSION.value);
  const issued = await consoleToken(consoleOrigin, { grant_type: 'authorization_code', code: received.code, redirect_uri: redirectUri, code_verifier: verifier }, fetcher, userAgent);
  if (!issued.refresh_token) throw new LoginError('token_failed', 'no_refresh_token');
  const store = credentialStoreOf(env);
  store.write({ console: consoleOrigin, refreshToken: issued.refresh_token, access: { token: issued.access_token, expiresAt: Math.floor(Date.now() / 1000) + issued.expires_in } });
  writeConfig(env, { ...readConfig(env), console: consoleOrigin });
  terminal.out(MESSAGES.loggedIn(consoleOrigin, store.kind));
  return LOGIN_EXIT_CODES.ok;
}

async function logout(env: Env, fetcher: typeof fetch): Promise<number> {
  const store = credentialStoreOf(env);
  const current = store.read();
  if (current) await fetcher(`${current.console}${CLI_AUTH_PATHS.revoke}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': userAgentOf(CLI_VERSION.value) }, body: new URLSearchParams({ token: current.refreshToken }).toString() });
  store.clear();
  terminal.out(MESSAGES.loggedOut);
  return LOGIN_EXIT_CODES.ok;
}

/** マニフェストのファイル（形はコンソールが検査する。読めなければ undefined） */
const manifestOf = (file: string): AppManifest | undefined => {
  try {
    return manifestWithoutSchema(JSON.parse(readFileSync(file, 'utf8'))) as AppManifest;
  } catch {
    return undefined;
  }
};

/** 画面のコードのディレクトリのファイル（パスは / 区切り、中身は base64。読めなければ undefined） */
function uiCodeOf(dir: string): { ui: { files: { path: string; data: string }[] } } | undefined {
  try {
    const files = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => {
        const file = join(e.parentPath, e.name);
        return { path: relative(dir, file).split('\\').join('/'), data: readFileSync(file).toString('base64') };
      });
    return { ui: { files } };
  } catch {
    return undefined;
  }
}

/** サーバーの側のコードを持つバージョンの公開（開始、足りない中身の送信、完了） */
async function publishWithServer({ api: client }: ConsoleClient, at: Readonly<{ organization: string; app: string }>, manifest: AppManifest, code: ReturnType<typeof uiCodeOf>, dir: string) {
  const artifact = await readArtifact(dir);
  const index = Buffer.from(siteIndexJson(artifact.index)).toString('base64');
  const begun = await createOrganizationAppUpload({ client, path: at, body: { manifest, index, ...(code && { code }) } });
  await sendEach(begun.missing, (sha256) => replaceOrganizationAppUploadFile({ client, path: { ...at, upload: begun.upload, sha256 }, body: new Blob([artifact.blob(sha256) as Uint8Array<ArrayBuffer>]) }));
  return finishOrganizationAppUpload({ client, path: { ...at, upload: begun.upload } });
}

/** 登録と公開の結果を出す（--json は1行の JSON） */
function savedOutput(saved: Awaited<ReturnType<typeof createOrganizationApp>> & Readonly<{ published?: boolean }>, name: string | null, json: boolean): number {
  if (json) terminal.out(JSON.stringify({ id: saved.id, name, version: saved.version, published: saved.published ?? true, published_at: saved.published_at, previews: saved.previews }));
  else {
    terminal.out(MESSAGES.appSaved(saved.id, saved.version));
    for (const p of saved.previews) terminal.out(MESSAGES.preview(p.url, p.installation_id, p.project));
  }
  for (const w of saved.warnings) terminal.error(MESSAGES.appWarning(w.path, w.message));
  return LOGIN_EXIT_CODES.ok;
}

/** 組織のアプリの登録簿（list、register） */
async function appRegistry(session: ConsoleClient, command: string | undefined, org: string, options: Options, file: string | undefined): Promise<number> {
  if (command === 'list') {
    for (const a of await organizationAppsOf(session, org)) terminal.out(`${a.id}	${a.name ?? '-'}	${a.latest_published_at}	${a.status}	${a.label}`);
    return LOGIN_EXIT_CODES.ok;
  }
  if (command !== 'register' || !file) return (terminal.error(MESSAGES.usage), LOGIN_EXIT_CODES.failed);
  const manifest = manifestOf(file);
  if (manifest === undefined) return (terminal.error(MESSAGES.manifestUnreadable(file)), LOGIN_EXIT_CODES.failed);
  const code = options.ui ? uiCodeOf(options.ui) : undefined;
  if (options.ui && !code) return (terminal.error(MESSAGES.uiUnreadable(options.ui)), LOGIN_EXIT_CODES.failed);
  const saved = await createOrganizationApp({ client: session.api, path: { organization: org }, body: { name: options['app-name'] || null, manifest, ...(code && { code }) } });
  return savedOutput(saved, options['app-name'] || null, options.json === 'true');
}

/** 組織のアプリの全部（一覧のページをたどる） */
async function organizationAppsOf(session: ConsoleClient, org: string) {
  const apps: NonNullable<Awaited<ReturnType<typeof listOrganizationApps>>>['data'][number][] = [];
  for (let cursor: string | null | undefined; cursor !== null; ) {
    const page = await listOrganizationApps({ client: session.api, path: { organization: org }, query: { limit: 100, ...(cursor && { cursor }) } });
    apps.push(...page.data);
    cursor = page.next_cursor ?? null;
  }
  return apps;
}

/** 公開する中身（manifest はマニフェストのファイル、artifact はサーバーの側のコード、ui は画面のコード、name は dist/app.json の短い名前） */
type PublishInput = Readonly<{ manifest: string; artifact: string | null; ui: string | null; name: string | null; nameFile: string }>;

/** ビルドの出力（--dir のアプリの dist/）と、サイトの引数（--artifact と <tunasand-app.json>）の公開する中身 */
function publishInputOf(options: Options, file: string | undefined): PublishInput {
  const dist = join(resolve(options.dir || '.'), APP_DIST.dir);
  const present = (path: string) => (existsSync(path) ? path : null);
  const nameFile = join(dist, APP_DIST.app);
  let name: string | null = null;
  try {
    const value: unknown = JSON.parse(readFileSync(nameFile, 'utf8'));
    name = typeof value === 'object' && value !== null && typeof (value as { name?: unknown }).name === 'string' ? (value as { name: string }).name : null;
  } catch {
    name = null;
  }
  return { manifest: file ?? join(dist, APP_DIST.manifest), artifact: options.artifact || present(join(dist, APP_DIST.artifact)), ui: present(join(dist, APP_DIST.ui)), name, nameFile };
}

/** 1つのバージョンで上げる（ref はアプリの ID か短い名前。名前で引けなければ登録してから上げる） */
async function publish(session: ConsoleClient, org: string, ref: string, input: PublishInput, json: boolean): Promise<number> {
  const manifest = manifestOf(input.manifest);
  if (manifest === undefined) return (terminal.error(MESSAGES.manifestUnreadable(input.manifest)), LOGIN_EXIT_CODES.failed);
  const code = input.ui ? uiCodeOf(input.ui) : undefined;
  if (input.ui && !code) return (terminal.error(MESSAGES.uiUnreadable(input.ui)), LOGIN_EXIT_CODES.failed);
  const named = isUuid(ref) ? null : ref;
  const found = named === null ? ref : (await organizationAppsOf(session, org)).find((a) => a.name === named)?.id;
  const registered = found === undefined ? await createOrganizationApp({ client: session.api, path: { organization: org }, body: { name: named, manifest, ...(code && { code }) } }) : null;
  const at = { organization: org, app: found ?? registered!.id };
  if (registered && !input.artifact) return savedOutput(registered, named, json);
  const saved = input.artifact ? await publishWithServer(session, at, manifest, code, input.artifact) : await createOrganizationAppVersion({ client: session.api, path: at, body: { manifest, ...(code && { code }) } });
  return savedOutput(saved, named, json);
}

/** テンプレートの文書を組織のテンプレートの公開の経路へ送る（形の合わない文書は送らない） */
async function publishTemplate({ api: client }: ConsoleClient, organization: string, file: string, json: boolean): Promise<number> {
  const read = await templateDocumentOf(file);
  if ('unreadable' in read) return (terminal.error(MESSAGES.templateUnreadable(file)), LOGIN_EXIT_CODES.failed);
  if ('problems' in read) {
    for (const p of read.problems) terminal.error(MESSAGES.documentProblem(file, p.path, p.message));
    return LOGIN_EXIT_CODES.failed;
  }
  const saved = await createOrganizationTemplate({ client, path: { organization }, body: read.document });
  terminal.out(json ? JSON.stringify({ id: saved.id, slug: saved.slug, version: saved.version, published: saved.published }) : MESSAGES.templatePublished(saved.id, saved.slug, saved.version, saved.published));
  return LOGIN_EXIT_CODES.ok;
}

/** ポートの文書を組織のポートの公開の経路へ送る（形の合わない文書は送らない） */
async function publishPort({ api: client }: ConsoleClient, organization: string, file: string, json: boolean): Promise<number> {
  const read = await portDocumentOf(file);
  if ('unreadable' in read) return (terminal.error(MESSAGES.portUnreadable(file)), LOGIN_EXIT_CODES.failed);
  if ('problems' in read) {
    for (const p of read.problems) terminal.error(MESSAGES.documentProblem(file, p.path, p.message));
    return LOGIN_EXIT_CODES.failed;
  }
  const saved = await createOrganizationPort({ client, path: { organization }, body: read.document });
  terminal.out(json ? JSON.stringify({ id: saved.id, slug: saved.slug, major: saved.major, revision: saved.revision, published: saved.published }) : MESSAGES.portPublished(saved.id, saved.slug, saved.major, saved.revision, saved.published));
  return LOGIN_EXIT_CODES.ok;
}

/** 公開の資格（鍵がなければ login の資格。組織の公開の鍵は組織の JWT、アプリの公開の鍵は app のアプリの JWT。app が文書の名前のテンプレートとポートは組織の鍵だけ） */
function publishClientOf(session: CliSession, env: Env, options: Options, org: string, app: string | Readonly<{ document: string }>, fetcher: typeof fetch): ConsoleClient | Readonly<{ error: string }> {
  const secret = env.TUNASAND_PUBLISH_KEY;
  if (!secret) return session;
  const key: JsonWebKey = JSON.parse(secret);
  const keyed = (jwt: (audience: string) => Promise<string>) => appKeyClientOf(consoleOriginOf(options.console, env), jwt, fetcher, userAgentOf(CLI_VERSION.value));
  if (key.alg === ORGANIZATION_KEY_ALG) return keyed((audience) => signOrganizationJwt(key, org, audience));
  if (typeof app !== 'string') return { error: MESSAGES.organizationKeyRequired(app.document) };
  if (!isUuid(app)) return { error: MESSAGES.appIdRequired };
  return keyed((audience) => signPublishJwt(key, app, audience));
}

/** 値の末尾（登録簿の状態の tail と同じ規則。短い値は null） */
const tailOf = (value: string) => (value.length >= APP_SECRET_TAIL.tailMinChars ? value.slice(-APP_SECRET_TAIL.tailChars) : null);

const readEnvFile = (file: string) => envFileEntries(existsSync(file) ? readFileSync(file, 'utf8') : '');

/** アプリの持ち主の秘密値（list、set、delete。値は送るだけで、出力しない） */
async function appSecrets(session: CliSession, command: string | undefined, org: string, options: Options, env: Env): Promise<number> {
  const ref = options.app;
  if (!ref || (command !== 'list' && !options.name)) return (terminal.error(MESSAGES.usage), LOGIN_EXIT_CODES.failed);
  const app = (await organizationAppsOf(session, org)).find((a) => a.id === ref || a.name === ref);
  if (!app) return (terminal.error(MESSAGES.appNotFound(ref)), LOGIN_EXIT_CODES.rejected);
  const at = { organization: org, app: app.id };
  if (command === 'list') {
    const [secrets, clients] = await Promise.all([listOrganizationAppPublisherSecrets({ client: session.api, path: at }), listOrganizationAppConnectionClients({ client: session.api, path: at })]);
    const data = [
      ...secrets.data.flatMap((s) => ChannelModeSchema.enum.map((mode) => ({ name: `${PUBLISHER_SECRET_PREFIXES.publisher}${s.key}`, mode, ...s[mode] }))),
      ...clients.data.map((c) => ({ ...c, name: `${PUBLISHER_SECRET_PREFIXES.connection}${c.kind}`, mode: 'none' })),
    ];
    const local = options['env-file'] ? [...readEnvFile(options['env-file'])].map(([name, value]) => [name, tailOf(value)] as const) : null;
    for (const s of data) {
      const matched = local && (s.tail ? local.filter(([, tail]) => tail === s.tail).map(([name]) => name) : []);
      terminal.out([s.name, s.mode, s.configured ? 'set' : 'missing', s.client_id ?? '-', s.tail ?? '-', s.updated_at ?? '-', ...(matched ? [`local: ${matched.join(',') || '-'}`] : [])].join('\t'));
    }
    return LOGIN_EXIT_CODES.ok;
  }
  const name = options.name!;
  const { kind, key } = secretPathParamsOf(name);
  const client = kind === 'connection';
  const mode = options.mode === 'live' || options.mode === 'sandbox' ? options.mode : null;
  const file = options['env-file'] ? readEnvFile(options['env-file']) : null;
  const valueOf = (key: string | undefined) => (key ? ((file ? file.get(key) : env[key]) ?? '') : '');
  try {
    if (command === 'set') {
      const publicKey = client ? undefined : options['public-value-from-env'];
      const keys = client ? [options['client-id-from-env'], options['client-secret-from-env']] : [options['from-env'], ...(publicKey ? [publicKey] : [])];
      if (keys.some((k) => !k) || (!client && !mode)) return (terminal.error(MESSAGES.usage), LOGIN_EXIT_CODES.failed);
      const missing = keys.find((k) => !valueOf(k));
      if (missing) return (terminal.error(MESSAGES.envValueMissing(missing)), LOGIN_EXIT_CODES.failed);
      if (client) {
        const saved = await updateOrganizationAppConnectionClient({ client: session.api, path: { ...at, kind: key }, body: { client_id: valueOf(keys[0]), client_secret: valueOf(keys[1]) } });
        terminal.out(MESSAGES.secretSaved(name, 'none', saved.tail));
        return LOGIN_EXIT_CODES.ok;
      }
      const side = mode!;
      const saved = await updateOrganizationAppPublisherSecret({ client: session.api, path: { ...at, key }, body: { [side]: valueOf(keys[0]), ...(publicKey && { [`${side}_public_value`]: valueOf(publicKey) }) } });
      terminal.out(MESSAGES.secretSaved(name, side, saved[side].tail));
      return LOGIN_EXIT_CODES.ok;
    }
    if (command === 'delete') {
      if (client) await deleteOrganizationAppConnectionClient({ client: session.api, path: { ...at, kind: key } });
      else if (mode) await updateOrganizationAppPublisherSecret({ client: session.api, path: { ...at, key }, body: { [mode]: null } });
      else await deleteOrganizationAppPublisherSecret({ client: session.api, path: { ...at, key } });
      terminal.out(MESSAGES.secretDeleted(name, mode ?? '-'));
      return LOGIN_EXIT_CODES.ok;
    }
  } catch (e) {
    if (e instanceof LoginError && e.message.includes('"reauth_required"')) return (terminal.error(MESSAGES.reauthRequired), LOGIN_EXIT_CODES.rejected);
    throw e;
  }
  terminal.error(MESSAGES.usage);
  return LOGIN_EXIT_CODES.failed;
}

/** CLI の本体（area は login、logout、whoami、org、project、app、publish。終了の状態を返す。process.exit を呼ばない） */
export async function runLoginCli(area: string, argv: readonly string[], env: Env, fetcher: typeof fetch = fetch): Promise<number> {
  const flat = area === 'login' || area === 'logout' || area === 'whoami' || area === 'publish';
  const { command: given, positional, options } = argsOf(flat ? ['', ...argv] : argv);
  const command = area === 'publish' ? 'publish' : given;
  const session = cliSessionOf(credentialStoreOf(env), fetcher, userAgentOf(CLI_VERSION.value));
  try {
    if (area === 'login') return await login(options, env, fetcher);
    if (area === 'logout') return await logout(env, fetcher);
    if (area === 'whoami') {
      if (!session.signedIn()) return (terminal.error(MESSAGES.notLoggedIn), LOGIN_EXIT_CODES.failed);
      await getMe({ client: session.api });
      const project = readConfig(env).project;
      terminal.out(MESSAGES.whoami(session.consoleOrigin()!, credentialStoreOf(env).kind, project ? `${project.id} ${project.host}` : '-'));
      return LOGIN_EXIT_CODES.ok;
    }
    if (area === 'org' && command === 'list') {
      const { data } = await listOrganizations({ client: session.api });
      for (const o of data) terminal.out(`${o.id}\t${o.slug ?? '-'}\t${o.role}\t${o.name}`);
      return LOGIN_EXIT_CODES.ok;
    }
    if (area === 'org' && command === 'create' && options.name && options.slug) {
      const created = await createOrganization({ client: session.api, body: { name: options.name, slug: options.slug } });
      terminal.out(`created: ${created.id} ${created.slug ?? '-'}`);
      return LOGIN_EXIT_CODES.ok;
    }
    if (area === 'project' && command === 'list') {
      const selected = readConfig(env).project?.id;
      for (const p of (await listProjects({ client: session.api })).data) terminal.out(`${p.id === selected ? '*' : ' '} ${p.id}\t${p.host}\t${p.name ?? '-'}`);
      return LOGIN_EXIT_CODES.ok;
    }
    const orgRef = options.org || (area === 'publish' ? env.TUNASAND_ORG : undefined);
    const keyed = area === 'publish' && !!env.TUNASAND_PUBLISH_KEY;
    if (keyed && orgRef && !isUuid(orgRef.trim().toLowerCase())) return (terminal.error(MESSAGES.orgIdRequired), LOGIN_EXIT_CODES.failed);
    const org = orgRef && !keyed ? await organizationIdOf(session, orgRef) : orgRef?.trim().toLowerCase();
    if (orgRef && !org) return (terminal.error(MESSAGES.orgNotFound(orgRef)), LOGIN_EXIT_CODES.rejected);
    if (area === 'project' && command === 'create' && org && options.slug && options.name) {
      const body = { organization_id: org, slug: options.slug, name: options.name, ...(options.apps && { apps: options.apps.split(',') }) };
      const created = await createProject({ client: session.api, body });
      const project = { id: created.id, host: created.host, name: options.name };
      writeConfig(env, { ...readConfig(env), project });
      terminal.out(`created: ${created.id} ${created.host}`);
      terminal.out(MESSAGES.using(project));
      return LOGIN_EXIT_CODES.ok;
    }
    if (area === 'project' && command === 'use' && positional[0]) {
      const ref = positional[0];
      const project = await projectByRef(session, ref);
      if (!project) return (terminal.error(MESSAGES.projectNotFound(ref)), LOGIN_EXIT_CODES.rejected);
      writeConfig(env, { ...readConfig(env), project });
      terminal.out(MESSAGES.using(project));
      return LOGIN_EXIT_CODES.ok;
    }
    if (area === 'app' && command === 'secret' && org) return await appSecrets(session, positional[0], org, options, env);
    if (area === 'publish' && org) {
      const template = templateFileOf(resolve(options.dir || '.'));
      if (template) {
        const client = publishClientOf(session, env, options, org, { document: 'テンプレート' }, fetcher);
        if ('error' in client) return (terminal.error(client.error), LOGIN_EXIT_CODES.failed);
        return await publishTemplate(client, org, template, options.json === 'true');
      }
      const port = portFileOf(resolve(options.dir || '.'));
      if (port) {
        const client = publishClientOf(session, env, options, org, { document: 'ポート' }, fetcher);
        if ('error' in client) return (terminal.error(client.error), LOGIN_EXIT_CODES.failed);
        return await publishPort(client, org, port, options.json === 'true');
      }
      const input = publishInputOf(options, positional[0]);
      const ref = options.app || input.name;
      if (!ref) return (terminal.error(MESSAGES.appNameMissing(input.nameFile)), LOGIN_EXIT_CODES.failed);
      const client = publishClientOf(session, env, options, org, ref, fetcher);
      if ('error' in client) return (terminal.error(client.error), LOGIN_EXIT_CODES.failed);
      return await publish(client, org, ref, input, options.json === 'true');
    }
    if (area === 'app' && org) return await appRegistry(session, command, org, options, positional[0]);
    terminal.error(MESSAGES.usage);
    return LOGIN_EXIT_CODES.failed;
  } catch (e) {
    if (!(e instanceof LoginError)) throw e;
    terminal.error(e.message);
    return e.code === 'rejected' ? LOGIN_EXIT_CODES.rejected : LOGIN_EXIT_CODES.failed;
  }
}
