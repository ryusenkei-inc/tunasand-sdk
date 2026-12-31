import { readFileSync, writeFileSync } from 'node:fs';
import { checkOrganizationAppManifests } from '../gen/console/sdk.gen.ts';
import type { AppManifest } from '../gen/console/types.gen.ts';
import { CLI_VERSION } from '../internal/accountClient.ts';
import { credentialStoreOf } from '../internal/login/credentialStore.ts';
import { appKeyClientOf, cliSessionOf, type ConsoleClient, consoleOriginOf, organizationIdOf, userAgentOf } from '../internal/login/session.ts';
import { isUuid } from '../internal/wire.ts';
import { ORGANIZATION_KEY_ALG, signOrganizationJwt } from './site.ts';
import { appTypesSourceOf } from './typesSource.ts';

/* tunasand build のアプリのコレクションの型: マニフェストをコンソールの check_organization_app_manifests で検査し、コレクションの name ごとの values_schema から型のファイルを書く
   - 資格: TUNASAND_PUBLISH_KEY の組織の鍵（CI。組織は ID）か tunasand login
   - 組織: --org か TUNASAND_ORG（ID かスラッグ） */

type Env = Readonly<Record<string, string | undefined>>;

const MESSAGES = {
  orgRequired: 'org_required: マニフェストにコレクションがある（tunasand build --org <組織> か TUNASAND_ORG）',
  orgIdRequired: 'org_id_required: 組織の鍵の --org は組織の ID',
  organizationKeyRequired: 'organization_key_required: TUNASAND_PUBLISH_KEY は組織の鍵',
  notLoggedIn: 'not_logged_in: tunasand login',
  orgNotFound: (ref: string) => `not_found: ${ref}（tunasand org list）`,
  written: (file: string) => `written: ${file}`,
} as const;

/** 組織のコンソールのクライアント（失敗は文） */
async function organizationClientOf(orgRef: string, consoleRef: string | undefined, env: Env, fetcher: typeof fetch): Promise<Readonly<{ client: ConsoleClient; org: string }> | Readonly<{ error: string }>> {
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

/** マニフェストのファイル（ビルドが書いた登録の形）のコレクションの型のファイルを書く（コレクションのないマニフェストは書かない。失敗は文、成功は null） */
export async function writeAppTypes(file: string, name: string | null, manifestFile: string, options: Readonly<{ org?: string; console?: string }>, env: Env, fetcher: typeof fetch): Promise<string | null> {
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as AppManifest;
  if (!manifest.collections?.length) return null;
  const orgRef = options.org || env.TUNASAND_ORG;
  if (!orgRef) return MESSAGES.orgRequired;
  const access = await organizationClientOf(orgRef, options.console, env, fetcher);
  if ('error' in access) return access.error;
  const checked = await checkOrganizationAppManifests({ client: access.client.api, path: { organization: access.org }, body: { name, manifest } });
  writeFileSync(file, await appTypesSourceOf(checked));
  console.log(MESSAGES.written(file));
  return null;
}
