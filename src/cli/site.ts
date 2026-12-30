import { writeFileSync } from 'node:fs';
import { newUuidV7 } from '../app/server/values.ts';
import { accountClientOf } from '../internal/accountClient.ts';
import { API_BASE } from '../internal/apiBase.ts';
import { apiCall, DataApiError } from '../internal/apiClient.ts';
import type { Installation, InstallationPlan } from '../gen/workspace/types.gen.ts';
import { terminal } from '../internal/terminal.ts';
import { runSiteBuildCli } from './artifact/site.ts';

/* tunasand site（package.json の bin tunasand のサブコマンド）
   - build: サイトの成果物を作る（artifact/site.ts の runSiteBuildCli）
   - keygen: アプリの公開の鍵の組を作る
     公開鍵は keygen が出す JWK（use が tunasand-publish）を、アプリの鍵として登録簿に登録する
     秘密鍵は CI の環境変数 TUNASAND_PUBLISH_KEY に置き、サイトに持たせない
   - switch: インストールを公開したバージョンに切り替える（--version はバージョンの ID）
     計画（preview_installations）を見て、そのダイジェストで適用する（apply_installations）。新しい版も古い版も同じ道
     同意の要る版（増える能力か、広がるデータの扱い）と、ほかのアプリも替える計画は適用せず、理由を出す（同意はワークスペースで行う）。資格は tunasand api と同じ
   - サイトのコードは tunasand publish が組織の登録簿に置き、バージョンの公開で配信される
   - アプリの JWT（signPublishJwt）と組織の JWT（signOrganizationJwt）の aud は基点のオリジン */

/** アプリの JWT の期限（秒、サーバーの上限の内） */
const JWT_TTL_SEC = 300;

/** 同時に送るファイルの数 */
const UPLOAD_CONCURRENCY = 6;

export const SITE_EXIT_CODES = { ok: 0, failed: 1, rejected: 2 } as const satisfies Readonly<Record<string, number>>;

const MESSAGES = {
  usage: 'usage: tunasand site build ... | keygen --out <file> | switch --installation <id> --version <id>',
  keygen: (file: string) => `keygen: 秘密鍵を ${file} に書いた（TUNASAND_PUBLISH_KEY に入れる。サイトの秘密の値に入れない）。次の公開鍵をアプリの鍵に登録する`,
  switched: (installation: string, version: string) => `switched: ${installation} ${version}`,
  unchanged: (installation: string, version: string) => `unchanged: ${installation} ${version}`,
  consentRequired: (installation: string, version: string) => `consent_required: ${installation} ${version}`,
  refused: (app: string, reason: string) => `refused: ${app} ${reason}`,
  othersChange: (apps: readonly string[]) => `plan_changes_other_apps: ${apps.join(' ')}`,
  noApp: (installation: string) => `installation_without_app: ${installation}`,
  status: (status: number, body: string) => `status: ${status} ${body}`,
} as const;

const base64url = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encodePart = (v: unknown) => base64url(new TextEncoder().encode(JSON.stringify(v)));

/** 公開の鍵（秘密鍵の JWK）でアプリの JWT を作る（ES256 か RS256） */
export async function signPublishJwt(privateJwk: Readonly<Record<string, unknown>>, appId: string, audience: string, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const alg = privateJwk.kty === 'EC' ? 'ES256' : 'RS256';
  const { use: _use, key_ops: _ops, ...jwk } = privateJwk;
  const key = await crypto.subtle.importKey('jwk', jwk as unknown as JsonWebKey, alg === 'ES256' ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const input = `${encodePart({ alg, typ: 'JWT', ...(typeof jwk.kid === 'string' && { kid: jwk.kid }) })}.${encodePart({ iss: appId, aud: audience, iat: nowSec, exp: nowSec + JWT_TTL_SEC })}`;
  const sig = await crypto.subtle.sign(alg === 'ES256' ? { name: 'ECDSA', hash: 'SHA-256' } : { name: 'RSASSA-PKCS1-v1_5' }, key, new TextEncoder().encode(input));
  return `${input}.${base64url(sig)}`;
}

/** 組織の公開の鍵の方式（サーバーは組織の公開鍵に ML-DSA-65 だけを受ける） */
export const ORGANIZATION_KEY_ALG = 'ML-DSA-65';

/** 組織の公開の鍵（ML-DSA-65 の秘密鍵の JWK）で組織の JWT を作る（iss は組織の ID。組織の登録と公開のすべて） */
export async function signOrganizationJwt(privateJwk: Readonly<Record<string, unknown>>, organization: string, audience: string, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', privateJwk as unknown as JsonWebKey, { name: ORGANIZATION_KEY_ALG }, false, ['sign']);
  const input = `${encodePart({ alg: ORGANIZATION_KEY_ALG, typ: 'JWT', ...(typeof privateJwk.kid === 'string' && { kid: privateJwk.kid }) })}.${encodePart({ iss: organization, aud: audience, iat: nowSec, exp: nowSec + JWT_TTL_SEC })}`;
  const sig = await crypto.subtle.sign({ name: ORGANIZATION_KEY_ALG }, key, new TextEncoder().encode(input));
  return `${input}.${base64url(sig)}`;
}

/** 鍵の JWK の use（publish はアプリの公開） */
export const APP_KEY_USES = { publish: 'tunasand-publish' } as const;

/** 公開の鍵の組を作る（秘密鍵の JWK と、登録する公開鍵の JWK） */
export async function generatePublishKey(): Promise<Readonly<{ privateJwk: JsonWebKey; publicJwk: Record<string, unknown> }>> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const kid = newUuidV7();
  const { key_ops: _, ext: __, ...pub } = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as unknown as Record<string, unknown>;
  const priv = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as unknown as Record<string, unknown>;
  return { privateJwk: { ...priv, kid } as unknown as JsonWebKey, publicJwk: { ...pub, kid, alg: 'ES256', use: APP_KEY_USES.publish } };
}

