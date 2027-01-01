import type * as gen from '../../gen/app/types.gen.ts';
import type * as workspaceGen from '../../gen/workspace/types.gen.ts';
import type { Immutable } from '../../internal/immutable.ts';

/* エンドユーザーの API の線の上の形（JSON は snake_case。日付は導入先のタイムゾーンの YYYY-MM-DD） */

/** エンドユーザーの状態 */
export type EndUserStatus = Immutable<gen.EndUserStatus>;

/** エンドユーザーの API の権利（ends_on は含む、null は終わりなし。expires_at は終了日の翌日の0時） */
export type EndUserApiEntitlement = Readonly<{ collection: Readonly<{ id: string; slug: string }>; record: Readonly<{ id: string; slug: string }>; starts_on: string; ends_on: string | null; expires_at?: string | null }>;

/**
 * エンドユーザーの API の応答（照合・状態の取得・紐付け）
 * - entitlements: 状態が active のときだけ、期限切れと開始前も含むすべて
 * - today: 権利の判定の基準の日、grace_sec: SDK の障害の間の猶予（秒）、display_name: 本人の表示名（照合と紐付けだけ）
 */
export type EndUserApiResult = Readonly<{
  end_user: Readonly<{ id: string; status: EndUserStatus; version?: number }>;
  entitlements: readonly EndUserApiEntitlement[];
  today: string;
  grace_sec?: number;
  display_name?: string | null;
}>;

/** 本人の特定の応答（created は今回作ったか） */
export type EndUserEnsureResult = Readonly<{ end_user: Readonly<{ id: string; status: EndUserStatus }>; created: boolean }>;

/** 利用権（installation_id と key は付与したインストールとそのキー） */
export type EndUserEntitlementView = Immutable<gen.EndUserEntitlementView>;

/** 利用権の保存の結果（event_id は記録したイベント） */
export type EndUserEntitlementResult = EndUserEntitlementView & Readonly<{ event_id: string | null }>;

/** エンドユーザーの状態の変化と削除のイベントの値 */
export type EndUserEventData = Readonly<{ end_user_id: string; from: EndUserStatus | null; to: EndUserStatus | null }>;

/** エンドユーザーの統合のイベントの値（end_user_id は統合先、merged_end_user_id は統合元） */
export type EndUserMergedEventData = Readonly<{ end_user_id: string; merged_end_user_id: string }>;

/** エンドユーザーのトークンの発行と更新の応答（expires_in はアクセストークンの秒） */
export type EndUserTokens = Immutable<workspaceGen.EndUserTokens>;
