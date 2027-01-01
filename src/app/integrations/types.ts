/* 文書 app.json の生成の型（深い読み取り専用にして同じ名前で書き出す。型引数とテンプレートリテラルを持つ本文の型は手で書く） */

import type * as gen from '../../gen/app/types.gen.ts';
import type { Immutable } from '../../internal/immutable.ts';

type ActivityOutwardData = Immutable<gen.ActivityOutwardData>;
export type FunctionHook = Immutable<gen.FunctionHook>;
type FunctionIssue = Immutable<gen.FunctionIssue>;
type FunctionRef = Immutable<gen.FunctionRef>;
type FunctionRequest = Immutable<gen.FunctionRequest>;
type InstallationDeletedData = Immutable<gen.InstallationDeletedData>;
type LabelOutwardData = Immutable<gen.LabelOutwardData>;
type LabelOutwardTarget = Immutable<gen.LabelOutwardTarget>;
export type ListCell = Immutable<gen.ListCell>;
export type ListCellTone = Immutable<gen.ListCellTone>;
export type ListColumnRequest = Immutable<gen.ListColumnRequest>;
export type ListColumnResponse = Immutable<gen.ListColumnResponse>;
export type PublishCheckRequest = Immutable<gen.PublishCheckRequest>;
type PublishCheckResponse = Immutable<gen.PublishCheckResponse>;
export type SaveCheckRequest = Immutable<gen.SaveCheckRequest>;
type SaveCheckResponse = Immutable<gen.SaveCheckResponse>;
export type SessionTokenClaims = Immutable<gen.SessionTokenClaims>;
export type WebhookAction = Immutable<gen.WebhookAction>;
type WebhookChangeAction = Immutable<gen.WebhookChangeAction>;
export type WebhookRecordData = Immutable<gen.WebhookRecordData>;
export type WebhookRecordType = Immutable<gen.WebhookRecordType>;

/** 名前つきのイベントのキー（`<名前空間>.<名前>`、例 endUser.status_changed） */
export type WebhookEvent = Immutable<gen.WebhookEvent>;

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
