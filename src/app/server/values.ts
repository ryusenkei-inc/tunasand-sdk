/* アプリのサーバーの側の定数と小さな関数（コアの契約と同じ値） */

import type { AppCheckAnswer, AppCheckCall, AppPageRequest, AppPortErrorCode, AppRecord, AppRecordCondition, AppRecordPage, AppSettingRowField, CalendarField, ListSpec } from './types.ts';
import type { AppDeclaredSave, AppEvent, AppPortResult, AppScope, AppSettings, AppRouteRequest, SaveCheck, SaveChecksOf, SettingRow, WorkspaceClient, WorkspaceRecordPage } from './declarations.ts';
import { formatMessage, type ParamsArg, type ParamValue, problemOf, problemText } from '../../internal/messages.ts';
import type * as Gen from '../../gen/app/types.gen.ts';
import { API_BASE } from '../../internal/apiBase.ts';
import type { Immutable } from '../../internal/immutable.ts';

/** 口の ID（マニフェストの requires と provides に書く名前） */
export const DISPLAY_NAMES_PORT = 'tunasand:display-names@1';
export const CALENDAR_PORT = 'tunasand:calendar@1';
export const HOSTING_PORT = 'tunasand:hosting@1';
export const SPEECH_TO_TEXT_PORT = 'tunasand:speech-to-text@1';
export const IMAGE_GENERATION_PORT = 'tunasand:image-generation@1';
export const TEXT_TO_SPEECH_PORT = 'tunasand:text-to-speech@1';
export const MESSAGE_PORT = 'tunasand:message@1';
export const PAYMENT_PORT = 'tunasand:payment@1';
export const SEARCH_PORT = 'tunasand:search-performance@1';
/** メールの送信の部品（provides に書くと、プロジェクトのメールの送信をこのアプリの mailTransport で送る） */
export const MAIL_TRANSPORT_PORT = 'tunasand:mail-transport@1';

