import { createApiClient } from '../../api/client.ts';
import * as api from '../../gen/workspace/sdk.gen.ts';
import type { GetAppPermissionsResponse, GetMeResponse } from '../../gen/workspace/types.gen.ts';
import type { ApiClient } from '../../internal/apiClient.ts';
import type { Immutable } from '../../internal/immutable.ts';

/* アプリのサーバーの経路の補助（文書 workspace.json の生成の関数を、アプリの ApiClient で呼ぶ） */

/** 呼んだ人のアカウント（can は操作の ID ごとの可否、record_id は結び付いたレコード、linked_collection はアカウントを結び付けるコレクション） */
export type AppUser = Immutable<GetMeResponse>;

/** 呼んだ人のアカウント */
const getMe = (client: ApiClient): Promise<AppUser> => api.getMe({ client: createApiClient(client) });

/** 呼んだ主体がコレクションに行える操作の ID */
export async function appCollectionCan(client: ApiClient, collection: string): Promise<readonly string[]> {
  return (await api.getSchema({ client: createApiClient(client) })).viewer_can?.[collection] ?? [];
}

/** アカウントが持つアプリの権限（key は権限、delegable は代理でも満たすか、held はアカウントが直接の権限で持つか） */
export type AppPermissionHolding = Immutable<GetAppPermissionsResponse['permissions'][number]>;

/**
 * 呼び出したアプリが定義する権限ごとに、アカウントが直接の権限（代理を含めない）で持つか
 * 結果は画面の出し分けに使う。遷移の条件（by.permissions）は保存のときにコアが判定する。メンバーでないアカウントは not_found
 */
export const getAppPermissions = async (client: ApiClient, account: string): Promise<readonly AppPermissionHolding[]> => (await api.getAppPermissions({ client: createApiClient(client), query: { account } })).permissions;
