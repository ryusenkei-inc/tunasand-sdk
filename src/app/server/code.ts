import { DEFAULT_TIME_ZONE, DEFAULT_WEEK_START, isCalendarDate, parseInstant } from '../../datetime.ts';
import type { z } from 'zod';
import type { CollectionSchema } from '../../schema.ts';
import type { PublishCheckRequest, SaveCheckRequest } from '../integrations/types.ts';
import type { AppChannel, AppChannelFollow, AppMailDomain, AppMailSendResult, AppSiteOrigin, ChannelMode, OutgoingMail, PaymentAccount, PaymentNavigation, SaleOffer, SubscriptionChangeTiming } from '../ports.ts';
import type { AppCalendarPort, AppChannelsPort, AppConnections, AppContext, AppDeliveryContext, AppDeliveryRoute, AppEndUsersPort, AppEvent, AppFilesPort, AppIndicatorHandler, AppJob, AppMailDomainsPort, AppMailPort, AppMessagesPort, AppNotifyPort, AppPaymentsPort, AppPortResult, AppRecordListValues, AppRecordsPort, AppResolveNoticesPort, AppRoute, AppScope, AppSearchPort, AppStep, AppServer, AppServerContext, AppServerParts, AppSetupContext, AppStatePort, AppViewsPort, CollectionRule, AppIdentifyPort, AppSchedulePort, AppEventsPort, AppHeldEvent, AppInputSchema, AppRouteRequest } from './declarations.ts';
import type { AggregateValues, AppCaller, DailyViews, AppListedRecord, IndicatorRange, AppCheckAnswer, AppRow, AppCodeDeliveryRoute, AppCodeRoute, AppCollectionTarget, AppDeliveryEndUser, AppEventPreview, AppEventName, AppManifest, AppNotifyResult, AppOrganization, AppPortFailure, AppRecord, AppRecordPage, AppRecordQuery, AppRecordSaved, AppRegion, AppSchedule, AppWriteCondition, AppWriteOptions, CheckHook, EndUserEntitlementView, EntitlementSavedData, PaymentConfirmState, Problem, PublicBusinessProfile, ResolvedSlugs, VisibleRecords, AppEmailConfirmation, AppEndUserIdentity, AppEndUserIssuer, EndUserErasure } from './types.ts';
import { codeKeysOf, wireKeysOf } from '../../internal/wireKeys.ts';
import { type CodeCall, type CodeCheck, type CodeEvent, type CodeHandler, type CodeOperations, defineCode } from '../code.ts';
import { appCallResponse } from './appCalls.ts';
import { inboundCallResponse } from './inboundCalls.ts';
import { portArgsOf, portInputOf, portResultResponse } from './portOperations.ts';
import { CALENDAR_PORT, DELEGABLE, MAIL_TRANSPORT_PORT, MESSAGE_PORT, PAYMENT_PORT, PERSON, SEARCH_PORT } from './values.ts';
import { API_BASE } from '../../internal/apiBase.ts';
import { IDEMPOTENCY_KEY_HEADER, keyedHeaders } from '../../internal/idempotency.ts';

/* 同梱のアプリの形のサーバー（AppServer）を、ホスティングするアプリのコードの入口にする変換の層
   - 口は操作 api（公開の API。主体は種類で決まり、request は呼んだ主体 ∩ インストール、ほかはインストール）の呼び出しに組む。scope は1回の呼び出しの操作を指す
   - 組んだ口: records（list、get、getMany、query、find、create、createLinked、update、delete、intake、collectionId、bound、rollup、rebuild）、collections、region（GET /app/project）、organization（GET /app/organization。contactEmail は null）、readableSchema（GET /app/schema）、endUsers（/app/end-users と /app/segments。主体はインストール）、notify、resolveNotices、settingsOf、egress（操作 fetch）
     identify（/app/identify-tickets）、schedule（wakeAt は /app/schedule:set）
     files（read は GET /app/collections/{name}/records/{id}/files/{field}、sign は /app/files:sign）、resolveSlugs（/app/slugs:resolve）、events（holds と times は /app/events:check）
     views（record は /app/views:record。閲覧者はコアが公開の API の経路の要求から決める）、connection（GET /app/connections で接続していれば読み込み元。analytics-engine の daily は /app/views/daily）
     state（get、getMany、set、delete は /app/state。hold と release は公開の API のレコードの :hold と :release で、経路を呼んだ人のない呼び出しは拒否）
     payments のエンドユーザーの代理の操作（/app/payments。本人は deliveryRoutes の文脈の scope の本人で、本人のない scope は forbidden）
     mail の send（/app/mail:send。添付の中身は base64）と domains（/app/mail/domains）
     channels（/app/channels ほか。egress と connectionEgress は操作 channels.egress と channels.connection_egress）、channelFollows（GET /app/channel-follows）、siteOrigins（GET /app/sites）
     提供者だけの sandboxEgress（操作 publisher.sandbox_egress）、channelMode（/app/channel-mode）、publisherPublicValue（/app/publisher-secrets）
     messages、calendar、search と payments の反映の3つ（ポートの口 /app/messages、/app/calendar、/app/search、/app/payments。本体と答えはポートの値のまま）
     get は宣言のコレクションの名前ならアプリのデータの API、コレクションの ID なら配信の API の最新の版で読む
   - 組み立ての時点の値（site、settings、schema）: 読むアプリは呼び出しごとに組み立てる。site は GET /app/project、settings は GET /app/installation の設定値を settings.parse した値、schema は GET /app/schema
     組み立てで読まないアプリは1回だけ組み立てる。組み立ての後に初めて読んだ呼び出しは code_setup_unread で失敗し、次の呼び出しから呼び出しごとに組み立てる
     ルートの形に合わない指定（query の q と range、where の null）は口の未対応と同じ例外にする
   - 組んだ部品: check（種類 check）、rules（種類 check の publish_check。段とコレクションが合う規則の問題を check の答えの前に足す。マニフェストの checks に規則のコレクションの publish_check を足す）、
     publishChecks（種類 check の publish_check。マニフェストの publish_checks に ID を足す。段が合い、読めるコレクションが publish_checks に宣言した検査の問題を rules の問題に続ける）、routes（種類 request。マニフェストの routes）、deliveryRoutes（種類 request の delivery。マニフェストの delivery_routes）、jobs（種類 schedule。マニフェストの schedules、名前は jobScheduleNameOf）
     on の record.saved（種類 event。HostedRecordSaved を AppEvent にし、declared の1件ごとに呼ぶ。空なら declared を null で1回）と entitlement.saved（HostedEntitlementSaved を AppEvent に）
     on のほかの種類（種類 event。HOSTED_EVENT_SHAPES。HostedAppEvent を AppEvent にして1回呼ぶ）
     deliveryRoutes の文脈の scope と appScope はどちらもインストール。visible は GET /app/visible-records（見え方はコアが経路の要求から決める）、reach はマニフェストの delivery_routes の reach
     endUserScreen（種類 request の screen。組み立てを通さずに呼ぶ）
     inboundDispatch と externalKeyCheck（種類 request の publisher。組み立てを通さずに呼ぶ。形は appCalls.ts）
     sitePages（種類 request の page。宣言の path とメソッドの処理を呼び、メソッドがなければ405。appScope はインストールで、defer は渡さない）
     recordListValues（種類 request。キーごとに人のログインの GET のルート /list-values/<キー> をマニフェストの routes と list_values に足す。行は呼んだ人の資格で読み直す）
     aggregates（種類 schedule。集計のコレクションごとに間隔 frequent の schedules aggregate-<名前> を足し、直近 recent を作り直す。全体 full の作り直しは呼び出しの種類にないので組まない）
     onSchedule（種類 schedule の名前 @wake。コアが schedule.wakeAt の予定の時刻に呼ぶ）
     preview（種類 request の preview。マニフェストの event_preview を足す。コアは読み取りだけで呼び、答えは AppEventEffect の配列）
     indicators（種類 request。マニフェストの route の指標ごとに、代理にも開く GET のルートをマニフェストの routes に足す。期間の受け方は同梱の指標の経路と同じ）
     draftCollections（コアがマニフェストの drafts の設定の値から導くので、コードは呼ばない。drafts の設定のないマニフェストは例外）
     provides のポートの操作（種類 request の provide。入力と結果の形は portOperations.ts、scope はインストール）
     mailTransport（provide の MAIL_TRANSPORT_PORT の send。egress は操作 fetch で、コアはこの呼び出しにだけ送信の部品の印の宛先を渡す）
     inbound と inboundMail（種類 request の inbound。形は inboundCalls.ts、scope はインストール）
   - 組んでいない口と部品は、使う時点で code_port_unsupported と code_part_unsupported の例外にする
   束に入るモジュールなので、検証の定義（zod）を引くモジュールを読まない */

/**
 * 結果の値（拒否は app_port_refused の Error で投げ、拒否のコードは code に持たせる）
 * - 拒否を想定しない処理（定期の処理が自分のコレクションを読むなど）だけで使う。利用者の操作の拒否は appPortResponse で返す
 */
export function portValue<T>(result: AppPortResult<T>): T {
  if (result.ok) return result.value;
  throw Object.assign(new Error('app_port_refused'), { code: result.error });
}
/** 組んでいない口の例外（port は口の名前） */
const unsupported = (port: string): never => {
  throw Object.assign(new Error('code_port_unsupported'), { port });
};

/** given にない名前を読むと例外にする口（Promise と見なされないよう then は undefined） */
const partialPort = <T extends object>(port: string, given: Partial<T>): T =>
  new Proxy(given, { get: (target, key) => (typeof key === 'symbol' || key === 'then' ? undefined : key in target ? target[key as keyof typeof target] : unsupported(`${port}.${key}`)) }) as T;

const COLLECTION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** 1回の呼び出しの一覧の1ページの件数の上限（公開の API の一覧と同じ） */
const PAGE_MAX = 100;

/** 1回の呼び出し（endUser は公開の API の経路を呼んだエンドユーザーの代理の本人の ID、idempotencyKey はコアの依頼の冪等の鍵） */
type Call = Readonly<{ operations: CodeOperations; collections: Map<string, Promise<AppCollectionTarget | null>>; endUser: string | null; idempotencyKey: string | null }>;