/** 実行中に作る行の ID（UUID v7） */
export function newUuidV7(now = Date.now()): string {
  const b = new Uint8Array(16);
  let t = now;
  for (let i = 5; i >= 0; i--) {
    b[i] = t % 256;
    t = Math.floor(t / 256);
  }
  b.set(crypto.getRandomValues(new Uint8Array(10)), 6);
  b[6] = 0x70 | (b[6]! & 0x0f);
  b[8] = 0x80 | (b[8]! & 0x3f);
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** 一覧の列の絞り込みの ID の件数の上限 */
export const LIST_FILTER_IDS_MAX = 100;

/** フォームのイベントの名前 */
export const FORM_EVENTS = { submitted: 'form.submitted' } as const satisfies Record<string, `${string}.${string}`>;

/** 経路が受け付ける資格（PERSON は人だけ、DELEGABLE は人の代理のアプリと MCP の接続にも開く） */
export const PERSON = ['session'] as const;
export const DELEGABLE = ['session', 'account_token'] as const;

/** パスの値のほかに入力を持たないルートの入力の宣言 */
export const NO_INPUT = {} as const satisfies AppRouteRequest;

/** アプリの経路の公開の API のパス（app はアプリの短い名前。アプリの経路は /v0/apps/<短い名前> の下） */
export const appRoutePathOf = (app: string, path: `/${string}`): `${typeof API_BASE}/apps/${string}` => `${API_BASE}/apps/${app}${path}`;

/**
 * 管理の API と公開の API の一覧を、続きのカーソル next_cursor が尽きるまで読む（読めなければその応答）
 * - path は一覧の経路（クエリを含めてよい）。1要求ごとに件数と走査の上限は効く
 */
async function workspaceListAll<T>(workspace: WorkspaceClient, path: `/api/${string}` | `${typeof API_BASE}/${string}`): Promise<T[] | Response> {
  const items: T[] = [];
  let next: string | null = null;
  do {
    const res = await workspace.fetch(next === null ? path : `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(next)}`);
    if (!res.ok) return res;
    const page = (await res.json()) as { data: T[]; next_cursor: string | null };
    items.push(...page.data);
    next = page.next_cursor;
  } while (next !== null);
  return items;
}

/** 設定値のないアプリの設定値の解釈 */
export const NO_SETTINGS: AppSettings<Readonly<Record<string, never>>> = { parse: () => ({}) };

/** 常駐でない通知の種類 */
const APP_NOTICE_KINDS = ['review', 'returned', 'mention', 'conversation', 'booking', 'task'] as const;

/** 通知のメールの種類 */
const APP_MAIL_KINDS = ['record_received', 'record_assigned'] as const;

/** 通知の上限（accountsMax は宛先の数、keyMaxChars はキーの字数、shownMax と shownDays は受信箱の表示、keepDays と logKeepDays は保存の日数） */
const NOTICE_LIMITS = { accountsMax: 50, keyMaxChars: 200, shownMax: 100, shownDays: 30, keepDays: 90, logKeepDays: 365 } as const satisfies Readonly<Record<string, number>>;

/** アプリ用の状態の置き場の上限（キーの字数、値の JSON の UTF-8 のバイト数、インストールごとのキーの数） */
const APP_STATE_LIMITS = { keyMaxChars: 200, valueMaxBytes: 16_384, keysMax: 200 } as const satisfies Readonly<Record<string, number>>;

/** レコードの絞り込みの上限（値の一覧の件数） */
export const APP_RECORD_QUERY_LIMITS = { valuesMax: 100 } as const satisfies Readonly<Record<string, number>>;

/** ファイルの読み出しの上限（readMaxBytes はバイト数、signTtlSec と signMaxTtlSec は署名の期限の既定と上限の秒） */
const APP_FILE_LIMITS = { readMaxBytes: 10_485_760, signTtlSec: 3600, signMaxTtlSec: 86_400 } as const satisfies Readonly<Record<string, number>>;

/**
 * アプリの口の呼ぶ側の誤りのコード（アプリのコードを直すまで回復しない。結果にせず、このコードを code に持つ UsageError を投げる）
 * - 宣言のないコレクション・イベント・秘密値・ポート・メール・チャネルの種類、未登録の発行者、DB だけの文脈、この環境に入っていない
 */
const APP_USAGE_ERRORS = ['app_collection_undeclared', 'app_secret_undeclared', 'app_port_undeclared', 'app_scope_without_bindings', 'app_not_installed', 'end_user_identity_unregistered', 'app_entry_trigger_undeclared', 'app_channel_undeclared', 'app_mail_undeclared', 'app_record_condition_end_user', 'app_inbound_transition_invalid', 'app_event_undeclared', 'app_action_kind_undeclared'] as const;

/** 集計の作り直しの処理の ID（実行の記録と、運営者の経路の名指し） */
const aggregateJobIdOf = (app: string, collection: string): string => `${app}.${collection}`;

/** レコードの保存のイベントを宣言のコレクションの保存に読み替える（宣言の外の保存は null。C は tunasand types --app の AppCollections） */
export const declaredSaveOf = <C = Record<never, never>>({ subject, data }: AppEvent<'record.saved', C>): AppDeclaredSave<C> | null =>
  data.declared && subject ? { ...data.declared, id: subject.id, action: data.action, imported: data.imported } : null;

/**
 * コレクションごとの保存の前の検査から AppServerParts の check を組む（collectionId はマニフェストのコレクションの名前をこの環境の ID に解く）
 * 答えの values は検査が変えた項目だけ。publish_check と、表にないコレクションの呼び出しは問題も補正もなし
 */
export const checkOfSaveChecks = <C = Record<never, never>>(collectionId: (scope: AppScope, collection: string) => Promise<string>, checks: readonly SaveChecksOf<C>[]) => async (scope: AppScope, { name, input }: AppCheckCall): Promise<AppCheckAnswer> => {
  if (name !== 'save_check') return { issues: [], values: null };
  // コレクションごとに型の違う検査を、名前で引いて本体の検査の済んだ値で呼ぶ（検査の引数と結果の型は C の側で決まる）
  for (const c of checks as unknown as readonly SaveCheck[]) {
    if ((await collectionId(scope, c.collection)) !== input.collection.id) continue;
    const result = await c.check({ scope, values: input.values, id: input.record?.id ?? null, imported: input.hook === 'save_check' && input.imported === true });
    if ('problems' in result) return { issues: result.problems, values: null };
    const changed = Object.entries(result.values).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(input.values[k]));
    return { issues: [], values: changed.length ? Object.fromEntries(changed) : null };
  }
  return { issues: [], values: null };
};

