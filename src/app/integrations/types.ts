/* 文書 app.json の生成の型（深い読み取り専用にして同じ名前で書き出す。型引数とテンプレートリテラルを持つ本文の型は手で書く） */

import type * as Gen from '../../gen/app/types.gen.ts';
import type { Immutable } from '../../internal/immutable.ts';

type ActivityOutwardData = Immutable<Gen.ActivityOutwardData>;
export type FunctionHook = Immutable<Gen.FunctionHook>;
type FunctionIssue = Immutable<Gen.FunctionIssue>;
type FunctionRef = Immutable<Gen.FunctionRef>;
type FunctionRequest = Immutable<Gen.FunctionRequest>;
type InstallationDeletedData = Immutable<Gen.InstallationDeletedData>;
type LabelOutwardData = Immutable<Gen.LabelOutwardData>;
type LabelOutwardTarget = Immutable<Gen.LabelOutwardTarget>;
export type ListCell = Immutable<Gen.ListCell>;
export type ListCellTone = Immutable<Gen.ListCellTone>;
export type ListColumnRequest = Immutable<Gen.ListColumnRequest>;
export type ListColumnResponse = Immutable<Gen.ListColumnResponse>;
export type PublishCheckRequest = Immutable<Gen.PublishCheckRequest>;
type PublishCheckResponse = Immutable<Gen.PublishCheckResponse>;
export type SaveCheckRequest = Immutable<Gen.SaveCheckRequest>;
type SaveCheckResponse = Immutable<Gen.SaveCheckResponse>;
export type SessionTokenClaims = Immutable<Gen.SessionTokenClaims>;
export type WebhookAction = Immutable<Gen.WebhookAction>;
type WebhookChangeAction = Immutable<Gen.WebhookChangeAction>;
export type WebhookRecordData = Immutable<Gen.WebhookRecordData>;
export type WebhookRecordType = Immutable<Gen.WebhookRecordType>;

/** 名前つきのイベントのキー（`<名前空間>.<名前>`、例 endUser.status_changed） */
export type WebhookEvent = Immutable<Gen.WebhookEvent>;

/**
 * json の形式の本文（Standard Webhooks の形）
 * - type: イベントの短い名前、timestamp: イベントの日時（ISO 8601、再送しても同じ値）
 * - 重複の除去はヘッダーの webhook-id（イベントの ID、全送り先と再送で同じ値）で行う
 */
export type WebhookMessage<T extends string = string, D = Readonly<Record<string, unknown>>> = Readonly<{ type: T; timestamp: string; data: D }>;

/** レコードのイベントの本文 */
type WebhookBody = WebhookMessage<WebhookRecordType, WebhookRecordData>;

/** 名前つきのイベントの本文（エンドユーザー、取り込み、インストールのイベント） */
type WebhookAppBody = WebhookMessage<WebhookEvent>;