const calls = new WeakMap<AppScope, Call>();

const callOf = (scope: AppScope): Call => {
  const call = calls.get(scope);
  if (!call) throw new Error('code_scope_unknown');
  return call;
};

/** 呼び出しの scope（操作と本人とコアの依頼の冪等の鍵を結ぶ） */
function scopeOf(operations: CodeOperations, endUser: string | null = null, idempotencyKey: string | null = null): AppScope {
  const scope = {} as AppScope;
  calls.set(scope, { operations, collections: new Map(), endUser, idempotencyKey });
  return scope;
}

/** コアからのポートの操作の依頼の冪等の鍵（プロバイダーが外部のサービスへ渡す。ほかの呼び出しは null） */
export const idempotencyKeyOf = (scope: AppScope): string | null => callOf(scope).idempotencyKey;

/** 公開の API の1つのルートを呼ぶ（path は /v0 からの相対、body は JSON にする値、key は冪等の鍵で、なしは GET でない呼び出しごとに新しい鍵） */
const api = (call: Call, method: string, path: string, body?: unknown, key?: string): Promise<Response> => {
  const headers: [string, string][] = [];
  keyedHeaders(method, body === undefined ? {} : { 'content-type': 'application/json' }, key).forEach((value, name) => headers.push([name, value]));
  return call.operations.open('api', { method, path, headers, body: body === undefined ? null : JSON.stringify(body) });
};

const apiFailed = (res: Response): never => {
  throw Object.assign(new Error('code_api_failed'), { status: res.status });
};

/** 公開の API の拒否（4xx のエラーの本文は口の結果、ほかは例外） */
async function failureOf(res: Response): Promise<AppPortFailure> {
  if (res.status >= 500 || res.status === 429) return apiFailed(res);
  const body = (await res.json().catch(() => null)) as Partial<Pick<AppPortFailure, 'params' | 'issues'>> & { code?: unknown } | null;
  if (typeof body?.code !== 'string') return res.status === 403 ? { ok: false, error: 'forbidden' } : apiFailed(res);
  return { ok: false, error: body.code as AppPortFailure['error'], ...(body.params && { params: body.params }), ...(body.issues && { issues: body.issues }) };
}

/** 成功の本文を読み、拒否を口の結果にする */
const resultOf = async <T>(res: Response, read: (res: Response) => Promise<T>): Promise<AppPortResult<T>> => (res.ok ? { ok: true, value: await read(res) } : failureOf(res));

const jsonOf = <T>(res: Response): Promise<T> => res.json() as Promise<T>;

/** 本文の1つの項目の値 */
const fieldOf =
  <T>(key: string) =>
  async (res: Response): Promise<T> =>
    (await jsonOf<Readonly<Record<string, T>>>(res))[key]!;

/** 口の結果の値を変える */
const mapped = <T, U>(result: AppPortResult<T>, change: (value: T) => U): AppPortResult<U> => (result.ok ? { ok: true, value: change(result.value) } : result);

/** マニフェストのコレクションの名前のこの環境の ID とフィールドの key（宣言の外か結び付いていなければ null。呼び出しの中で1回だけ引く） */
function collectionTargetOf(scope: AppScope, name: string): Promise<AppCollectionTarget | null> {
  const call = callOf(scope);
  const known = call.collections.get(name);
  if (known) return known;
  const found = api(call, 'GET', `/app/collections/${encodeURIComponent(name)}`).then(async (res) => {
    if (res.status === 404) return null;
    if (!res.ok) apiFailed(res);
    const { id, fields } = await jsonOf<{ id: string; fields: AppCollectionTarget['fields'] }>(res);
    return { collection: id, fields };
  });
  call.collections.set(name, found);
  return found;
}

/** マニフェストのコレクションの名前（または ID）のこの環境の ID */
async function collectionIdOf(scope: AppScope, collection: string): Promise<string> {
  if (COLLECTION_ID.test(collection)) return collection;
  const target = await collectionTargetOf(scope, collection);
  if (target === null) throw new Error('app_collection_undeclared');
  return target.collection;
}

/** アプリのデータの API のコレクションの経路（/v0/app/collections/<名前>/records） */
const recordsPath = (collection: string, rest = '') => `/app/collections/${encodeURIComponent(collection)}/records${rest}`;

/** 受け付けで読むレコードの値（records.intake の値） */
type RecordIntake = NonNullable<Extract<Awaited<ReturnType<AppRecordsPort['intake']>>, Readonly<{ ok: true }>>['value']>;

/** 宣言のないコレクションの404は呼ぶ側の誤り（宣言の外の名前） */
const declaredOr = (res: Response): Response => {
  if (res.status === 404) throw new Error('app_collection_undeclared');
  return res;
};

/** 一覧のクエリ（where は filter[key] と filter[key][in]、範囲の条件は filter[key][gte|lte|lt]、真偽は 'true' と 'false'。ルートに書けない値は口の未対応） */
function listQueryOf(query: AppRecordQuery & Readonly<{ limit?: number; cursor?: string }>): string {
  if (query.q !== undefined) unsupported('records.query.q');
  if (query.range !== undefined) unsupported('records.query.range');
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query.where ?? {})) {
    if (Array.isArray(value)) for (const v of value) params.append(`filter[${key}][in]`, v);
    else if (typeof value === 'object' && value !== null) for (const [op, v] of Object.entries(value)) v === undefined || params.append(`filter[${key}][${op}]`, String(v));
    else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') params.append(`filter[${key}]`, String(value));
    else unsupported('records.query.where');
  }
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.cursor !== undefined) params.set('cursor', query.cursor);
  const text = params.toString();
  return text ? `?${text}` : '';
}

type ListBody = Readonly<{ data: readonly AppRecord[]; next_cursor: string | null }>;

/** 一覧の1ページ（where の値の一覧が空なら0件） */
async function pageOf(scope: AppScope, collection: string, query: AppRecordQuery & Readonly<{ limit?: number; cursor?: string }>): Promise<AppPortResult<AppRecordPage>> {
  if (Object.values(query.where ?? {}).some((v) => Array.isArray(v) && v.length === 0)) return { ok: true, value: { records: [], next: null } };
  const res = declaredOr(await api(callOf(scope), 'GET', recordsPath(collection, listQueryOf(query))));
  return resultOf(res, async (r) => {
    const { data, next_cursor } = await jsonOf<ListBody>(r);
    return { records: data, next: next_cursor };
  });
}

/** 続きのカーソルが尽きるか want 件になるまで読む */
async function collected(scope: AppScope, collection: string, where: NonNullable<AppRecordQuery['where']>, want: number): Promise<AppPortResult<readonly AppRecord[]>> {
  const records: AppRecord[] = [];
  let cursor: string | undefined;
  do {
    const page = await pageOf(scope, collection, { where, limit: Math.min(Math.max(want - records.length, 1), PAGE_MAX), ...(cursor !== undefined && { cursor }) });
    if (!page.ok) return page;
    records.push(...page.value.records);
    cursor = page.value.next ?? undefined;
  } while (cursor !== undefined && records.length < want);
  return { ok: true, value: records };
}

/** 書き込みの本文 */
const writeOf = (values: Readonly<Record<string, unknown>>, when: AppWriteCondition | undefined, options: AppWriteOptions | undefined) => ({ values, ...(when !== undefined && { when }), ...(options?.createdAt !== undefined && { created_at: options.createdAt }) });

const done = async (res: Response): Promise<AppPortResult<void>> => (res.ok ? { ok: true, value: undefined } : failureOf(res));

const records = partialPort<AppRecordsPort>('records', {
  collectionId: collectionIdOf,
  bound: async (scope, collection) => (await collectionTargetOf(scope, collection)) !== null,
  get: async (scope, collection, id) => {
    const declared = !COLLECTION_ID.test(collection);
    const res = await api(callOf(scope), 'GET', declared ? recordsPath(collection, `/${encodeURIComponent(id)}`) : `/collections/${collection}/records/${encodeURIComponent(id)}?perspective=latest`);
    if (res.status === 404) {
      if (declared) await collectionIdOf(scope, collection);
      return { ok: true, value: null };
    }
    return resultOf(res, jsonOf<AppRecord>);
  },
  list: (scope, collection, page = {}) => pageOf(scope, collection, page),
  query: (scope, collection, query) => pageOf(scope, collection, query),
  getMany: async (scope, collection, ids) => {
    const unique = [...new Set(ids)];
    if (!unique.length) return { ok: true, value: [] };
    const found = await collected(scope, collection, { _id: unique }, unique.length);
    if (!found.ok) return found;
    const byId = new Map(found.value.map((r) => [r._id, r]));
    return { ok: true, value: unique.flatMap((id) => byId.get(id) ?? []) };
  },
  find: async (scope, collection, values) => {
    const found = await collected(scope, collection, values, 1);
    return found.ok ? { ok: true, value: found.value[0] ?? null } : found;
  },
  create: async (scope, collection, values, when, options) => {
    const res = declaredOr(await api(callOf(scope), 'POST', recordsPath(collection), writeOf(values, when, options)));
    if (res.status === 204) return apiFailed(res);
    return resultOf(res, async (r) => ({ id: (await jsonOf<AppRecord>(r))._id }));
  },
  createLinked: async (scope, collection, values, linked) => resultOf(declaredOr(await api(callOf(scope), 'POST', recordsPath(collection, ':create-linked'), { values, linked })), jsonOf<Readonly<{ id: string; linked: readonly string[] }>>),
  intake: async (scope, collection, id) => {
    const res = declaredOr(await api(callOf(scope), 'GET', `/app/records/${encodeURIComponent(collection)}/${encodeURIComponent(id)}/intake`));
    return resultOf(res, async (r) => (r.status === 204 ? null : jsonOf<RecordIntake>(r)));
  },
  update: async (scope, collection, id, values, when, options) =>
    done(await api(callOf(scope), 'PATCH', recordsPath(collection, `/${encodeURIComponent(id)}`), writeOf(values, when, options))),
  delete: async (scope, collection, id) => done(await api(callOf(scope), 'DELETE', recordsPath(collection, `/${encodeURIComponent(id)}`))),
  rollup: async (scope, collection, rollup) => {
    if (rollup.q !== undefined) unsupported('records.rollup.q');
    const res = declaredOr(await api(callOf(scope), 'POST', recordsPath(collection, ':rollup'), rollup));
    return resultOf(res, async (r) => (await jsonOf<{ rows: readonly AggregateValues[] }>(r)).rows);
  },
  rebuild: async (scope, collection, range, rows) => {
    const res = declaredOr(await api(callOf(scope), 'POST', recordsPath(collection, ':rebuild'), { range, rows }));
    return resultOf(res, async (r) => (await jsonOf<{ count: number }>(r)).count);
  },
});