/** 一覧のページを next が尽きるまで読む（ページ送りの画面を持たない利用者の仮の形。1要求ごとの上限は効き、拒否はそのページの拒否） */
export async function allRecordPages<R>(read: (page: AppPageRequest) => Promise<AppPortResult<AppRecordPage<R>>>): Promise<AppPortResult<R[]>> {
  const records: R[] = [];
  let cursor: string | undefined;
  do {
    const page = await read(cursor === undefined ? {} : { cursor });
    if (!page.ok) return page;
    records.push(...page.value.records);
    cursor = page.value.next ?? undefined;
  } while (cursor !== undefined);
  return { ok: true, value: records };
}

/** 読んだ時点の版と遷移の印を書き込みの条件にする（record は records の口のレコード。版を読んでいないレコードは例外） */
export function conditionOf(collection: string, record: Pick<AppRecord, '_id' | '_version' | '_transition_id'>): AppRecordCondition {
  if (record._version === undefined) throw new Error('record_version_unread');
  return { collection, record: record._id, version: record._version, transition_id: record._transition_id ?? null };
}

/** ホスティングの提供者の設定のキー（enabled のほかは text。値の形は SITE_PWA_PATTERNS） */
export const SITE_PWA_SETTINGS = {
  enabled: 'pwa',
  name: 'pwa_name',
  shortName: 'pwa_short_name',
  icon: 'pwa_icon',
  themeColor: 'pwa_theme_color',
  startUrl: 'pwa_start_url',
} as const satisfies Record<string, string>;

/** 設定の値の形（提供者の設定の宣言の pattern。アンカーはコアが付ける） */
export const SITE_PWA_PATTERNS = {
  name: '.{1,45}',
  shortName: '.{1,12}',
  icon: '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}',
  themeColor: '#[0-9a-fA-F]{6}',
  startUrl: '/(?:[^/\\s][^\\s]{0,199})?',
} as const satisfies Record<string, string>;

/** ページの計測の設定のキー */
export const PAGE_METRICS_SETTING = 'page_metrics';

/** ページの計測の点数の値の倍率（CLS は1000倍の整数で送る） */
export const PAGE_METRIC_SCORE_SCALE = 1000;

/** 公開の後の描き直しの提供者の設定のキー */
export const SITE_PRERENDER_SETTING = 'prerender';

/** 公開の後の描き直しの上限（rows は行の数、paths は1回の描き直しのパスの数、pathLength はパスの文字数） */
export const SITE_PRERENDER_LIMITS = { rows: 20, paths: 20, pathLength: 256 } as const satisfies Readonly<Record<string, number>>;

/** 描き直しの宣言の1行（collection はコレクションの ID、空はすべての公開） */
export type SitePrerenderRule = Immutable<Gen.SitePrerenderRule>;

const PRERENDER_PARAMS = /:(slug|id)\b/g;
const PRERENDER_PATH = /^\/[A-Za-z0-9\-._~/:%]*$/;

/** 描き直しのパスの型か（/ で始まり、パラメーターは :slug と :id だけ） */
export const isPrerenderPath = (path: string): boolean =>
  path.length <= SITE_PRERENDER_LIMITS.pathLength && PRERENDER_PATH.test(path) && path.replace(PRERENDER_PARAMS, '').split('/').every((segment) => !segment.includes(':'));

/** チャネルの設定の値から描き直しの宣言の行（形の違う行は捨てる） */
export function sitePrerenderRulesOf(value: unknown): readonly SitePrerenderRule[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row: unknown) => {
    if (typeof row !== 'object' || row === null) return [];
    const { collection = '', path } = row as Record<string, unknown>;
    return typeof collection === 'string' && typeof path === 'string' && isPrerenderPath(path.trim()) ? [{ collection: collection.trim(), path: path.trim() }] : [];
  }).slice(0, SITE_PRERENDER_LIMITS.rows);
}

/** 本人確認の往復の券の期限（ミリ秒） */
const IDENTIFY_TICKET_TTL_MS = 10 * 60_000;

/** 本人確認の往復で戻すクエリの名前 */
export const IDENTIFY_RETURN_PARAM = 'identity';

