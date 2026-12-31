/* 線の上の名前と値（ヘッダー、クエリ、トークンの接頭辞、受け口のパス、配信の操作、エンドユーザーの API の失敗のコードとイベント）
   本体の同じ値の写し。公開の入口に出る値は本体の試験が照合し、CLI が呼ぶ操作と本文は openapi-contract.test.ts が文書に対して確かめる */

import { EndUsersSettingsBodySchema } from '../gen/workspace/schemas.gen.ts';
import { ErrorCodeSchema } from '../gen/app/schemas.gen.ts';
import errors from '@tunasand/spec/definitions/errors.json' with { type: 'json' };
import type { ListCollectionRecordsData } from '../gen/workspace/types.gen.ts';

/** 配信の読み取りの要求のヘッダーとクエリの名前（文書の list_collection_records の parameters） */
type ReadHeader = keyof NonNullable<ListCollectionRecordsData['headers']>;
type ReadQuery = keyof NonNullable<ListCollectionRecordsData['query']>;

/** 失敗の応答の本文の形（RFC 9457） */
export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

/** 配信の応答の印のヘッダー（stale はキャッシュの古い値、partial は一部の失敗） */
export const DELIVERY_MARK_HEADERS = { stale: 'tunasand-stale', partial: 'tunasand-partial' } as const satisfies Record<string, string>;

/** 呼び出しの主体を名指すヘッダー（エンドユーザーの代理、資格、セッション）。付いた要求の応答は主体ごとに違うため、共有のキャッシュに置かない */
export const CALLER_HEADERS = ['tunasand-end-user' satisfies ReadHeader, 'authorization', 'cookie'] as const;

/** 主体を名指す要求か */
export const namesCaller = (headers: Headers): boolean => CALLER_HEADERS.some((name) => headers.has(name));

/** 共有のキャッシュに置いてよい期限つきの Cache-Control（秒） */
export const publicCacheFor = (maxAgeSec: number): string => `public, max-age=${maxAgeSec}`;

/** 配信の読む版（published は公開中の版、latest は公開していない編集を含む最新の版） */
export type PerspectiveName = 'published' | 'latest';

/** 読む版の選択のクエリの名前 */
export const PERSPECTIVE_QUERY = { perspective: 'perspective', revision: 'revision', at: 'at' } as const satisfies Readonly<Record<string, ReadQuery>>;

/** ホスティングのサイトのコードに渡す配信の操作の名前 */
export const DELIVERY_OPERATION_NAME = 'delivery';

/** 配信の操作に渡せる要求のヘッダー（GET でない呼び出しの冪等の鍵を含む） */
export const DELIVERY_OPERATION_REQUEST_HEADERS = ['accept', 'content-type', 'if-none-match', 'tunasand-end-user', 'idempotency-key'] as const;

/** 配信の操作の入力（path は配信 API の基点からのパスとクエリ） */
export type DeliveryOperationInput = Readonly<{
  method: 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  headers: readonly (readonly [string, string])[];
  body: string | null;
}>;

/** 秘密の値の接頭辞（読み取りのトークンと版の閲覧の券） */
export const SECRET_TOKEN_PREFIXES = { readToken: 'tns_ps_', perspectiveTicket: 'tns_pt_' } as const satisfies Record<string, `${string}_`>;

/** UUID の文字列の形か（小文字の16進とハイフン） */
export const isUuid = (value: string): boolean => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);

/** 基盤の ID を寛容に読んだ正の形（Crockford の base32 の小文字26文字。読めなければ null） */
export function parseInfraId(value: string): string | null {
  const normalized = value.trim().toLowerCase().replace(/[il]/g, '1').replace(/o/g, '0');
  return /^[0-7][0-9a-hjkmnp-tv-z]{25}$/.test(normalized) ? normalized : null;
}

/** 画面の計測の受け口（サイトのオリジンのパス） */
export const PAGE_METRICS_PATH = '/_tunasand/metrics';

/** 計測の名前と単位（ms はミリ秒、score は単位のない値） */
export const PAGE_METRICS = { TTFB: 'ms', FCP: 'ms', LCP: 'ms', INP: 'ms', CLS: 'score', DCL: 'ms', LOAD: 'ms' } as const;
export type PageMetricName = keyof typeof PAGE_METRICS;

/** フォームのボットの検証のトークンの項目 */
export const FORM_BOT_TOKEN_FIELD = 'bot_token';

/** 配信 API の GET /forms/<コレクション> の bot_challenge（検証が要らないフォームは null） */
export type FormBotChallenge = Readonly<{ provider: 'turnstile'; site_key: string; token_field: typeof FORM_BOT_TOKEN_FIELD }>;

/** エンドユーザーのイベントの名前 */
export const END_USER_EVENTS = { statusChanged: 'end_user.status_changed', deleted: 'end_user.deleted', merged: 'end_user.merged' } as const satisfies Record<string, `${string}.${string}`>;

const apiErrorsOf = (codes: readonly string[]) => ErrorCodeSchema.enum.filter((code) => codes.includes(code));

/** エンドユーザーの API の業務の失敗のコード（ほかは配信 API の共通のエラー。文書の definitions/errors.json の apis） */
export const END_USER_API_ERRORS = apiErrorsOf(errors.apis.end_users);

/** 本人のレコードのエンドポイント（/collections/<コレクション>/records）の業務の失敗のコード */
export const SELF_API_ERRORS = apiErrorsOf(errors.apis.self);

const GRACE_SEC = EndUsersSettingsBodySchema.properties.grace_sec;

/** SDK の障害の間の猶予の秒の範囲（設定の grace_sec。範囲は文書の EndUsersSettingsBody） */
export const END_USER_GRACE_SEC = { min: GRACE_SEC.minimum, max: GRACE_SEC.maximum, initial: 0 } as const;

/** 外へ送るイベントの本文 */
export type WebhookMessage<T extends string = string, D = Readonly<Record<string, unknown>>> = Readonly<{ type: T; timestamp: string; data: D }>;