/** エンドユーザーのアプリの経路（/v0/app/end-users/<ID>。主体はインストール自身） */
const endUserPath = (endUserId: string, rest: string) => `/app/end-users/${encodeURIComponent(endUserId)}${rest}`;

/** 権利の期間の本文 */
const periodOf = ({ startsOn, endsOn }: Readonly<{ startsOn?: string; endsOn?: string | null }>) => ({ ...(startsOn !== undefined && { starts_on: startsOn }), ...(endsOn !== undefined && { ends_on: endsOn }) });

const entitlementPath = (endUserId: string, entitlementId: string, verb = '') => endUserPath(endUserId, `/entitlements/${encodeURIComponent(entitlementId)}${verb}`);

/** 発行者の組と主体の本文（ほかの項目は送らない） */
const issuerOf = ({ issuer, audience }: AppEndUserIssuer) => ({ issuer, audience });
const identityOf = ({ subject, ...issuer }: AppEndUserIdentity) => ({ ...issuerOf(issuer), subject });

type EndUserLink = Readonly<{ subject: string | null; linked_at: string | null }>;

/** 人の発行者の組の確認済みの連携（GET /app/end-users/<ID>/link） */
const endUserLinkOf = async (scope: AppScope, endUserId: string, issuer: AppEndUserIssuer): Promise<AppPortResult<EndUserLink>> =>
  resultOf(await api(callOf(scope), 'GET', endUserPath(endUserId, `/link?${new URLSearchParams(issuerOf(issuer))}`)), jsonOf<EndUserLink>);

const segmentPath = (segmentId: string, rest: string) => `/app/segments/${encodeURIComponent(segmentId)}${rest}`;

const labelPath = (endUserId: string, labelId: string, verb: string) => endUserPath(endUserId, `/labels/${encodeURIComponent(labelId)}${verb}`);

/** エンドユーザーの口（セグメントの条件は項目の名前を変えずに送る。絞り込みのキーは項目の ID かキー） */
const endUsers: AppEndUsersPort = {
  setStatus: async (scope, endUserId, status) => done(await api(callOf(scope), 'POST', endUserPath(endUserId, ':set-status'), { status })),
  erase: async (scope, endUserId) => resultOf(await api(callOf(scope), 'POST', endUserPath(endUserId, ':erase')), jsonOf<EndUserErasure>),
  ensure: async (scope, identity, entry) => resultOf(await api(callOf(scope), 'POST', '/app/end-users:ensure', { ...identityOf(identity), ...(entry && { entry: wireKeysOf(entry) }) }), async (r) => codeKeysOf(await r.json()) as Readonly<{ endUserId: string; created: boolean }>),
  setLinkProfile: async (scope, identity, profile) => done(await api(callOf(scope), 'POST', '/app/end-users:set-link-profile', { ...identityOf(identity), name: profile.name, picture: profile.picture })),
  noteLink: async (scope, endUserId, entry) => done(await api(callOf(scope), 'POST', endUserPath(endUserId, ':record-link'), { entry: wireKeysOf(entry) })),
  findBySubject: async (scope, identity) => resultOf(await api(callOf(scope), 'POST', '/app/end-users:lookup', identityOf(identity)), fieldOf<string | null>('end_user_id')),
  subjectOf: async (scope, endUserId, issuer) => mapped(await endUserLinkOf(scope, endUserId, issuer), (link) => link.subject),
  holdersOf: async (scope, issuer) => resultOf(await api(callOf(scope), 'POST', '/app/end-users:lookup-holders', issuerOf(issuer)), fieldOf<readonly string[]>('data')),
  linkedAt: async (scope, endUserId, issuer) => mapped(await endUserLinkOf(scope, endUserId, issuer), (link) => link.linked_at),
  issueEmailConfirmation: async (scope, source) => resultOf(await api(callOf(scope), 'POST', '/app/end-users:issue-email-confirmation', wireKeysOf(source)), async (r) => codeKeysOf(await fieldOf('confirmation')(r)) as AppEmailConfirmation | null),
  confirmEmail: async (scope, reply) => resultOf(await api(callOf(scope), 'POST', '/app/end-users:confirm-email', { code: reply.code, address: reply.address }), jsonOf<Readonly<{ confirmed: boolean }>>),
  recordConsent: async (scope, endUserId, consent) => done(await api(callOf(scope), 'POST', endUserPath(endUserId, ':record-consent'), wireKeysOf(consent))),
  setChannelBlock: async (scope, endUserId, channelId, blocked) => done(await api(callOf(scope), 'POST', endUserPath(endUserId, ':set-channel-block'), { channel_id: channelId, blocked })),
  attachLabel: async (scope, endUserId, labelId) => resultOf(await api(callOf(scope), 'POST', labelPath(endUserId, labelId, ':attach')), jsonOf<Readonly<{ attached: boolean }>>),
  detachLabel: async (scope, endUserId, labelId) => resultOf(await api(callOf(scope), 'POST', labelPath(endUserId, labelId, ':detach')), jsonOf<Readonly<{ detached: boolean }>>),
  segmentPeople: async (scope, segmentId, { after, limit }) =>
    resultOf(await api(callOf(scope), 'GET', segmentPath(segmentId, `/people?${new URLSearchParams({ ...(after !== null && { after }), limit: String(limit) })}`)), jsonOf<Readonly<{ ids: readonly string[]; next: string | null }>>),
  segmentCount: async (scope, segmentId) => resultOf(await api(callOf(scope), 'GET', segmentPath(segmentId, '/count')), fieldOf<number>('count')),
  segmentMatch: async (scope, segmentId, endUserId) => resultOf(await api(callOf(scope), 'GET', segmentPath(segmentId, `/matches/${encodeURIComponent(endUserId)}`)), fieldOf<boolean>('match')),
  conditionMatch: async (scope, condition, endUserId) => resultOf(await api(callOf(scope), 'POST', endUserPath(endUserId, ':check-condition'), { condition }), fieldOf<boolean>('match')),
  entitlements: async (scope, endUserId) => resultOf(await api(callOf(scope), 'GET', endUserPath(endUserId, '/entitlements')), async (r) => (await jsonOf<{ data: readonly EndUserEntitlementView[] }>(r)).data),
  grantEntitlement: async (scope, endUserId, { targetCollection, targetId, key, ...period }) =>
    resultOf(await api(callOf(scope), 'POST', endUserPath(endUserId, '/entitlements'), { target_id: targetId, ...(targetCollection !== undefined && { target_collection: targetCollection }), ...periodOf(period), ...(key !== undefined && { key }) }), jsonOf<EndUserEntitlementView>),
  changeEntitlement: async (scope, endUserId, entitlementId, { version, ...period }) => resultOf(await api(callOf(scope), 'PATCH', entitlementPath(endUserId, entitlementId), { ...periodOf(period), version }), jsonOf<EndUserEntitlementView>),
  endEntitlement: async (scope, endUserId, entitlementId) => resultOf(await api(callOf(scope), 'POST', entitlementPath(endUserId, entitlementId, ':end')), jsonOf<EndUserEntitlementView>),
};

/** 本人確認の往復の口（切符は本文で送る） */
const ticketCall = async <T>(scope: AppScope, verb: string, body: object, read: (res: Response) => Promise<T>): Promise<AppPortResult<T>> => resultOf(await api(callOf(scope), 'POST', `/app/identify-tickets:${verb}`, body), read);

const identify: AppIdentifyPort = {
  start: (scope, { channel, returnTo }) => ticketCall(scope, 'start', { channel, return_to: returnTo }, fieldOf<string | null>('url')),
  redeem: (scope, ticket) => ticketCall(scope, 'redeem', { ticket }, fieldOf<string | null>('end_user_id')),
  inspect: async (scope, ticket) => mapped(await ticketCall(scope, 'lookup', { ticket }, fieldOf<string | null>('channel')), (channel) => (channel === null ? null : { channel })),
  complete: (scope, ticket, { idToken }) => ticketCall(scope, 'complete', { ticket, id_token: idToken }, fieldOf<string>('return_to')),
  decline: (scope, ticket) => ticketCall(scope, 'reject', { ticket }, fieldOf<string>('return_to')),
};

const schedule: AppSchedulePort = { wakeAt: async (scope, at) => done(await api(callOf(scope), 'POST', '/app/schedule:set', { at })) };

/** 決済の代理の操作の結果（応答の項目の名前をコードの形に） */
const purchaseOf = async <T>(scope: AppScope, method: string, path: string, body?: unknown, key?: string): Promise<AppPortResult<T>> =>
  resultOf(await api(callOf(scope), method, path, body === undefined ? undefined : wireKeysOf(body), key), async (r) => codeKeysOf(await r.json()) as T);

/** 本人の決済の代理の操作（本人のない scope は同梱と同じく forbidden） */
const asEndUser = <T>(scope: AppScope, run: (endUserId: string) => Promise<AppPortResult<T>>): Promise<AppPortResult<T>> => {
  const { endUser } = callOf(scope);
  return endUser === null ? Promise.resolve({ ok: false, error: 'forbidden', params: { target: 'end_user' } }) : run(endUser);
};