/** カレンダーのカードの項目の数の上限 */
export const CALENDAR_CARD_MAX = 3;

/** カレンダーの項目の元の名前 */
export const calendarFieldSource = (f: CalendarField): string => `field:${f.collection}.${f.field}`;

/** 入れたアプリのうちオンのアプリの、レコードを持つページ（コレクションを結び付けたページ、apps の順） */
export const recordPagesOf = (apps: readonly Readonly<{ name: string; enabled: boolean; pages: readonly Readonly<{ key: string; collection?: string }>[] }>[]): WorkspaceRecordPage[] =>
  apps.flatMap((a) => (a.enabled ? a.pages.flatMap((p) => (p.collection === undefined || p.collection === '@end_users' ? [] : [{ app: a.name, page: p.key, collection: p.collection }])) : []));

export { workspacePagePath, workspaceRecordPath } from '../../workspace.ts';

/**
 * アプリのコレクションをレコードの口のページ（作成の新しい順、続きは口のカーソル）で読むアプリの経路の一覧の宣言
 * - collection はマニフェストのコレクションの名前。索引の表は c_{<名前>}（インストールで決まるコレクションの表）
 * - filters はレコードの口の where に渡す絞り込み（索引の後の条件で、走査の上限で打ち切る）
 */
export const appRecordList = (collection: string, filters: ListSpec['filters'] = {}): ListSpec => ({
  keys: 'fixed',
  indexes: [{ name: `i_c_{${collection}}_created_at`, table: `c_{${collection}}`, order: 'created_at', key: '_created_at', where: 'deleted_at IS NULL' }],
  defaultOrder: '-_created_at',
  filters,
});

/** 行の数に上限のある一覧の宣言（order は並べ替えのキー、先頭の - は降順の既定。size は上限の定数のキーで、1ページで上限までの全件を返す） */
export const boundedList = (defaultOrder: string, size: CollectionSize): ListSpec => {
  const limit = COLLECTION_SIZE_LIMITS[size];
  return { keys: 'fixed', indexes: [], bounded: { keys: [defaultOrder.replace(/^-/, '')], size }, defaultOrder, filters: {}, limit: { default: limit, max: limit } };
};

/** 行の数に上限のある一覧の上限のキー */
type CollectionSize = NonNullable<ListSpec['bounded']>['size'];

/** アプリの設定値の問題のコード */
type SettingProblemCode = 'text' | 'integer_min' | 'integer_max' | 'boolean' | 'text_list' | 'choice' | 'duplicate' | 'required' | 'shape' | 'row_text';

/** アプリの設定値の問題（key は設定値のキー、params は文に差し込む値。コアは name で見分ける） */
export class SettingProblem extends Error {
  readonly key: string;
  readonly problem: SettingProblemCode;
  readonly params: Readonly<Record<string, ParamValue>>;
  constructor(key: string, problem: SettingProblemCode, params: Readonly<Record<string, ParamValue>> = {}) {
    super(`app setting ${key}: ${problem}${Object.keys(params).length ? ` ${JSON.stringify(params)}` : ''}`);
    this.name = 'SettingProblem';
    this.key = key;
    this.problem = problem;
    this.params = params;
  }
}

/* 設定値の読み取り（manifest.settings の検査が使う。input は保存された設定値、形の合わない値は SettingProblem） */

type SettingInput = Readonly<Record<string, unknown>>;

/** 真偽の設定値（なければ fallback） */
export function settingBoolean(input: SettingInput, key: string, fallback: boolean): boolean {
  const value = input[key] ?? fallback;
  if (typeof value !== 'boolean') throw new SettingProblem(key, 'boolean');
  return value;
}

/** 文字の設定値（前後の空白を除く。なければ fallback、max は空白を除く前の字数の上限） */
export function settingText(input: SettingInput, key: string, options: Readonly<{ max?: number; fallback?: string }> = {}): string {
  const value = input[key] ?? options.fallback ?? '';
  if (typeof value !== 'string' || (options.max !== undefined && value.length > options.max)) throw new SettingProblem(key, 'text');
  return value.trim();
}

/** 文字の一覧の設定値（空の文字は問題。なければ空の配列） */
export function settingTexts(input: SettingInput, key: string): string[] {
  const value = input[key] ?? [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || !v)) throw new SettingProblem(key, 'text_list');
  return value as string[];
}

