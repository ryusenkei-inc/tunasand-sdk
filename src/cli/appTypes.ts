import type { AppManifestDocument } from '../app/manifest.ts';
import { checkOrganizationAppManifests } from '../gen/console/sdk.gen.ts';
import type { AppManifest, AppManifestChecked } from '../gen/console/types.gen.ts';
import { CLI_VERSION } from '../internal/accountClient.ts';
import { credentialStoreOf } from '../internal/login/credentialStore.ts';
import { appKeyClientOf, cliSessionOf, type ConsoleClient, consoleOriginOf, organizationIdOf, userAgentOf } from '../internal/login/session.ts';
import { isUuid } from '../internal/wire.ts';
import { ORGANIZATION_KEY_ALG, signOrganizationJwt } from './site.ts';

/* tunasand types --app の取得: src/index.ts の app から作ったマニフェスト（登録の形）をコンソールの check_organization_app_manifests で検査し、コレクションの name ごとの値の JSON Schema を受ける
   - 資格: TUNASAND_PUBLISH_KEY の組織の鍵（CI。組織は ID）か tunasand login
   - 組織: --org か TUNASAND_ORG（ID かスラッグ） */

type Env = Readonly<Record<string, string | undefined>>;

const MESSAGES = {
  orgRequired: 'org_required: tunasand types --app --org <組織> か TUNASAND_ORG',
  orgIdRequired: 'org_id_required: 組織の鍵の --org は組織の ID',
  organizationKeyRequired: 'organization_key_required: TUNASAND_PUBLISH_KEY は組織の鍵',
  notLoggedIn: 'not_logged_in: tunasand login',
  orgNotFound: (ref: string) => `not_found: ${ref}（tunasand org list）`,
} as const;

type Access = Readonly<{ client: ConsoleClient; org: string }>;

/** 組織のコンソールのクライアント（失敗は文） */
async function organizationClientOf(orgRef: string | undefined, consoleRef: string | undefined, env: Env, fetcher: typeof fetch): Promise<Access | Readonly<{ error: string }>> {
  if (!orgRef) return { error: MESSAGES.orgRequired };
  const userAgent = userAgentOf(CLI_VERSION.value);
  if (env.TUNASAND_PUBLISH_KEY) {
    const key = JSON.parse(env.TUNASAND_PUBLISH_KEY) as Record<string, unknown>;
    if (key.alg !== ORGANIZATION_KEY_ALG) return { error: MESSAGES.organizationKeyRequired };
    const org = orgRef.trim().toLowerCase();
    if (!isUuid(org)) return { error: MESSAGES.orgIdRequired };
    return { client: appKeyClientOf(consoleOriginOf(consoleRef, env), (audience) => signOrganizationJwt(key, org, audience), fetcher, userAgent), org };
  }
  const session = cliSessionOf(credentialStoreOf(env), fetcher, userAgent);
  if (!session.signedIn()) return { error: MESSAGES.notLoggedIn };
  const org = await organizationIdOf(session, orgRef);
  return org ? { client: session, org } : { error: MESSAGES.orgNotFound(orgRef) };
}

/** マニフェスト（登録の形）の検査の応答（コレクションの name ごとの values_schema と delivered_values_schema。資格の不足は文） */
export async function checkedManifestOf(
  manifest: AppManifestDocument,
  name: string | null,
  options: Readonly<{ org?: string; console?: string }>,
  env: Env,
  fetcher: typeof fetch,
): Promise<AppManifestChecked | Readonly<{ error: string }>> {
  const access = await organizationClientOf(options.org || env.TUNASAND_ORG, options.console, env, fetcher);
  if ('error' in access) return access;
  return checkOrganizationAppManifests({ client: access.client.api, path: { organization: access.org }, body: { name, manifest: manifest as AppManifest } }); // 生成の本文の型は readonly を持たない
}