const payments = partialPort<AppPaymentsPort>('payments', {
  reflectSubscription: (scope, reflection) => portCall(scope, PAYMENT_PORT, 'POST', '/app/payments/subscriptions:record', reflection),
  reflectPayment: (scope, reflection) => portCall(scope, PAYMENT_PORT, 'POST', '/app/payments/charges:record', reflection),
  platformFee: (scope) => portCall(scope, PAYMENT_PORT, 'GET', '/app/payments/platform-fee'),
  offers: async (scope, { price, target } = {}) => {
    const query = new URLSearchParams({ ...(price !== undefined && { price }), ...(target && { target_collection: target.collection, target_record: target.record }) });
    const listed = await purchaseOf<Readonly<{ data: readonly SaleOffer[] }>>(scope, 'GET', `/app/payments/offers?${query}`);
    return listed.ok ? { ok: true, value: listed.value.data } : listed;
  },
  account: (scope) => asEndUser(scope, (id) => purchaseOf<PaymentAccount>(scope, 'GET', `/app/payments/account?${new URLSearchParams({ end_user_id: id })}`)),
  checkout: (scope, request, options) => asEndUser(scope, (id) => purchaseOf<PaymentNavigation>(scope, 'POST', '/app/payments:checkout', { endUserId: id, ...request }, options?.idempotencyKey)),
  confirm: (scope, checkoutRef) => asEndUser(scope, (id) => purchaseOf<Readonly<{ state: PaymentConfirmState }>>(scope, 'POST', '/app/payments:confirm', { endUserId: id, checkoutRef })),
  portal: (scope, returnUrl) => asEndUser(scope, (id) => purchaseOf<PaymentNavigation>(scope, 'POST', '/app/payments:open-portal', { endUserId: id, returnUrl })),
  changeSubscription: (scope, change, options) => asEndUser(scope, (id) => purchaseOf<Readonly<{ timing: SubscriptionChangeTiming }>>(scope, 'POST', '/app/payments:update-subscription', { endUserId: id, ...change }, options?.idempotencyKey)),
});

/** 添付の中身の base64 */
async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** メールの宣言のない呼び出し（HTTP の口の not_found で target が send）は、同梱と同じく呼ぶ側の誤りの例外にする */
const mailDeclaredOr = async (res: Response): Promise<Response> => {
  if (res.status === 404 && (await targetOf(res)) === 'send') throw new Error('app_mail_undeclared');
  return res;
};

const domainPath = (domain: string) => `/app/mail/domains/${encodeURIComponent(domain)}`;

const domains: AppMailDomainsPort = {
  list: async (scope) => resultOf(await mailDeclaredOr(await api(callOf(scope), 'GET', '/app/mail/domains')), async (r) => (await jsonOf<{ data: readonly AppMailDomain[] }>(r)).data),
  claim: async (scope, domain) => resultOf(await mailDeclaredOr(await api(callOf(scope), 'PUT', domainPath(domain))), jsonOf<AppMailDomain>),
  report: async (scope, domain, status) => resultOf(await mailDeclaredOr(await api(callOf(scope), 'PATCH', domainPath(domain), { status })), jsonOf<AppMailDomain>),
  release: async (scope, domain) => done(await mailDeclaredOr(await api(callOf(scope), 'DELETE', domainPath(domain)))),
};

const mail = partialPort<AppMailPort>('mail', {
  send: async (scope, { attachments, ...request }) => {
    const files = attachments && (await Promise.all(attachments.map(async (a) => ({ name: a.name, contentType: a.contentType, content: await base64Of(a.content) }))));
    const res = await api(callOf(scope), 'POST', '/app/mail:send', wireKeysOf({ ...request, ...(files && { attachments: files }) }));
    return resultOf(res, async (r) => codeKeysOf(await r.json()) as AppMailSendResult);
  },
  domains,
});

/** 拒否の本文の target */
async function targetOf(res: Response): Promise<unknown> {
  const body = (await res.clone().json().catch(() => null)) as { params?: { target?: unknown } } | null;
  return body?.params?.target;
}

/** チャネルの口の拒否の target のうち、要求から来る値の不一致（ほかの target は宣言のない名前） */
const CHANNEL_TARGETS: readonly unknown[] = ['channel', 'connection', 'installation'];

/** 宣言のない種類、秘密値のキー、受信の name（not_found で target がその名前）は、同梱と同じく呼ぶ側の誤りの例外にする */
const channelDeclared = (target: unknown): void => {
  if (!CHANNEL_TARGETS.includes(target)) throw Object.assign(new Error('app_channel_undeclared'), { target });
};

const channelDeclaredOr = async (res: Response): Promise<Response> => {
  if (res.status === 404) channelDeclared(await targetOf(res));
  return res;
};

/** チャネルの口の経路を呼ぶ（key は答えの本文の値の名前） */
const channelCall = async <T>(scope: AppScope, key: string, method: string, path: string, body?: unknown): Promise<AppPortResult<T>> =>
  resultOf(await channelDeclaredOr(await api(callOf(scope), method, path, body)), async (r) => (await jsonOf<Readonly<Record<string, T>>>(r))[key] as T);

const channelPath = (channelId: string, rest = '') => `/app/channels/${encodeURIComponent(channelId)}${rest}`;

/** 外への要求の操作の名前（コアの契約の appEgressCall.ts と同じ） */
const EGRESS_OPERATIONS = { channel: 'channels.egress', connection: 'channels.connection_egress', sandbox: 'publisher.sandbox_egress' } as const;

/** 本文のない応答の状態 */
const NULL_BODY_STATUSES: readonly number[] = [101, 204, 205, 304];

const bytesOfBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

type EgressAnswer = Readonly<{ ok: true; value: Readonly<{ status: number; headers: [string, string][]; body: string }> }> | AppPortFailure;

/** 外への要求の操作を呼ぶ（本文は base64。答えの応答を Response に） */
async function egressCall(scope: AppScope, kind: keyof typeof EGRESS_OPERATIONS, input: string | URL, init: RequestInit | undefined, via: Readonly<Record<string, string>> = {}): Promise<AppPortResult<Response>> {
  const request = new Request(input, init);
  const headers: [string, string][] = [];
  request.headers.forEach((value, name) => headers.push([name, value]));
  const body = request.body ? await base64Of(await request.blob()) : null;
  const answer = (await callOf(scope).operations.call(EGRESS_OPERATIONS[kind], { request: { url: request.url, method: request.method, headers, body }, ...via })) as EgressAnswer;
  if (!answer.ok) {
    if (answer.error === 'not_found') channelDeclared(answer.params?.target);
    return answer;
  }
  const { status, headers: received, body: bytes } = answer.value;
  return { ok: true, value: new Response(NULL_BODY_STATUSES.includes(status) ? null : bytesOfBase64(bytes), { status, headers: received }) };
}

const channels: AppChannelsPort = {
  list: async (scope) => {
    const res = await api(callOf(scope), 'GET', '/app/channels');
    return res.ok ? (await jsonOf<{ data: readonly AppChannel[] }>(res)).data : apiFailed(res);
  },
  get: async (scope, channelId) => {
    const res = await api(callOf(scope), 'GET', channelPath(channelId));
    if (res.status === 404) return null;
    return res.ok ? jsonOf<AppChannel>(res) : apiFailed(res);
  },
  verifyHmac: async (scope, channelId, key, { body, ...check }) => {
    const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body;
    return channelCall(scope, 'verified', 'POST', channelPath(channelId, ':verify'), { key, check: { ...check, body: await base64Of(new Blob([bytes as Uint8Array<ArrayBuffer>])) } });
  },
  configured: (scope, channelId, key) => channelCall(scope, 'configured', 'GET', channelPath(channelId, `/secrets/${encodeURIComponent(key)}`)),
  configuredOf: (scope, key) => channelCall(scope, 'data', 'GET', `/app/secret-states/${encodeURIComponent(key)}`),
  egress: (scope, channelId, input, init) => egressCall(scope, 'channel', input, init, { channelId }),
  connectionEgress: (scope, { connectionId, channelKind }, input, init) => egressCall(scope, 'connection', input, init, { connectionId, channelKind }),
  inboundUrl: (scope, channelId, name) => channelCall(scope, 'url', 'GET', channelPath(channelId, `/inbound/${encodeURIComponent(name)}`)),
  inboundUrlsOf: (scope, name) => channelCall(scope, 'data', 'GET', `/app/inbound-urls/${encodeURIComponent(name)}`),
  lastReceivedOf: (scope) => channelCall(scope, 'data', 'GET', '/app/channel-receipts'),
  fillSettings: (scope, channelId, settings) => channelCall(scope, 'filled', 'POST', channelPath(channelId, '/settings:ensure'), { settings }),
  registerExternalKey: (scope, channelId, mode, externalKey) => channelCall(scope, 'result', 'POST', channelPath(channelId, '/external-keys:register'), { mode, externalKey }),
  reportExternalState: (scope, channelId, mode, state) => channelCall(scope, 'saved', 'POST', channelPath(channelId, '/external-states:record'), { mode, state }),
  acceptInbound: (scope, channelId, name, events) => channelCall(scope, 'accepted', 'POST', channelPath(channelId, `/inbound/${encodeURIComponent(name)}:accept`), { events }),
};

/** 持ち主の秘密値の sandbox の組での外への要求（同梱と同じく、送らなかった要求と拒否は例外） */
async function sandboxEgressOf(scope: AppScope, input: string | URL, init?: RequestInit): Promise<Response> {
  const result = await egressCall(scope, 'sandbox', input, init);
  if (result.ok) return result.value;
  throw Object.assign(new Error('app_port_refused'), { code: result.error });
}

/** 本文の data の一覧を読む GET（拒否は例外） */
const dataOf = async <T>(scope: AppScope, path: string): Promise<readonly T[]> => {
  const res = await api(callOf(scope), 'GET', path);
  return res.ok ? (await jsonOf<{ data: readonly T[] }>(res)).data : apiFailed(res);
};

async function channelModeOf(scope: AppScope): Promise<ChannelMode> {
  const res = await api(callOf(scope), 'GET', '/app/channel-mode');
  return res.ok ? (await jsonOf<{ mode: ChannelMode }>(res)).mode : apiFailed(res);
}