/** 重複のない文字の一覧の設定値（重複は duplicate） */
export function settingDistinctTexts(input: SettingInput, key: string): string[] {
  const values = settingTexts(input, key);
  const repeated = values.find((v, i) => values.indexOf(v) !== i);
  if (repeated !== undefined) throw new SettingProblem(key, 'duplicate', { value: repeated });
  return values;
}

/**
 * 繰り返しフィールド（repeater）の値の検証（不正な値は例外）
 * - 行番号 row は1から、sub はフィールドの表示名
 * - fields のフィールドは空の文字のない文字の配列、ほかは文字
 * - 定義にないフィールドと、任意のフィールドの空の値は除外する
 */
export function settingRowsOf<const F extends readonly AppSettingRowField[]>(key: string, value: unknown, fields: F): SettingRow<F>[] {
  if (!Array.isArray(value)) throw new SettingProblem(key, 'shape');
  return value.map((input: unknown, i) => {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new SettingProblem(key, 'shape');
    const row = input as Readonly<Record<string, unknown>>;
    const entries = fields.flatMap((f): [string, string | readonly string[]][] => {
      const v = row[f.key];
      const problem = () => new SettingProblem(key, 'row_text', { row: i + 1, sub: f.label });
      if (f.type === 'fields') {
        if (v !== undefined && (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !x))) throw problem();
        const ids = (v ?? []) as readonly string[];
        if (!ids.length && f.required) throw problem();
        return ids.length ? [[f.key, ids]] : [];
      }
      if (v !== undefined && typeof v !== 'string') throw problem();
      const text = v?.trim() ?? '';
      if (!text && f.required) throw problem();
      return text ? [[f.key, text]] : [];
    });
    return Object.fromEntries(entries) as SettingRow<F>;
  });
}

/** 行の数に上限のある一覧の上限（キーは一覧の宣言の bounded の size） */
const COLLECTION_SIZE_LIMITS = {
  views: 50,
  channels: 50,
  connections: 50,
  roles: 50,
  invitations: 100,
  supportAccess: 20,
  endUserGrantDefinitions: 50,
  endUserGrants: 20,
  operators: 50,
  labels: 500,
  segments: 200,
  labelTargets: 500,
  installations: 100,
  apps: 100,
  organizationApps: 100,
  organizationInstalledApps: 100,
  codeApps: 50,
  skills: 100,
  embeds: 100,
  installationSecrets: 20,
  projectSecrets: 100,
  jobs: 200,
  permissionTargets: 100,
  notices: 100,
  actionItems: 200,
  webhooks: 50,
  functions: 50,
  screens: 50,
  readTokens: 50,
  shareLinksPerRecord: 50,
  apiKeys: 50,
  mailDomains: 10,
  mcpConnections: 100,
  sandboxes: 20,
  backups: 50,
  organizationMembers: 100,
  accountOrganizations: 100,
  accountSessions: 100,
  accountProjects: 500,
  artStyles: 50,
  consentChannels: 60,
  rankingRecords: 100,
  projectHosts: 20,
  siteDomains: 20,
  organizationContracts: 20,
  organizationBillingAccounts: 20,
  organizationInvoices: 500,
  organizationPaymentFees: 20,
  organizationTermsAcceptances: 200,
  appVersions: 1000,
  graphqlDocuments: 2_000,
  plans: 50,
  templates: 20,
  aiConversations: 200,
  connectionKinds: 100,
  appSecrets: 500,
  costRateVersions: 100,
  creditRateVersions: 100,
  creditGrants: 500,
  walletEntries: 200,
  operatorParameters: 50,
  parameterVersions: 200,
  routines: 50,
  routineRuns: 100,
  serviceAccounts: 50,
} as const satisfies Readonly<Record<CollectionSize, number>>;

