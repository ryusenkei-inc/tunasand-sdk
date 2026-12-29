import { CLI_VERSION } from './internal/accountClient.ts';
import { credentialStoreOf } from './internal/login/credentialStore.ts';
import { cliSessionOf, LoginError, userAgentOf } from './internal/login/session.ts';

/* 公開の SDK のエントリポイント login: tunasand login の資格（CLI の接続）で、プロジェクトの公開の API のアクセストークンを得る（Node）
   資格の置き場所は CLI と同じ（環境変数 TUNASAND_CONFIG_DIR で設定のディレクトリを替える）。権限はログインしたアカウントのメンバーシップのまま
   トークンは期限の前まで使い回し、ほかのプロジェクトを求めたときと期限の近いときに交換し直す */

/** トークンを得るプロジェクト（id はプロジェクトの ID、host はワークスペースのホスト名） */
export type LoginProject = Readonly<{ id: string; host: string }>;

/** プロジェクトのアクセストークンと公開の API の基点 */
export type ProjectToken = Readonly<{ token: string; apiBase: string }>;

export { LoginError };

/**
 * tunasand login の資格からプロジェクトのトークンを得る関数（env は設定のディレクトリを決める環境変数）
 * @throws LoginError `login_required`（ログインしていないか、資格の期限切れ）、`rejected`（メンバーでないプロジェクト）、`exchange_failed`
 */
export function loginProjectTokens(env: Readonly<Record<string, string | undefined>> = process.env, fetcher: typeof fetch = fetch): (project: LoginProject) => Promise<ProjectToken> {
  const session = cliSessionOf(credentialStoreOf(env), fetcher, userAgentOf(CLI_VERSION.value));
  return (project) => session.projectAccess({ ...project, name: null });
}