/** 持ち主の秘密値の公開の値（宣言のないキーは同梱と同じく呼ぶ側の誤りの例外） */
async function publisherPublicValueOf(scope: AppScope, key: string): Promise<string | null> {
  const res = await api(callOf(scope), 'GET', `/app/publisher-secrets/${encodeURIComponent(key)}`);
  if (res.status === 404) throw Object.assign(new Error('app_secret_undeclared'), { key });
  return res.ok ? (await jsonOf<{ value: string | null }>(res)).value : apiFailed(res);
}

/** ポートの口の宣言のない側の呼び出し（HTTP の口の not_found で target がポート）は、同梱と同じく呼ぶ側の誤りの例外にする */
async function declaredPortOr(res: Response, port: string): Promise<Response> {
  if (res.status === 404 && (await targetOf(res)) === port) throw Object.assign(new Error('app_port_undeclared'), { port });
  return res;
}

/** ポートの口を呼ぶ（拒否は口の結果） */
const portCall = async <T>(scope: AppScope, port: string, method: string, path: string, body?: unknown, key?: string): Promise<AppPortResult<T>> => {
  const res = await declaredPortOr(await api(callOf(scope), method, path, body, key), port);
  return res.status === 204 ? ({ ok: true, value: undefined } as AppPortResult<T>) : resultOf(res, jsonOf<T>);
};

/** 結果を本文で返すポートの口を呼ぶ（外部のサービスの失敗は本文の ok: false。拒否は例外） */
const portResult = async <T>(scope: AppScope, port: string, method: string, path: string, body?: unknown): Promise<T> => {
  const res = await declaredPortOr(await api(callOf(scope), method, path, body), port);
  return res.ok ? jsonOf<T>(res) : apiFailed(res);
};

const messages: AppMessagesPort = {
  send: (scope, request, options) => portCall(scope, MESSAGE_PORT, 'POST', '/app/messages:send', request, options?.idempotencyKey),
  markRead: (scope, request) => portCall(scope, MESSAGE_PORT, 'POST', '/app/messages:mark', request),
  received: (scope, input) => portCall(scope, MESSAGE_PORT, 'POST', '/app/messages:record', input),
};

const calendar: AppCalendarPort = {
  readBusy: (scope, channels, range, options) => portResult(scope, CALENDAR_PORT, 'POST', '/app/calendar/busy:query', { channels, range, ...(options?.fresh !== undefined && { fresh: options.fresh }) }),
  upsertEvent: (scope, channel, key, event) => portResult(scope, CALENDAR_PORT, 'POST', '/app/calendar/events:write', { channel, key, event }),
  deleteEvent: (scope, channel, key) => portResult(scope, CALENDAR_PORT, 'POST', '/app/calendar/events:remove', { channel, key }),
  listEvents: (scope, channel, range) => portResult(scope, CALENDAR_PORT, 'POST', '/app/calendar/events:query', { channel, range }),
  eventChanged: (scope, input) => portCall(scope, CALENDAR_PORT, 'POST', '/app/calendar:record', input),
  channelStateChanged: (scope, input) => portCall(scope, CALENDAR_PORT, 'POST', '/app/calendar/channels:record', input),
};

const search: AppSearchPort = {
  readPerformance: (scope, channel, query) => portResult(scope, SEARCH_PORT, 'POST', '/app/search/performance:query', { channel, query }),
  inspectUrl: (scope, channel, url) => portResult(scope, SEARCH_PORT, 'POST', '/app/search/urls:check', { channel, url }),
  properties: (scope) => portResult(scope, SEARCH_PORT, 'GET', '/app/search/properties'),
  channelStateChanged: (scope, input) => portCall(scope, SEARCH_PORT, 'POST', '/app/search/channels:record', input),
};

/** 状態の置き場の値（GET /app/state） */
async function stateValuesOf(scope: AppScope, keys: readonly string[]): Promise<AppPortResult<Readonly<Record<string, unknown>>>> {
  if (!keys.length) return { ok: true, value: {} };
  const query = new URLSearchParams(keys.map((key) => ['key', key]));
  return resultOf(await api(callOf(scope), 'GET', `/app/state?${query}`), async (r) => (await jsonOf<{ values: Readonly<Record<string, unknown>> }>(r)).values);
}

/** 占有の経路（公開の API のレコードの :hold と :release。経路を呼んだ人 ∩ インストールの操作） */
const holdPath = (collection: string, record: string, verb: 'hold' | 'release') => `/collections/${encodeURIComponent(collection)}/records/${encodeURIComponent(record)}:${verb}`;

const state: AppStatePort = {
  get: async (scope, key) => {
    const found = await stateValuesOf(scope, [key]);
    return found.ok ? { ok: true, value: found.value[key] ?? null } : found;
  },
  getMany: stateValuesOf,
  set: async (scope, key, value) => done(await api(callOf(scope), 'POST', '/app/state:set', { key, value: value ?? null })),
  delete: async (scope, key) => done(await api(callOf(scope), 'DELETE', `/app/state?${new URLSearchParams({ key })}`)),
  hold: async (scope, { collection, record, client }) => resultOf(await api(callOf(scope), 'POST', holdPath(await collectionIdOf(scope, collection), record, 'hold'), { client }), jsonOf<Readonly<{ held: boolean; holder: string | null }>>),
  release: async (scope, { collection, record, client }) => done(await api(callOf(scope), 'POST', holdPath(await collectionIdOf(scope, collection), record, 'release'), { client })),
};

/** 出来事の照合（/app/events:check。照らすのは種類、対象、相手の人、data） */
const checkEvent = async <T>(scope: AppScope, { type, subject, end_user, data }: AppHeldEvent, query: Readonly<{ where?: Parameters<AppEventsPort['holds']>[2]; times?: true }>): Promise<T> => {
  const res = await api(callOf(scope), 'POST', '/app/events:check', { event: { type, subject, end_user, data }, ...query });
  return res.ok ? jsonOf<T>(res) : apiFailed(res);
};

const events: AppEventsPort = {
  holds: async (scope, event, where) => (await checkEvent<{ holds: boolean }>(scope, event, where ? { where } : {})).holds,
  times: async (scope, event) => (await checkEvent<{ times: Readonly<Record<string, string | null>> | null }>(scope, event, { times: true })).times,
};

const files = partialPort<AppFilesPort>('files', {
  read: async (scope, { collection, record, field }) => {
    const res = await api(callOf(scope), 'GET', recordsPath(collection, `/${encodeURIComponent(record)}/files/${encodeURIComponent(field)}`));
    return resultOf(res, async (r) => (r.status === 204 ? null : r.blob()));
  },
  sign: async (scope, { collection, record, field, file }, options) => {
    const res = await api(callOf(scope), 'POST', '/app/files:sign', { collection, record, field, file, ...(options?.expiresInSec !== undefined && { expires_in_sec: options.expiresInSec }) });
    return resultOf(res, async (r) => (await jsonOf<{ url: string }>(r)).url);
  },
});

/** 閲覧の記録（POST /app/views:record。閲覧者はコアが公開の API の経路の要求から決める） */
const views: AppViewsPort = { record: async (scope, view) => resultOf(await api(callOf(scope), 'POST', '/app/views:record', view), async (r) => (await jsonOf<{ outcome: 'recorded' | 'duplicate' }>(r)).outcome) };

/** 接続の ID ごとの読み込み元（GET /app/views/daily） */
const CONNECTION_SOURCES: { readonly [K in keyof AppConnections]: (call: Call) => AppConnections[K] } = {
  'analytics-engine': (call) => ({
    daily: async (since) => {
      const res = await api(call, 'GET', `/app/views/daily?since=${encodeURIComponent(since)}`);
      return res.ok ? (await jsonOf<{ data: readonly DailyViews[] }>(res)).data : apiFailed(res);
    },
  }),
};

/** 外部の接続の読み込み元（GET /app/connections で接続していなければ null） */
async function connectionOf<K extends keyof AppConnections>(scope: AppScope, id: K): Promise<AppConnections[K] | null> {
  const res = await api(callOf(scope), 'GET', '/app/connections');
  if (!res.ok) return apiFailed(res);
  const { data } = await jsonOf<{ data: readonly Readonly<{ id: string; connected: boolean }>[] }>(res);
  return data.some((c) => c.id === id && c.connected) ? CONNECTION_SOURCES[id](callOf(scope)) : null;
}

/** ids のうち、公開の API の経路の要求の見え方で返すレコード（GET /app/visible-records） */
async function visibleOf(scope: AppScope, collection: string, ids: readonly string[]): Promise<VisibleRecords | null> {
  const res = await api(callOf(scope), 'GET', `/app/visible-records?${new URLSearchParams([['collection', collection], ...ids.map((id) => ['ids', id])])}`);
  return res.ok ? (await jsonOf<{ visible: VisibleRecords | null }>(res)).visible : apiFailed(res);
}

/** 配信するコレクションのスラッグとレコードのスラッグの id（POST /app/slugs:resolve） */
async function resolveSlugsOf(scope: AppScope, collection: string, slugs: readonly string[]): Promise<ResolvedSlugs | null> {
  const res = await api(callOf(scope), 'POST', '/app/slugs:resolve', { collection, slugs });
  return res.ok ? (await jsonOf<{ resolved: ResolvedSlugs | null }>(res)).resolved : apiFailed(res);
}

const notify: AppNotifyPort = async (scope, request) => resultOf(await api(callOf(scope), 'POST', '/app/notices:send', request), async (r) => (await jsonOf<{ data: readonly AppNotifyResult[] }>(r)).data);

const resolveNotices: AppResolveNoticesPort = async (scope, request) => resultOf(await api(callOf(scope), 'POST', '/app/notices:resolve', request), async (r) => (await jsonOf<{ resolved: number }>(r)).resolved);

type ProjectBody = Readonly<{ id: string; name: string; time_zone: string; week_start: AppSetupContext<unknown>['site']['weekStart']; country: AppRegion['country']; currency: AppRegion['currency'] }>;