/** エラーのコードの HTTP の状態 */
export const ERROR_STATUS = {
  invalid_input: 400,
  graphql_cost_exceeded: 400,
  aggregation_too_large: 400,
  graphql_document_required: 400,
  graphql_document_not_found: 404,
  graphql_document_invalid: 422,
  idempotency_key_required: 400,
  idempotency_key_mismatch: 422,
  idempotency_key_in_use: 409,
  transition_unmet: 400,
  publish_unmet: 400,
  save_unmet: 400,
  version_required: 400,
  file_required: 400,
  file_too_large: 400,
  unsupported_image: 400,
  unsupported_file: 400,
  invalid_dimensions: 400,
  https_required: 400,
  invalid_style: 400,
  uuid_not_accepted: 400,
  login_required: 401,
  invalid_mcp_token: 401,
  invalid_cli_token: 401,
  mcp_signature_invalid: 401,
  inbound_signature_invalid: 401,
  invalid_account_token: 401,
  read_token_required: 401,
  api_key_required: 401,
  invalid_api_key: 401,
  invalid_id_token: 401,
  invalid_app_token: 401,
  invalid_end_user_token: 401,
  account_not_found: 403,
  invalid_read_token: 401,
  api_key_forbidden: 403,
  mcp_not_allowed: 403,
  cli_not_allowed: 403,
  admin_only: 403,
  operator_read_only: 403,
  operator_closed: 403,
  not_trial: 403,
  not_live: 403,
  forbidden: 403,
  bot_challenge_failed: 403,
  create_requires_publish: 403,
  no_linked_record: 403,
  own_only: 403,
  personal_data_off: 403,
  not_visible: 403,
  edit_requires_publish: 403,
  cannot_remove_self: 403,
  cannot_change_owner: 403,
  app_requirement: 409,
  not_found: 404,
  end_user_not_linked: 404,
  end_user_pending: 409,
  method_not_allowed: 405,
  in_use: 409,
  duplicate_name: 409,
  duplicate_email: 409,
  duplicate_id: 409,
  duplicate_slug: 409,
  version_conflict: 409,
  incomplete: 500,
  record_locked: 409,
  invalid_state: 409,
  still_published: 409,
  last_admin: 409,
  exceeds_own: 403,
  reauth_required: 401,
  approval_required: 403,
  plan_feature_required: 403,
  usage_limit_reached: 409,
  stale: 409,
  approval_closed: 409,
  already_linked: 409,
  merge_conflict: 409,
  invalid_invite: 409,
  cursor_expired: 410,
  client_outdated: 410,
  body_too_large: 413,
  rate_limited: 429,
  upstream_failed: 502,
  not_configured: 503,
  unavailable: 503,
  writes_paused: 503,
  environment_frozen: 503,
  job_failed: 500,
  internal_error: 500,
} as const satisfies Readonly<Record<AppPortErrorCode, number>>;

/** 設定値の問題の既定の形（field は項目名） */
const settingProblemText = (p: SettingProblem, field: string): string => problemText({ code: `setting_${p.problem}`, params: { ...p.params, field } });

/** アプリの問題（message は英語の文） */
export type AppProblem<C extends string = string> = Readonly<{ code: C; params?: Readonly<Record<string, ParamValue>>; message: string }>;

/** 問題の表から、問題を作る関数（差し込みの不足は型の誤り。表は ja と同じキーの en、コードは `<アプリの id>_` で始める） */
export function appProblems<M extends Readonly<Record<string, string>>>(tables: Readonly<{ ja: M; en: Readonly<Record<keyof M, string>> }>) {
  type Code = keyof M & string;
  const of = (code: Code, params: Readonly<Record<string, ParamValue>>): AppProblem<Code> => ({ code, ...(Object.keys(params).length > 0 && { params }), message: formatMessage(tables.en[code], params, 'en') });
  return {
    problem: <K extends Code>(code: K, ...params: ParamsArg<M[K]>): AppProblem<Code> => of(code, (params[0] ?? {}) as Readonly<Record<string, ParamValue>>),
    /** zod の message のように文字列しか運べない所の既定の形（fromText で問題に戻す） */
    text: <K extends Code>(code: K, ...params: ParamsArg<M[K]>): string => problemText({ code, params: (params[0] ?? {}) as Readonly<Record<string, ParamValue>> }),
    /** 既定の形の文の問題（表の外の文は message だけ） */
    fromText: (text: string): Readonly<{ code?: Code; params?: Readonly<Record<string, ParamValue>>; message: string }> => {
      const p = problemOf(text);
      return p && Object.hasOwn(tables.en, p.code) ? of(p.code, p.params) : { message: text };
    },
  };
}
