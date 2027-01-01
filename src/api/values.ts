/* 公開の API の値の名前（イベントの種類、決まった ID とキー、入力の上限）。本体の同じ名前の値と同じ。文書にある列挙と上限は生成の schemas.gen.ts から読む */

import limits from '@tunasand/spec/definitions/limits.json' with { type: 'json' };
import { EventEffectSchema, LabelColorSchema, LabelDescriptionSchema, LabelNameSchema, LabelTargetsSchema, RunLogEntrySchema } from '../gen/workspace/schemas.gen.ts';
import type { GetCollectionRecordData, Level } from '../gen/workspace/types.gen.ts';

/** エンドユーザーの台帳を表す対象（アクティビティのコレクション、キーの対象） */
export const END_USERS_KEY_TARGET = '@end_users';

/** アクティビティのイベントの種類 */
export const ACTIVITY_EVENTS = { occurred: 'activity.occurred', rescheduled: 'activity.rescheduled', retracted: 'activity.retracted' } as const satisfies Readonly<Record<string, `${string}.${string}`>>;

/** ラベルのイベントの種類 */
export const LABEL_EVENTS = { attached: 'label.attached', detached: 'label.detached' } as const satisfies Readonly<Record<string, `${string}.${string}`>>;

/** エンドユーザーを作ったイベントの種類 */
export const END_USER_CREATED = 'end_user.created';

/** エンドユーザーのメールアドレスの確認を求めたイベントの種類 */
export const END_USER_EMAIL_CONFIRMATION_REQUESTED = 'end_user.email_confirmation_requested';

/** 利用権を保存したイベントの種類 */
export const ENTITLEMENT_SAVED = 'entitlement.saved';

/** メールアドレスの確認のトークンの形と有効の期間 */
export const EMAIL_CONFIRMATION = { pattern: /^[0-9a-f]{32}$/, ttlMs: 7 * 24 * 60 * 60 * 1000 } as const satisfies Readonly<{ pattern: RegExp; ttlMs: number }>;

/** プロジェクトのアクティビティの登録（名前空間、設定のキー、登録の ID） */
export const PROJECT_ACTIVITIES = { namespace: 'project', settingsKey: 'activities', registered: '16d22184-1e4e-530e-b443-60cadafa4680' } as const;

/** アクティビティの日時の既定（作成の日時） */
export const CREATED_AT = 'created_at';

/** フォームの送信を宣言したアクティビティのコレクション */
export const DECLARED_FORM = { declared: 'form' } as const;

/** イベントの効果の上限（名前の数。文書の EventEffect） */
export const EVENT_EFFECT_LIMITS = { namesMax: EventEffectSchema.properties.names.maxItems } as const;

/** サイトの実行のログの種類（code はコードの出力、send は拒否した送信、run は失敗した実行） */
export const RUN_LOG_KINDS = RunLogEntrySchema.properties.kind.enum;

/** 出来事を打ち消す種類（イベントの種類の一覧の undo。打ち消す種類のない出来事は載らない） */
export const EVENT_UNDO: Readonly<Record<string, string>> = { 'record.published': 'record.unpublished', 'end_user.created': 'end_user.deleted', 'end_user.channel_linked': 'end_user.channel_unlinked', 'end_user.channel_blocked': 'end_user.channel_unblocked', 'label.attached': 'label.detached', 'activity.occurred': 'activity.retracted', 'activity.rescheduled': 'activity.retracted' };

/** 表示名の解決の1回の ids の上限（GET /v0/display-names:resolve） */
export const DISPLAY_NAME_IDS_MAX = 100;

/** ファイルの本文の上限（バイト） */
export const FILE_SIZE_MAX = 10 * 1024 * 1024;

/** JSON の本文の上限（バイト） */
export const JSON_BODY_MAX = 1024 * 1024;

/** ロールの表示の確認で、確かめるロールの ID を送るヘッダー（画面のログインの GET だけ） */
export const VIEW_AS_HEADER = 'tunasand-view-as' satisfies keyof NonNullable<GetCollectionRecordData['headers']>;

/** ラベルの上限（数は文書の definitions/limits.json、字数は LabelName と LabelDescription、bulkMax は1回の付け外しの相手の数で LabelTargets） */
export const LABEL_LIMITS = {
  labelsMax: limits.collection_sizes.labels,
  perTargetMax: limits.labels.per_target_max,
  nameMaxChars: LabelNameSchema.maxLength,
  descriptionMaxChars: LabelDescriptionSchema.maxLength,
  bulkMax: LabelTargetsSchema.maxItems,
} as const;

/** ラベルの色（画面の部品の色の名前） */
export const LABEL_COLORS = LabelColorSchema.enum;

/** 表にない対象の既定のキー */
export const ANY_TARGET = '*';

/** 権限のキーで、すべてのコレクション（後から足すコレクションを含む） */
export const API_KEY_ALL_COLLECTIONS = '*';