async function projectOf(call: Call): Promise<ProjectBody> {
  const res = await api(call, 'GET', '/app/project');
  if (!res.ok) return apiFailed(res);
  return jsonOf<ProjectBody>(res);
}

async function siteOf(call: Call): Promise<AppSetupContext<unknown>['site']> {
  const { id, name, time_zone, week_start } = await projectOf(call);
  return { id, name, timeZone: time_zone, weekStart: week_start };
}

type OrganizationBody = Readonly<{ id: string; name: string; business: Readonly<{ business_name: string; representative: string; address: string | null; phone: string | null; email: string; extra_fees: string | null; contact_on_request: boolean; disclosure_url: string | null; tax_status: PublicBusinessProfile['taxStatus']; tax_registration_number: string | null }> | null }>;

/** 組織（GET /app/organization。持ち主のメールアドレスはホスティングのコードに渡さないので contactEmail は null） */
async function organizationOf(scope: AppScope): Promise<AppOrganization> {
  const res = await api(callOf(scope), 'GET', '/app/organization');
  if (!res.ok) return apiFailed(res);
  const { id, name, business: b } = await jsonOf<OrganizationBody>(res);
  const business = b && { businessName: b.business_name, representative: b.representative, address: b.address, phone: b.phone, email: b.email, extraFees: b.extra_fees, contactOnRequest: b.contact_on_request, disclosureUrl: b.disclosure_url, taxStatus: b.tax_status, taxRegistrationNumber: b.tax_registration_number };
  return { id, name, contactEmail: null, business };
}

/** 今のコンテンツスキーマのうち、インストールが読めるコレクション */
async function schemaOf(call: Call): Promise<CollectionSchema> {
  const res = await api(call, 'GET', '/app/schema');
  return res.ok ? jsonOf<CollectionSchema>(res) : apiFailed(res);
}

const readableSchemaOf = (scope: AppScope): Promise<CollectionSchema> => schemaOf(callOf(scope));

async function regionOf(scope: AppScope): Promise<AppRegion> {
  const { country, currency, time_zone } = await projectOf(callOf(scope));
  return { country, currency, timeZone: time_zone };
}

async function settingsOf<S>(server: AppServer<S>, call: Call): Promise<S> {
  const res = await api(call, 'GET', '/app/installation');
  if (!res.ok) return apiFailed(res);
  return server.app.settings.parse((await jsonOf<{ settings: Readonly<Record<string, unknown>> }>(res)).settings);
}

/** 組み立ての時点の値（schema はインストールが読めるコレクションのスキーマ） */
type SetupValues<S> = AppSetupContext<S> & Readonly<{ schema: CollectionSchema }>;
/** 組み立ての時点の値のうち、引いたもの */
type Setup<S> = Partial<SetupValues<S>>;
/** 組み立てで読んだ値 */
type SetupReads = Record<keyof SetupValues<unknown>, boolean>;

const SETUP_KEYS: readonly (keyof SetupReads)[] = ['site', 'settings', 'schema'];

const SETUP_UNREAD = new Error('code_setup_unread');

const PARTS: readonly (keyof AppServerParts)[] = ['check', 'routes', 'deliveryRoutes', 'sitePages', 'jobs', 'on', 'provides', 'mailTransport', 'inbound', 'inboundMail', 'rules', 'publishChecks', 'recordListValues', 'draftCollections', 'indicators', 'aggregates', 'onSchedule', 'preview'];

/** 予定の時刻（schedule.wakeAt）に onSchedule を呼ぶ種類 schedule の名前（コアの APP_WAKE_SCHEDULE。定期の処理の名前の形の外） */
const APP_WAKE_SCHEDULE = '@wake';

/** ホスティングするアプリのコードが on で AppEvent の形（HostedAppEvent）で受ける種類（コアの受け手 apps.on が配る種類） */
const HOSTED_EVENT_SHAPES: readonly AppEventName[] = ['form.submitted', 'end_user.created', 'end_user.status_changed', 'end_user.deleted', 'end_user.merged', 'end_user.email_confirmation_requested', 'import.completed', 'label.attached', 'label.detached', 'activity.occurred', 'activity.rescheduled', 'activity.retracted', 'message.received', 'message.media_ready', 'calendar.event_changed', 'calendar.channel_state_changed', 'search.channel_state_changed', 'transcription.completed', 'image_generation.completed', 'speech_synthesis.completed', 'payment.recorded'];

/** on で組んだ出来事（コアの受け手 hosted-app.on と apps.on が配る種類） */
const EVENTS: readonly string[] = ['record.saved', 'entitlement.saved', ...HOSTED_EVENT_SHAPES];

/** 組み立ての結果（組んでいない部品があれば例外。引いていない組み立ての時点の値を読むと、reads に印を付けて SETUP_UNREAD を投げる） */
function partsOf<S>(server: AppServer<S>, setup: Setup<S>, reads: SetupReads): AppServerParts {
  const read = <K extends keyof SetupReads>(key: K): SetupValues<S>[K] => {
    if (key in setup) return setup[key] as SetupValues<S>[K];
    reads[key] = true;
    throw SETUP_UNREAD;
  };
  const context: Partial<AppServerContext<S>> = {
    records,
    collections: collectionTargetOf,
    region: regionOf,
    organization: organizationOf,
    readableSchema: readableSchemaOf,
    endUsers,
    identify,
    schedule,
    payments,
    mail,
    channels,
    channelFollows: (scope) => dataOf<AppChannelFollow>(scope, '/app/channel-follows'),
    siteOrigins: (scope) => dataOf<AppSiteOrigin>(scope, '/app/sites'),
    sandboxEgress: sandboxEgressOf,
    channelMode: channelModeOf,
    publisherPublicValue: publisherPublicValueOf,
    messages,
    calendar,
    search,
    state,
    files,
    events,
    resolveSlugs: resolveSlugsOf,
    views,
    connection: connectionOf,
    notify,
    resolveNotices,
    settingsOf: (scope) => settingsOf(server, callOf(scope)),
    egress: (scope, input, init) => callOf(scope).operations.fetch(input, init),
    get site() { return read('site'); },
    get settings() { return read('settings'); },
    get schema() { return read('schema'); },
  };
  const parts = server.create(partialPort<AppServerContext<S>>('context', context));
  const other = Object.keys(parts).find((k) => !PARTS.includes(k as keyof AppServerParts)) ?? Object.keys(parts.on ?? {}).filter((k) => !EVENTS.includes(k)).map((k) => `on.${k}`)[0];
  if (other !== undefined) throw Object.assign(new Error('code_part_unsupported'), { part: other });
  return parts;
}

/** ホスティングするアプリのコードへの record.saved の data（コアの受け手 hosted-app.on。changed はコレクションのフィールドの key） */
type HostedRecordSaved = Readonly<{ collection: Readonly<{ id: string }>; record: Readonly<{ id: string }>; end_user_id: string | null; action: AppRecordSaved['action']; changed: readonly string[]; imported: boolean; declared: readonly NonNullable<AppRecordSaved['declared']>[] }>;

/** record.saved の呼び出しを、宣言のコレクションごとの AppEvent に（宣言の外は declared を null で1件） */
function recordSavedEventsOf({ id, occurredAt, data }: CodeEvent): AppEvent<'record.saved'>[] {
  const { collection, record, end_user_id, declared, ...saved } = data as HostedRecordSaved;
  const event = { id, seq: 0, type: 'record.saved', source: '', time: occurredAt, subject: { kind: 'record', collection: collection.id, id: record.id }, end_user: end_user_id ? { id: end_user_id } : null, correlationid: id, depth: 0 } as const;
  return (declared.length ? declared : [null]).map((d) => ({ ...event, data: { ...saved, declared: d } }));
}

/** ホスティングするアプリのコードへの HOSTED_EVENT_SHAPES の data（コアの受け手 apps.on。AppEvent の subject、end_user、data） */
type HostedAppEvent = Readonly<{ subject: AppEvent['subject']; end_user: AppEvent['end_user']; data: unknown }>;

/** HOSTED_EVENT_SHAPES の呼び出しを AppEvent に */
function appEventOf({ name, id, occurredAt, data }: CodeEvent): AppEvent {
  const { subject, end_user, data: body } = data as HostedAppEvent;
  return { id, seq: 0, type: name, source: '', time: occurredAt, subject, end_user, correlationid: id, depth: 0, data: body } as AppEvent;
}

/** ホスティングするアプリのコードへの entitlement.saved の data（コアの受け手 hosted-app.on） */
type HostedEntitlementSaved = Readonly<{ entitlement: Readonly<{ id: string }>; end_user_id: string; action: EntitlementSavedData['action']; target_collection: string; target_id: string }>;

/** entitlement.saved の呼び出しを AppEvent に（対象は権利、相手の人は保持者） */
function entitlementSavedEventOf({ id, occurredAt, data }: CodeEvent): AppEvent<'entitlement.saved'> {
  const { entitlement, end_user_id, action, target_collection, target_id } = data as HostedEntitlementSaved;
  return { id, seq: 0, type: 'entitlement.saved', source: '', time: occurredAt, subject: { kind: 'entitlement', id: entitlement.id }, end_user: { id: end_user_id }, correlationid: id, depth: 0, data: { action, targetCollection: target_collection, targetId: target_id } };
}

/** 定期の処理の ID のマニフェストの schedules の名前（区切りの . を - に） */
const jobScheduleNameOf = (job: string): string => job.replaceAll('.', '-');

/** 集計のコレクションの名前のマニフェストの schedules の名前 */
const aggregateScheduleNameOf = (collection: string): string => `aggregate-${collection}`;

/** 手順をその場で進める（集計の作り直しの手順。定期の呼び出しの中で終える） */
const directStep: AppStep = { do: (_name, run) => run(), sleep: (_name, ms) => new Promise((resolve) => setTimeout(resolve, ms)) };