/** 引数（--name value） */
function argsOf(argv: readonly string[]): Readonly<{ command?: string; options: Readonly<Record<string, string>> }> {
  const [command, ...rest] = argv;
  const options: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) if (rest[i]!.startsWith('--')) options[rest[i]!.slice(2)] = rest[++i] ?? '';
  return { ...(command && { command }), options };
}

/** 足りない中身を同時に UPLOAD_CONCURRENCY 件まで送る */
export async function sendEach(hashes: readonly string[], send: (sha256: string) => Promise<unknown>): Promise<void> {
  const queue = [...hashes];
  const worker = async () => {
    for (let sha256 = queue.shift(); sha256 !== undefined; sha256 = queue.shift()) await send(sha256);
  };
  await Promise.all(Array.from({ length: Math.min(UPLOAD_CONCURRENCY, queue.length) }, worker));
}

type Env = Readonly<Record<string, string | undefined>>;

const INSTALLATIONS = `${API_BASE}/installations` as const;

/** 切り替えの計画の結論（適用しない理由か、適用してよいか） */
type SwitchPlan = Readonly<{ kind: 'apply'; digest: string }> | Readonly<{ kind: 'unchanged' | 'consent_required' }> | Readonly<{ kind: 'refused'; line: string }>;

/** 計画から切り替えの結論を決める（対象のアプリだけを替える計画で、増える能力とデータの扱いの同意が要らないときだけ適用する） */
function switchPlanOf(plan: InstallationPlan, appId: string): SwitchPlan {
  const refused = plan.nodes.find((node) => node.action === 'refuse');
  if (refused) return { kind: 'refused', line: MESSAGES.refused(refused.app.name ?? refused.app.id, refused.refusal?.reason ?? '') };
  const changed = plan.nodes.filter((node) => node.app.id !== appId && node.action !== 'keep');
  if (changed.length > 0) return { kind: 'refused', line: MESSAGES.othersChange(changed.map((node) => node.app.id)) };
  const target = plan.nodes.find((node) => node.app.id === appId);
  if (!target) return { kind: 'refused', line: MESSAGES.refused(appId, 'not_in_plan') };
  if (target.action === 'keep') return { kind: 'unchanged' };
  if (target.action === 'hold' || target.added.length > 0 || target.data_handling.consent_required) return { kind: 'consent_required' };
  return { kind: 'apply', digest: plan.digest };
}

/** インストールを version に切り替える（計画を見て、同意の要らない切り替えだけを適用する） */
async function switchSite(installation: string, version: string, env: Env, fetcher: typeof fetch): Promise<number> {
  const client = await accountClientOf(env, fetcher);
  if ('error' in client) return (terminal.error(client.error), SITE_EXIT_CODES.failed);
  try {
    const current = await apiCall<Installation>(client, 'GET', `${INSTALLATIONS}/${encodeURIComponent(installation)}`);
    if (!current.app_id) return (terminal.error(MESSAGES.noApp(installation)), SITE_EXIT_CODES.rejected);
    const apps = [{ app_id: current.app_id, version_id: version }];
    const decided = switchPlanOf(await apiCall<InstallationPlan>(client, 'POST', `${INSTALLATIONS}:preview`, { apps }), current.app_id);
    if (decided.kind === 'refused') return (terminal.error(decided.line), SITE_EXIT_CODES.rejected);
    if (decided.kind === 'apply') await apiCall(client, 'POST', `${INSTALLATIONS}:apply`, { apps, digest: decided.digest });
    terminal.out((decided.kind === 'apply' ? MESSAGES.switched : decided.kind === 'unchanged' ? MESSAGES.unchanged : MESSAGES.consentRequired)(installation, version));
    return SITE_EXIT_CODES.ok;
  } catch (e) {
    if (e instanceof DataApiError) return (terminal.error(MESSAGES.status(e.status, e.body)), SITE_EXIT_CODES.rejected);
    throw e;
  }
}

/** CLI の本体（終了の状態を返す。process.exit を呼ばない） */
export async function runSiteCli(argv: readonly string[], env: Env = {}, fetcher: typeof fetch = fetch): Promise<number> {
  const { command, options } = argsOf(argv);
  if (command === 'build') return runSiteBuildCli(argv, env);
  try {
    if (command === 'switch' && options.installation && options.version) return await switchSite(options.installation, options.version, env, fetcher);
    if (command !== 'keygen' || !options.out) return (terminal.error(MESSAGES.usage), SITE_EXIT_CODES.failed);
    const { privateJwk, publicJwk } = await generatePublishKey();
    writeFileSync(options.out, JSON.stringify(privateJwk), { mode: 0o600, flag: 'wx' });
    terminal.out(MESSAGES.keygen(options.out));
    terminal.out(JSON.stringify(publicJwk));
    return SITE_EXIT_CODES.ok;
  } catch (e) {
    terminal.error(e instanceof Error ? e.message : String(e));
    return e instanceof DataApiError ? SITE_EXIT_CODES.rejected : SITE_EXIT_CODES.failed;
  }
}