/** アプリが外に出す操作の対象の頭（`@app:<アプリの ID>`。サイトの申告で、エンドユーザーの代理として呼ぶ同意） */
export const APP_ROUTE_TARGET_PREFIX = '@app:';

/** 設定の画面の area のうち、アプリの設定のページの節（マニフェストの設定の欄の後に足す。部品で描く画面だけ） */
export const APP_SETTINGS_SECTION_AREA = 'app';

/** 能力の要素: ホスティングするサイトへのアップロード */
export const DEPLOY_SITE_CAPABILITY = 'deploy_site';

/**
 * メールアドレスの紐付けの発行者の組（subject は小文字のアドレス）
 * - 確認のメールのコードかその返信で本人が受け取りを示したアドレスだけを持つ。ID トークンの発行者でないので、ログインには使えない
 */
export const EMAIL_IDENTITY = { issuer: 'tunasand:email', audience: 'tunasand' } as const satisfies Readonly<{ issuer: string; audience: string }>;

/**
 * 決済の顧客の紐付けの発行者（audience は決済のチャネルの ID、subject は外部のサービスの顧客の ID）
 * - 支払いは購入者の実在を示すので、確認済みの紐付けにする。ID トークンの発行者でないので、ログインには使えない
 */
export const PAYMENT_CUSTOMER_IDENTITY = { issuer: 'tunasand:payment' } as const satisfies Readonly<{ issuer: string }>;

/** プロジェクトの指標の名前空間と設定のキー */
export const PROJECT_INDICATORS = { namespace: 'project', settingsKey: 'indicators' } as const;

/** 能力の要素の頭 */
export const SITE_CAPABILITY_PREFIXES = { database: 'site_database:', storage: 'site_storage:', cron: 'site_cron:' } as const satisfies Readonly<Record<'database' | 'storage' | 'cron', string>>;

/**
 * アップロード・取り込みで受け付ける画像の形式（判定はファイルの先頭のバイト、申告の種類は不使用）
 * - SVG: スクリプトを含められ、ワークスペースのオリジンで配信すると実行されうるため対象外
 * - AVIF: OG 画像の生成（photon）が非対応のため対象外
 */
export const FILE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;

/** 契約の1つのファイルの大きさで決まる上限の印 */
const planSizeMax = (value: string): 'plan' => {
  if (value !== 'plan') throw new Error(`upload_size_max_unknown: ${value}`);
  return value;
};

/**
 * 目的ごとの上限（文書の definitions/limits.json の uploads）
 * - sizeMax: 1つのファイルの大きさ。plan は契約の1つのファイルの大きさ（subject_limits の file_size_max。契約の写しが読む）
 */
export const UPLOAD_PURPOSE_LIMITS = {
  import: { sizeMax: limits.uploads.import.size_max },
  file: { sizeMax: planSizeMax(limits.uploads.file.size_max) },
} as const satisfies Readonly<Record<'import' | 'file', Readonly<{ sizeMax: number | 'plan' }>>>;

/** 目的の1つのファイルの大きさ（fileSizeMax は契約の file_size_max） */
export const uploadSizeMaxOf = (purpose: keyof typeof UPLOAD_PURPOSE_LIMITS, fileSizeMax: number): number => {
  const { sizeMax } = UPLOAD_PURPOSE_LIMITS[purpose];
  return sizeMax === 'plan' ? fileSizeMax : sizeMax;
};

/** 権限の表の操作ごとに選択できる段階（作成に持ち主はなく、承認は作成と公開だけ） */
export const ACTION_LEVELS = {
  read: ['all', 'own', 'none'],
  create: ['all', 'approval', 'none'],
  update: ['all', 'own', 'none'],
  publish: ['all', 'own', 'approval', 'none'],
  delete: ['all', 'own', 'none'],
  freeze_record: ['all', 'own', 'none'],
} as const satisfies Readonly<Record<string, readonly Level[]>>;

/** API の鍵の発行の届け先の秘密値（delivered_to の <owner>:<id>/<key>。id はインストールかチャネルの ID、key は宣言された秘密値のキー） */
export type ApiKeyDestination = Readonly<{ owner: 'installation' | 'channel'; id: string; key: string }>;

/** API の鍵の delivered_to から届け先の秘密値（手元への発行 sealed と壊れた値は null） */
export function apiKeyDestinationOf(text: string | null): ApiKeyDestination | null {
  const m = /^([a-z]+):([^/]+)\/(.+)$/.exec(text ?? '');
  return m && (m[1] === 'installation' || m[1] === 'channel') ? { owner: m[1], id: m[2]!, key: m[3]! } : null;
}

/** エクスポートの成果物を残す日数（完了から。過ぎたらダウンロードできない） */
export const EXPORT_ARTIFACT_DAYS = 7;