/** 定期で流す処理（一度だけの移行の処理は流さない。集計は直近の作り直しを集計の間隔で流す） */
const scheduledRunsOf = (parts: AppServerParts): readonly Readonly<{ name: string; every: AppSchedule['every']; run: (scope: AppScope) => Promise<unknown> }>[] => [
  ...Object.entries(parts.jobs ?? {}).flatMap(([id, job]: readonly [string, AppJob]) => (job.oneTime ? [] : [{ name: jobScheduleNameOf(id), every: job.frequent ? 'frequent' : 'daily', run: (scope: AppScope) => job.run(scope) } as const])),
  ...Object.entries(parts.aggregates ?? {}).map(([collection, a]) => ({ name: aggregateScheduleNameOf(collection), every: 'frequent', run: (scope: AppScope) => a.rebuild(scope, 'recent', directStep) }) as const),
];

/** 規則の公開の前の検査の宣言（マニフェストのコレクションの名前の規則だけ。コレクションの ID の規則はマニフェストに書けない） */
const ruleChecksOf = (rules: readonly CollectionRule[]): NonNullable<AppManifest['checks']> =>
  [...new Set(rules.map((r) => r.collection).filter((c) => !COLLECTION_ID.test(c)))].map((collection) => ({ collection, hook: 'publish_check', on_error: 'block' }));

/** 公開の前の検査で、段とコレクションが合う規則の問題（コレクションはインストールが読めるスキーマの定義） */
async function ruleProblemsOf(scope: AppScope, parts: AppServerParts, input: PublishCheckRequest): Promise<readonly Problem[]> {
  const rules = parts.rules ?? [];
  const targets = await Promise.all(rules.map(async (r) => (COLLECTION_ID.test(r.collection) ? r.collection : (await collectionTargetOf(scope, r.collection))?.collection)));
  const ruled = rules.filter((r, i) => r.stages.includes(input.stage) && targets[i] === input.collection.id);
  const provided = (parts.publishChecks ?? []).filter((r) => r.stages.includes(input.stage));
  if (!ruled.length && !provided.length) return [];
  const collection = (await readableSchemaOf(scope)).collections.find((c) => c.id === input.collection.id);
  if (!collection) return [];
  const matching = [...ruled, ...provided.filter((r) => collection.publish_checks?.includes(r.id))];
  const ctx = { scope, id: input.record?.id ?? '', row: input.values as AppRow, collection };
  return (await Promise.all(matching.map((r) => r.check(ctx)))).flat();
}

/** 検査の答え（規則と提供する公開の前の検査の問題を、組んだ check の答えの前に足す） */
async function checkAnswerOf(parts: AppServerParts, scope: AppScope, call: Readonly<{ name: CheckHook; input: SaveCheckRequest | PublishCheckRequest }>): Promise<AppCheckAnswer> {
  const ruled = call.input.hook === 'publish_check' ? await ruleProblemsOf(scope, parts, call.input) : [];
  if (!parts.check) {
    if (!parts.rules && !parts.publishChecks) throw new Error('code_trigger_unregistered');
    return { issues: ruled, values: null };
  }
  const answer = await parts.check(scope, call);
  return ruled.length ? { ...answer, issues: [...ruled, ...answer.issues] } : answer;
}

/** 一覧の行の値のルートのパス（キーごと） */
const listValuesPath = (key: string): `/${string}` => `/list-values/${key}`;


/**
 * 一覧の行の値のルートの処理（query の collection と ids。行と viewer_can は呼んだ人の資格で読み直す）
 * 応答は `{ values }`（レコードの id → 値）
 */
async function listValuesResponse(values: AppRecordListValues, request: Request, ctx: AppContext): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const collection = params.get('collection') ?? '';
  const ids = [...new Set(params.getAll('ids'))];
  if (!COLLECTION_ID.test(collection) || ids.length > PAGE_MAX) return Response.json({ code: 'invalid_input' }, { status: 400 });
  if (!ids.length) return Response.json({ values: {} });
  const query = new URLSearchParams([...ids.map((id) => ['ids', id]), ['limit', String(ids.length)], ['perspective', 'latest']]);
  const [listed, schema] = await Promise.all([ctx.workspace.fetch(`${API_BASE}/collections/${collection}/records?${query}`), ctx.workspace.fetch(`${API_BASE}/schema`)]);
  if (!listed.ok) return apiFailed(listed);
  if (!schema.ok) return apiFailed(schema);
  const [{ data }, { viewer_can }] = await Promise.all([jsonOf<{ data: readonly AppListedRecord[] }>(listed), jsonOf<{ viewer_can: Readonly<Record<string, readonly string[]>> }>(schema)]);
  const found = await values(ctx, { collection, records: data, can: viewer_can[collection] ?? [] });
  return Response.json({ values: Object.fromEntries(found) });
}

/** 指標の経路の期間の値（オフセットを付けた0時の時点の from/to。読めない値か from が to より後なら null） */
function indicatorRangeOf(text: string): IndicatorRange | null {
  const ends = text.split('/');
  if (ends.length !== 2) return null;
  const [from, to] = ends.map((v) => {
    const date = v.slice(0, 10);
    const at = parseInstant(v);
    return isCalendarDate(date) && v.slice(10, 19) === 'T00:00:00' && at ? { date, at } : null;
  }) as [{ date: string; at: string } | null, { date: string; at: string } | null];
  return from && to && from.date < to.date ? { from: from.date, to: to.date, fromAt: from.at, toAt: to.at } : null;
}

/** 指標の経路の期間の数の上限（区切りの数の上限と全体の1つ） */
const INDICATOR_RANGES_MAX = 101;

/** 指標の経路（query の range の期間ごとの値の `{ values }`） */
async function indicatorResponse(handler: AppIndicatorHandler, request: Request, ctx: AppContext): Promise<Response> {
  const ranges = new URL(request.url).searchParams.getAll('range').map(indicatorRangeOf);
  if (ranges.length === 0 || ranges.length > INDICATOR_RANGES_MAX || ranges.some((r) => r === null)) return Response.json({ code: 'invalid_input' }, { status: 400 });
  const values = await handler(ctx, ranges as IndicatorRange[]);
  if (values === 'forbidden') return Response.json({ code: 'forbidden' }, { status: 403 });
  if (values.length !== ranges.length) throw new Error('code_indicator_values');
  return Response.json({ values });
}

/** 部品から導くルート（一覧の行の値と、マニフェストの route の指標。宣言のない指標と処理のない宣言は例外） */
function derivedRoutesOf(manifest: AppManifest, parts: AppServerParts): readonly AppRoute[] {
  const lists = Object.entries(parts.recordListValues ?? {}).map(([key, values]): AppRoute => ({ method: 'GET', path: listValuesPath(key), credentials: PERSON, summary: `Values of ${key} for listed records.`, response: { status: 200 }, handle: (request, ctx) => listValuesResponse(values, request, ctx) }));
  const declared = Object.entries(manifest.indicators ?? {}).flatMap(([name, d]) => (d.source.kind === 'route' ? [{ name, path: d.source.route }] : []));
  const handlers = parts.indicators ?? {};
  const undeclared = Object.keys(handlers).find((name) => !declared.some((d) => d.name === name));
  if (undeclared !== undefined) throw Object.assign(new Error('code_indicator_undeclared'), { indicator: undeclared });
  const indicators = declared.map(({ name, path }): AppRoute => {
    const handler = handlers[name];
    if (!handler) throw Object.assign(new Error('code_indicator_unhandled'), { indicator: name });
    return { method: 'GET', path: path as `/${string}`, credentials: DELEGABLE, summary: `Value of the indicator ${name} for each range.`, response: { status: 200 }, handle: (request, ctx) => indicatorResponse(handler, request, ctx) };
  });
  return [...lists, ...indicators];
}

/** 部品の routes と、部品から導くルート */
const codeRoutesOf = (manifest: AppManifest, parts: AppServerParts): readonly AppRoute[] => [...(parts.routes ?? []), ...derivedRoutesOf(manifest, parts)];

/** 入力の宣言の JSON Schema（zod は入力の側で、$schema を除く。JSON Schema はそのまま） */
function inputSchemaOf(schema: z.ZodType | AppInputSchema): AppInputSchema {
  if (!('_zod' in schema)) return schema;
  const { $schema: _, ...rest } = (schema as z.ZodType).toJSONSchema({ io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
  return rest;
}

/** 本文を省ける宣言か（zod の optional か、JSON Schema の bodyOptional） */
const bodyOptionalOf = ({ body, bodyOptional }: AppRouteRequest): boolean => bodyOptional === true || (body !== undefined && '_zod' in body && (body as z.ZodType).safeParse(undefined).success);

/** 経路の宣言のマニフェストの形（資格は人のログインか、代理にも開くか。説明と入力は MCP の操作の一覧と、コアの受け付けの検査に使う） */
const codeRouteOf = ({ method, path, credentials, area, effect, summary, request }: AppRoute): AppCodeRoute => ({
  method,
  path,
  credentials: (credentials as readonly string[]).includes('account_token') ? 'delegable' : 'person',
  ...(area !== undefined && { area }),
  ...(effect !== undefined && { effect }),
  summary,
  ...((request?.query || request?.body) && { request: { ...(request.query && { query: inputSchemaOf(request.query) }), ...(request.body && { body: inputSchemaOf(request.body), ...(bodyOptionalOf(request) && { body_optional: true as const }) }) } }),
});

/** 公開の API の経路の宣言のマニフェストの形（受ける主体のない経路は API の鍵とインストール） */
const codeDeliveryRouteOf = ({ method, path, callers, reach }: AppDeliveryRoute): AppCodeDeliveryRoute => ({ method, path, callers: callers ?? ['api_key', 'installation'], ...(reach && { reach }) });

/** 区間の値（`:<名前>` はコロンのない空でない値、`:<名前>:<操作>` は値の後に `:<操作>`。合わなければ null） */
function segmentValue(want: string, got: string): string | null {
  const verb = want.indexOf(':', 1);
  const value = verb < 0 ? got : got.endsWith(want.slice(verb)) ? got.slice(0, got.length - (want.length - verb)) : '';
  return value !== '' && !value.includes(':') ? decodeURIComponent(value) : null;
}

/** 要求のパス（/v0/apps/<短い名前> からの相対）に合う経路と区間の値（固定の区間の多いものを先に） */
function routeOf<R extends Pick<AppRoute, 'method' | 'path'>>(routes: readonly R[], method: string, path: string): Readonly<{ route: R; params: Readonly<Record<string, string>> }> | null {
  const got = path.slice(1).split('/');
  let best: Readonly<{ route: R; params: Record<string, string>; fixed: number }> | null = null;
  for (const route of routes) {
    const want = route.path.slice(1).split('/');
    if (route.method !== method || want.length !== got.length) continue;
    const params: Record<string, string> = {};
    const matched = want.every((w, i) => {
      if (!w.startsWith(':')) return w === got[i];
      const value = segmentValue(w, got[i]!);
      if (value === null) return false;
      const verb = w.indexOf(':', 1);
      params[verb < 0 ? w.slice(1) : w.slice(1, verb)] = value;
      return true;
    });
    const fixed = want.filter((w) => !w.startsWith(':')).length;
    if (matched && (!best || fixed > best.fixed)) best = { route, params, fixed };
  }
  return best;
}

/** 経路の処理の文脈（workspace は操作 api、egress は操作 fetch） */
function routeContextOf(operations: CodeOperations, params: Readonly<Record<string, string>>, caller: AppCaller | null): AppContext {
  return {
    scope: scopeOf(operations),
    caller,
    params,
    egress: operations.fetch,
    workspace: {
      fetch: async (path, init) => {
        if (!path.startsWith(`${API_BASE}/`)) unsupported('workspace.fetch');
        const request = new Request(`https://api.invalid${path}`, init);
        const body = request.method === 'GET' || request.method === 'HEAD' ? null : await request.text();
        const headers: [string, string][] = [];
        keyedHeaders(request.method, request.headers).forEach((value, name) => headers.push([name, value]));
        return operations.open('api', { method: request.method, path: path.slice(API_BASE.length), headers, body });
      },
    },
  };
}

/** 公開の API の経路の処理の文脈（scope と appScope はインストール） */
function deliveryContextOf(operations: CodeOperations, params: Readonly<Record<string, string>>, endUser: AppDeliveryEndUser | null): AppDeliveryContext {
  const scope = scopeOf(operations, endUser?.id ?? null);
  return { scope, appScope: scope, endUser, params, visible: (collection, ids) => visibleOf(scope, collection, ids) };
}

/**
 * マニフェストの routes、schedules、checks、list_values、event_preview、publish_checks を、サーバーの routes、jobs、rules、recordListValues、preview、publishChecks から足す（組み立ての時点の値は、時間帯と週の始まりと設定値の既定で組む）
 * - 設定で足す規則は既定の組み立てに出ないので、そのコレクションの publish_check はマニフェストの checks に書く
 */
export function appServerManifest<S>(server: AppServer<S>): AppManifest {
  const parts = partsOf(server, { site: { id: '', name: '', timeZone: DEFAULT_TIME_ZONE, weekStart: DEFAULT_WEEK_START }, settings: server.app.settings.parse({}), schema: { collections: [] } }, { site: false, settings: false, schema: false });
  if (parts.draftCollections && !(server.app.manifest.settings ?? []).some((s) => s.drafts === true)) throw new Error('code_drafts_undeclared');
  const routes = codeRoutesOf(server.app.manifest, parts).map(codeRouteOf);
  const listValues = Object.keys(parts.recordListValues ?? {}).map((key) => ({ key, route: listValuesPath(key) }));
  const deliveryRoutes = (parts.deliveryRoutes ?? []).map(codeDeliveryRouteOf);
  const schedules = scheduledRunsOf(parts).map(({ name, every }): AppSchedule => ({ name, every }));
  const declared = server.app.manifest.checks ?? [];
  const ruled = ruleChecksOf(parts.rules ?? []).filter((c) => !declared.some((d) => d.collection === c.collection && d.hook === c.hook));
  const checks = [...declared, ...ruled];
  return { ...server.app.manifest, ...(routes.length > 0 && { routes }), ...(deliveryRoutes.length > 0 && { delivery_routes: deliveryRoutes }), ...(schedules.length > 0 && { schedules }), ...(checks.length > 0 && { checks }), ...(listValues.length > 0 && { list_values: listValues }), ...(parts.preview && { event_preview: true }), ...(parts.publishChecks?.length && { publish_checks: parts.publishChecks.map((r) => r.id) }) };
}

/** 同梱のアプリの形のサーバーを、ホスティングするアプリのコードの入口にする（モジュールの既定の export にする） */
export function appServerCode<S>(server: AppServer<S>): CodeHandler {
  const reads: SetupReads = { site: false, settings: false, schema: false };
  let shared: AppServerParts | null = null;
  /** 呼び出しの組み立て（組み立ての時点の値を読むアプリは、読んだ値を引いて組み立てる。読む値が増えれば引き足す） */
  const parts = async (operations: CodeOperations): Promise<AppServerParts> => {
    if (!SETUP_KEYS.some((key) => reads[key])) {
      try {
        return (shared ??= partsOf(server, {}, reads));
      } catch (error) {
        if (error !== SETUP_UNREAD) throw error;
      }
    }
    const call: Call = { operations, collections: new Map(), endUser: null, idempotencyKey: null };
    let setup: Setup<S> = {};
    const fetched: Readonly<{ [K in keyof SetupReads]: () => Promise<SetupValues<S>[K]> }> = { site: () => siteOf(call), settings: () => settingsOf(server, call), schema: () => schemaOf(call) };
    for (;;) {
      const read = SETUP_KEYS.filter((key) => reads[key]);
      setup = Object.fromEntries(await Promise.all(read.map(async (key) => [key, key in setup ? setup[key] : await fetched[key]()] as const))) as Setup<S>;
      try {
        return partsOf(server, setup, reads);
      } catch (error) {
        if (error !== SETUP_UNREAD) throw error;
      }
    }
  };
  const prefix = `${API_BASE}/apps/${server.app.name}` as const;
  return defineCode({
    request: async ({ request, caller, delivery, screen, provide, publisher, inbound, page, preview }, operations) => {
      if (publisher) return appCallResponse(server, publisher, request, operations);
      if (preview) {
        const answer = (await parts(operations)).preview;
        if (!answer) throw new Error('code_route_unknown');
        return Response.json(await answer(scopeOf(operations), (await request.json()) as AppEventPreview));
      }
      if (inbound) return inboundCallResponse(await parts(operations), inbound, request, scopeOf(operations));
      if (screen) {
        if (!server.endUserScreen) throw new Error('code_route_unknown');
        return server.endUserScreen(request, { apiOrigin: screen.apiOrigin, apiBase: `${screen.apiOrigin}${API_BASE}` });
      }
      if (provide) {
        const args = portArgsOf(provide.port, provide.method);
        const built = await parts(operations);
        const transport = built.mailTransport;
        const methods = built.provides as Readonly<Record<string, Readonly<Record<string, unknown>> | undefined>> | undefined;
        const fn: unknown = provide.port === MAIL_TRANSPORT_PORT ? transport && ((scope: AppScope, sent: OutgoingMail) => transport(scope, sent, operations.fetch)) : args && methods?.[provide.port]?.[provide.method];
        if (!args || typeof fn !== 'function') throw new Error('code_route_unknown');
        const input = await portInputOf(request);
        return portResultResponse(await fn(scopeOf(operations, null, request.headers.get(IDEMPOTENCY_KEY_HEADER)), ...args.map((key) => input[key])));
      }
      if (page) {
        const pages = ((await parts(operations)).sitePages ?? []).filter((p) => p.path === page.path);
        if (!pages.length) throw new Error('code_route_unknown');
        const hit = pages.find((p) => p.method === request.method);
        if (!hit) return new Response('method_not_allowed', { status: 405, headers: { allow: [...new Set(pages.map((p) => p.method))].join(', '), 'content-type': 'text/plain; charset=utf-8' } });
        return hit.handle(request, { appScope: scopeOf(operations), site: page.site, params: page.params });
      }
      const path = new URL(request.url).pathname;
      if (!path.startsWith(`${prefix}/`)) throw new Error('code_route_unknown');
      const built = await parts(operations);
      const relative = path.slice(prefix.length);
      if (delivery) {
        const found = routeOf(built.deliveryRoutes ?? [], request.method, relative);
        if (!found) throw new Error('code_route_unknown');
        return found.route.handle(request, deliveryContextOf(operations, found.params, delivery.endUser));
      }
      const found = routeOf(codeRoutesOf(server.app.manifest, built), request.method, relative);
      if (!found) throw new Error('code_route_unknown');
      return found.route.handle(request, routeContextOf(operations, found.params, caller ?? null));
    },
    event: async (call, operations) => {
      const on = EVENTS.includes(call.name) ? (await parts(operations)).on : undefined;
      const scope = scopeOf(operations);
      if (call.name === 'record.saved' && on?.['record.saved']) {
        for (const event of recordSavedEventsOf(call)) await on['record.saved'](scope, event);
      } else if (call.name === 'entitlement.saved' && on?.['entitlement.saved']) await on['entitlement.saved'](scope, entitlementSavedEventOf(call));
      else {
        const handle = HOSTED_EVENT_SHAPES.includes(call.name as AppEventName) ? (on?.[call.name as AppEventName] as ((scope: AppScope, event: AppEvent) => Promise<void>) | undefined) : undefined;
        if (!handle) throw new Error('code_trigger_unregistered');
        await handle(scope, appEventOf(call));
      }
      return { ok: true };
    },
    schedule: async ({ name, scheduledAt }, operations) => {
      if (name === APP_WAKE_SCHEDULE) {
        await (await parts(operations)).onSchedule?.(scopeOf(operations), { at: scheduledAt });
        return { ok: true };
      }
      const run = scheduledRunsOf(await parts(operations)).find((r) => r.name === name);
      if (!run) throw new Error('code_trigger_unregistered');
      await run.run(scopeOf(operations));
      return { ok: true };
    },
    check: async ({ name, input }: CodeCheck, operations) => checkAnswerOf(await parts(operations), scopeOf(operations), { name: name as CheckHook, input: input as SaveCheckRequest | PublishCheckRequest }),
  });
}

