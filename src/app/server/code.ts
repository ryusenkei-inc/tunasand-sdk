import { Temporal } from 'temporal-polyfill';
import type { CollectionSchema, ResolvedCollection } from '../../internal/schemaDocument.ts';
import type { PublishCheckRequest, SaveCheckRequest } from '../integrations/types.ts';
import type { AccountPayment, AccountSubscription, PlatformFeeTerms } from '../ports/types.ts';
import type { AppChannel, AppChannelFollow, AppMailDomain, AppMailSendResult, AppSiteOrigin, ChannelMode, OutgoingMail, PaymentAccount, PaymentNavigation, SaleOffer, SubscriptionChangeTiming } from '../ports.ts';
import type { AppCalendarPort, AppChannelsPort, AppConnections, AppContext, AppDefinition, AppDeliveryContext, AppEndUsersPort, UnexpectedHandlers, AppEvent, AppRouteRequest, SaveCheck, AppFilesPort, AppIndicatorHandler, AppMailDomainsPort, AppMailPort, AppMessagesPort, AppNotifyPort, AppPaymentsPort, AppPortResult, AppRecordListValues, ReadableSchema, AppRecordsPort, AppResolveNoticesPort, AppScope, AppSearchPort, AppStep, AppServer, AppServerContext, AppServerParts, AppSetupContext, AppStatePort, AppViewsPort, AppIdentifyPort, AppSchedulePort, AppEventsPort, AppHeldEvent } from './declarations.ts';
import type { AggregateValues, AppCaller, DailyViews, AppListedRecord, IndicatorRange, AppCheckAnswer, AppRow, AppCollectionTarget, AppDeliveryEndUser, AppEventPreview, AppEventName, AppManifest, AppNotifyResult, AppOrganization, AppPortFailure, AppRecord, AppRecordPage, AppRecordQuery, AppRecordSaved, AppRegion, AppWriteCondition, AppWriteOptions, CheckHook, EndUserEntitlementView, EntitlementSavedData, PaymentConfirmState, Problem, PublicBusinessProfile, ResolvedSlugs, VisibleRecords, AppEmailConfirmation, AppEndUserIdentity, AppEndUserIssuer, AppRecordAbsence, AppRecordCondition, EndUserErasure, EndUserStatus } from './types.ts';
import { codeKeysOf, wireKeysOf } from '../../internal/wireKeys.ts';
import { SecretOwnerKindSchema } from '../../gen/app/schemas.gen.ts';
import { type CodeCall, type CodeCheck, type CodeEvent, type CodeHandler, type CodeOperations, defineCode } from '../code.ts';
import { appCallResponse } from './appCalls.ts';
import { inboundCallResponse } from './inboundCalls.ts';
import { portArgsOf, portInputOf, portResultResponse } from './portOperations.ts';
import { aggregateCollectionsOf, aggregateScheduleNameOf, inputSchemaOf } from './define.ts';
import { appFailure, appInvalid, appIssue } from './failure.ts';
import { CALENDAR_PORT, MAIL_TRANSPORT_PORT, MESSAGE_PORT, PAYMENT_PORT, SEARCH_PORT } from './values.ts';
import { API_BASE } from '../../internal/apiBase.ts';
import type { ListPage } from '../../api/pages.ts';
import { plainDateOf, utcTextOf } from '../../internal/temporal.ts';
import { IDEMPOTENCY_KEY_HEADER, keyedHeaders } from '../../internal/idempotency.ts';
import { apiPathOf } from '../../internal/apiPath.ts';
import type {
  ActivateEndUserData,
  CreateCollectionRecordData,
  CreateCollectionRecordsLinkedData,
  CreateEndUserConsentData,
  CreateEndUserEntitlementData,
  CreateEndUserEntryChangeData,
  DeleteCollectionRecordData,
  EndEndUserEntitlementData,
  EraseEndUserData,
  GetCollectionRecordData,
  GetEndUserData,
  ListCollectionRecordsData,
  ListEndUserEntitlementsData,
  ListEndUserIdentitiesData,
  ListEndUserSubscriptionsData,
  RebuildCollectionRecordsData,
  RollupCollectionRecordsData,
  SuspendEndUserData,
  UpdateCollectionRecordData,
  UpdateEndUserChannelData,
  UpdateEndUserEntitlementData,
  UpdateEndUserIdentityData,
  WithdrawEndUserData,
} from '../../gen/workspace/types.gen.ts';

/* 同梱のアプリの形のサーバー（AppServer）を、ホスティングするアプリのコードの入口にする変換の層
   - 口は操作 api（公開の API。主体は種類で決まり、request は呼んだ主体 ∩ インストール、ほかはインストール）の呼び出しに組む。scope は1回の呼び出しの操作を指す
   - 組んだ口: records（list、get、getMany、query、find、create、createLinked、update、delete、intake、collectionId、bound、rollup、rebuild）、collections、region（GET /settings/general）、organization（GET /organization。contactEmail は null）、readableSchema（GET /schema）、endUsers（/end-users と /labels。主体はインストール）、notify（/action-items と /inbox-items）、resolveNotices、settingsOf、egress（操作 fetch）
     records はマニフェストの名前を GET /app/collections/{name} で環境の ID とフィールドの key に解き、/collections/{ID}/records を最新の版で読み書きする（書き込みの条件は _when、作成の日時は _created_at）
     identify（/app/identify-tickets）、schedule（wakeAt は /app/schedule:set）
     files（read はレコードの項目が指すファイルの GET /files/{file}/content、sign は /files/{file}:sign）、resolveSlugs（一覧の filter[_slug][in]）、events（holds と times は /events:check）
     views（record は /app/views:record。閲覧者はコアが公開の API の経路の要求から決める）、connection（GET /app/connections で接続していれば読み込み元。analytics-engine の daily は /app/views/daily）
     state（get、getMany、set、delete は /app/state。hold と release は公開の API のレコードの :hold と :release で、経路を呼んだ人のない呼び出しは拒否）
     payments のエンドユーザーの代理の操作（/offers、/payment-records、/end-users/{ID}/subscriptions、/payments:*。本人は deliveryRoutes の文脈の scope の本人で、本人のない scope は forbidden）
     mail の send（/app/mail:send。添付の中身は base64）と domains（/app/mail/domains）
     channels（/channels。egress と connectionEgress は操作 channels.egress と channels.connection_egress）、channelFollows（/channels の follow）、siteOrigins（GET /sites）
     提供者だけの sandboxEgress（操作 publisher.sandbox_egress）、channelMode（/app/channel-mode）、publisherPublicValue（/app/publisher-secrets）
     messages、calendar、search と payments の反映の3つ（ポートの口 /app/messages、/app/calendar、/app/search、/app/payments。本体と答えはポートの値のまま）
   - 組み立ての時点の値（site、settings、schema）: 読むアプリは呼び出しごとに組み立てる。site は GET /settings/general、settings は GET /app の設定値を settings.parse した値、schema は GET /schema の schema と resolved_collections
     組み立てで読まないアプリは1回だけ組み立てる。組み立ての後に初めて読んだ呼び出しは code_setup_unread で失敗し、次の呼び出しから呼び出しごとに組み立てる
     ルートの形に合わない指定（query の q と range、where の null）は口の未対応と同じ例外にする
   - 組んだ部品: saveChecks（種類 check の save_check。キーはマニフェストの checks の save_check のコレクションの名前。答えの values は検査が変えた項目だけ）、
     rules（種類 check の publish_check。キーはコレクション。段とコレクションが合う規則の問題。名前のキーはマニフェストの checks にそのコレクションの publish_check の宣言が要る）、
     publishChecks（種類 check の publish_check。キーはマニフェストの publish_checks の ID。段が合い、読めるコレクションが publish_checks に宣言した検査の問題を rules の問題に続ける）、
     routes（種類 request。定義の routes の名前の処理）、deliveryRoutes（種類 request の delivery。定義の deliveryRoutes の名前の処理）、jobs（種類 schedule。キーはマニフェストの schedules の名前）
     経路の入力（routes と deliveryRoutes）: 処理の前に宣言の query と本文の zod で検査し、誤りは invalid_input の400（issues の path は query か body から）。壊れた JSON の本文は body_not_json
     on の record.saved（種類 event。HostedRecordSaved を AppEvent にし、declared の1件ごとに呼ぶ。空なら declared を null で1回）と entitlement.saved（HostedEntitlementSaved を AppEvent に）
     on のほかの種類（種類 event。HOSTED_EVENT_SHAPES。HostedAppEvent を AppEvent にして1回呼ぶ）
     deliveryRoutes の文脈の scope と appScope はどちらもインストール。visible は GET /app/visible-records（見え方はコアが経路の要求から決める）、reach はマニフェストの delivery_routes の reach
     endUserScreen（種類 request の screen。組み立てを通さずに呼ぶ）
     inboundDispatch と externalKeyCheck（種類 request の publisher。組み立てを通さずに呼ぶ。形は appCalls.ts）
     sitePages（種類 request の page。キーはマニフェストの site_pages の path で、メソッドの処理を呼び、メソッドがなければ405。appScope はインストールで、defer は渡さない）
     recordListValues（種類 request。キーはマニフェストの list_values の key で、そのルートの処理。行は呼んだ人の資格で読み直す）
     aggregates（種類 schedule。キーはマニフェストの集計のコレクションの名前で、schedules の aggregate-<名前>（定義が足す）の呼び出しで直近 recent を作り直す。全体 full の作り直しは呼び出しの種類にないので組まない）
     onSchedule（種類 schedule の名前 @wake。コアが schedule.wakeAt の予定の時刻に呼ぶ）
     preview（種類 request の preview。マニフェストの event_preview と一致する。コアは読み取りだけで呼び、答えは AppEventEffect の配列）
     indicators（種類 request。キーはマニフェストの route の指標の名前で、そのルートの処理。期間の受け方は同梱の指標の経路と同じ）
     draftCollections（コアがマニフェストの drafts の設定の値から導くので、コードは呼ばない。drafts の設定のないマニフェストは例外）
     provides のポートの操作（種類 request の provide。入力と結果の形は portOperations.ts、scope はインストール）
     mailTransport（provide の MAIL_TRANSPORT_PORT の send。egress は操作 fetch で、コアはこの呼び出しにだけ送信の部品の印の宛先を渡す）
     inbound と inboundMail（種類 request の inbound。形は inboundCalls.ts、scope はインストール）
   - 組んでいない口と部品は、使う時点で code_port_unsupported と code_part_unsupported の例外にする
   マニフェストの宣言（routes、delivery_routes、schedules、checks、list_values、event_preview、publish_checks）は定義（define.ts の defineApp）が持ち、組み立てで宣言と処理の名前を結んで過不足を例外にする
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

/** 1回の呼び出し（manifest はアプリのマニフェスト、endUser は公開の API の経路を呼んだエンドユーザーの代理の本人の ID、idempotencyKey はコアの依頼の冪等の鍵） */
type Call = Readonly<{ operations: CodeOperations; manifest: AppManifest; collections: Map<string, Promise<AppCollectionTarget | null>>; endUser: string | null; idempotencyKey: string | null }>;

const calls = new WeakMap<AppScope, Call>();

const callOf = (scope: AppScope): Call => {
  const call = calls.get(scope);
  if (!call) throw new Error('code_scope_unknown');
  return call;
};

/** 呼び出しの scope（操作とマニフェストと本人とコアの依頼の冪等の鍵を結ぶ） */
function scopeOf(manifest: AppManifest, operations: CodeOperations, endUser: string | null = null, idempotencyKey: string | null = null): AppScope {
  const scope = {} as AppScope;
  calls.set(scope, { operations, manifest, collections: new Map(), endUser, idempotencyKey });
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

/** 読み書きするコレクション（fields はマニフェストのフィールドの名前 → 環境の key。ID で指したコレクションは null で、key のまま） */
type RecordsTarget = Readonly<{ collection: string; fields: AppCollectionTarget['fields'] | null }>;

/** マニフェストのコレクションの名前（または ID）の読み書きの先（宣言の外か結び付いていなければ app_collection_undeclared） */
async function recordsTargetOf(scope: AppScope, collection: string): Promise<RecordsTarget> {
  if (COLLECTION_ID.test(collection)) return { collection, fields: null };
  const target = await collectionTargetOf(scope, collection);
  if (target === null) throw new Error('app_collection_undeclared');
  return target;
}

/** マニフェストのコレクションの名前（または ID）のこの環境の ID */
const collectionIdOf = async (scope: AppScope, collection: string): Promise<string> => (await recordsTargetOf(scope, collection)).collection;

/** フィールドの名前の環境の key（_ で始まるシステムの値と結び付けにない名前はそのまま） */
const keyOf = (target: RecordsTarget, name: string): string => (name.startsWith('_') ? name : (target.fields?.[name] ?? name));

/** 名前ごとの値を key ごとの値に */
const wireValuesOf = <V>(target: RecordsTarget, values: Readonly<Record<string, V>>): Record<string, V> => Object.fromEntries(Object.entries(values).map(([name, v]) => [keyOf(target, name), v]));

/** key ごとの値を名前ごとの値に（結び付けにない key は、keepOthers でなければ除く） */
function namedValuesOf<T extends Readonly<Record<string, unknown>>>(target: RecordsTarget, values: T, keepOthers = false): T {
  const { fields } = target;
  if (fields === null) return values;
  const names = new Map(Object.entries(fields).map(([name, key]) => [key, name]));
  return Object.fromEntries(Object.entries(values).flatMap(([key, v]) => (key.startsWith('_') ? [[key, v]] : names.has(key) ? [[names.get(key)!, v]] : keepOthers ? [[key, v]] : []))) as T;
}

/** コレクションのレコードの経路の値 */
const recordsOf = (target: RecordsTarget) => ({ collection: target.collection });
const recordOf = (target: RecordsTarget, id: string) => ({ collection: target.collection, record: id });

/** 受け付けで読むレコードの値（records.intake の値） */
type RecordIntake = NonNullable<Extract<Awaited<ReturnType<AppRecordsPort['intake']>>, Readonly<{ ok: true }>>['value']>;

/** 1回の一覧の ids の件数の上限 */
const IDS_MAX = 100;

/** 一覧のクエリ（最新の版。where の _id の一覧は ids、ほかは filter[key] と filter[key][in]、範囲の条件は filter[key][gte|lte|lt]、真偽は 'true' と 'false'。ルートに書けない値は口の未対応） */
function listQueryOf(target: RecordsTarget, query: AppRecordQuery & Readonly<{ limit?: number; cursor?: string }>): string {
  if (query.q !== undefined) unsupported('records.query.q');
  if (query.range !== undefined) unsupported('records.query.range');
  const params = new URLSearchParams({ perspective: 'latest' });
  for (const [name, value] of Object.entries(query.where ?? {})) {
    const key = keyOf(target, name);
    if (key === '_id' && Array.isArray(value)) for (const v of value) params.append('ids', v);
    else if (Array.isArray(value)) for (const v of value) params.append(`filter[${key}][in]`, v);
    else if (typeof value === 'object' && value !== null) for (const [op, v] of Object.entries(value)) v === undefined || params.append(`filter[${key}][${op}]`, String(v));
    else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') params.append(`filter[${key}]`, String(value));
    else unsupported('records.query.where');
  }
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.cursor !== undefined) params.set('cursor', query.cursor);
  return `?${params}`;
}

/** 一覧の1ページ（where の値の一覧が空なら0件） */
async function pageOf(scope: AppScope, collection: string, query: AppRecordQuery & Readonly<{ limit?: number; cursor?: string }>): Promise<AppPortResult<AppRecordPage>> {
  if (Object.values(query.where ?? {}).some((v) => Array.isArray(v) && v.length === 0)) return { ok: true, value: { records: [], next: null } };
  const target = await recordsTargetOf(scope, collection);
  const res = await api(callOf(scope), 'GET', `${apiPathOf<ListCollectionRecordsData>('/v0/collections/{collection}/records', recordsOf(target))}${listQueryOf(target, query)}`);
  if (target.fields === null && (res.status === 403 || res.status === 404)) throw new Error('app_collection_undeclared');
  return resultOf(res, async (r) => {
    const { data, next_cursor } = await jsonOf<ListPage<AppRecord>>(r);
    return { records: data.map((record) => namedValuesOf(target, record)), next: next_cursor };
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

/** 書き込みの条件の線の上の形（コレクションは環境の ID、重なりの不在の項目はそのコレクションの key） */
async function wireConditionOf(scope: AppScope, when: AppWriteCondition): Promise<unknown> {
  if (Array.isArray(when)) return Promise.all(when.map((c: AppRecordAbsence | AppRecordCondition) => wireConditionOf(scope, c)));
  if (!('absent' in when)) return { ...when, collection: await collectionIdOf(scope, (when as AppRecordCondition).collection) };
  const { absent, where, overlaps, except } = when as AppRecordAbsence;
  const target = await recordsTargetOf(scope, absent);
  return { absent: target.collection, where: wireValuesOf(target, where), ...(overlaps && { overlaps: { ...overlaps, start: keyOf(target, overlaps.start), end: keyOf(target, overlaps.end) } }), ...(except !== undefined && { except }) };
}

/** 書き込みの本文（key ごとの値と、条件 _when と作成の日時 _created_at） */
const writeOf = async (scope: AppScope, target: RecordsTarget, values: Readonly<Record<string, unknown>>, when: AppWriteCondition | undefined, options: AppWriteOptions | undefined) => ({
  ...wireValuesOf(target, values),
  ...(when !== undefined && { _when: await wireConditionOf(scope, when) }),
  ...(options?.createdAt !== undefined && { _created_at: options.createdAt }),
});

const done = async (res: Response): Promise<AppPortResult<void>> => (res.ok ? { ok: true, value: undefined } : failureOf(res));

/** 口の総称のメソッドを型の引数の制約（どのコレクションの名前でも）で読んだ形 */
type AtAnyCollection<P> = { readonly [M in keyof P]: P[M] extends (...args: infer A) => infer R ? (...args: A) => R : P[M] };

/** records の口（読み取りは AppRecord。partsOf で AppServer の C の型にして渡す） */
const records = partialPort<AtAnyCollection<AppRecordsPort>>('records', {
  collectionId: collectionIdOf,
  bound: async (scope, collection) => (await collectionTargetOf(scope, collection)) !== null,
  get: async (scope, collection, id) => {
    const target = await recordsTargetOf(scope, collection);
    const res = await api(callOf(scope), 'GET', `${apiPathOf<GetCollectionRecordData>('/v0/collections/{collection}/records/{record}', recordOf(target, id))}?perspective=latest`);
    if (res.status === 404) return { ok: true, value: null };
    return resultOf(res, async (r) => namedValuesOf(target, await jsonOf<AppRecord>(r)));
  },
  list: (scope, collection, page = {}) => pageOf(scope, collection, page),
  query: (scope, collection, query) => pageOf(scope, collection, query),
  getMany: async (scope, collection, ids) => {
    const unique = [...new Set(ids)];
    const byId = new Map<string, AppRecord>();
    for (let i = 0; i < unique.length; i += IDS_MAX) {
      const chunk = unique.slice(i, i + IDS_MAX);
      const found = await collected(scope, collection, { _id: chunk }, chunk.length);
      if (!found.ok) return found;
      for (const r of found.value) byId.set(r._id, r);
    }
    return { ok: true, value: unique.flatMap((id) => byId.get(id) ?? []) };
  },
  find: async (scope, collection, values) => {
    const found = await collected(scope, collection, values, 1);
    return found.ok ? { ok: true, value: found.value[0] ?? null } : found;
  },
  create: async (scope, collection, values, when, options) => {
    const target = await recordsTargetOf(scope, collection);
    const res = await api(callOf(scope), 'POST', apiPathOf<CreateCollectionRecordData>('/v0/collections/{collection}/records', recordsOf(target)), await writeOf(scope, target, values, when, options));
    if (res.status === 204) return apiFailed(res);
    return resultOf(res, async (r) => ({ id: (await jsonOf<AppRecord>(r))._id }));
  },
  createLinked: async (scope, collection, values, linked) => {
    const target = await recordsTargetOf(scope, collection);
    const wireLinked = await Promise.all(
      linked.map(async (l) => {
        const of = await recordsTargetOf(scope, l.collection);
        return { collection: of.collection, field: keyOf(of, l.field), values: wireValuesOf(of, l.values) };
      }),
    );
    return resultOf(await api(callOf(scope), 'POST', apiPathOf<CreateCollectionRecordsLinkedData>('/v0/collections/{collection}/records:create-linked', recordsOf(target)), { values: wireValuesOf(target, values), linked: wireLinked }), jsonOf<Readonly<{ id: string; linked: readonly string[] }>>);
  },
  intake: async (scope, collection, id) => {
    const target = await recordsTargetOf(scope, collection);
    const res = await api(callOf(scope), 'GET', `${apiPathOf<GetCollectionRecordData>('/v0/collections/{collection}/records/{record}', recordOf(target, id))}?${new URLSearchParams({ perspective: 'latest', fields: '_intake' })}`);
    if (res.status === 404) return { ok: true, value: null };
    return resultOf(res, async (r) => (await jsonOf<{ _intake?: RecordIntake | null }>(r))._intake ?? null);
  },
  update: async (scope, collection, id, values, when, options) => {
    const target = await recordsTargetOf(scope, collection);
    return done(await api(callOf(scope), 'PATCH', apiPathOf<UpdateCollectionRecordData>('/v0/collections/{collection}/records/{record}', recordOf(target, id)), await writeOf(scope, target, values, when, options)));
  },
  delete: async (scope, collection, id) => done(await api(callOf(scope), 'DELETE', apiPathOf<DeleteCollectionRecordData>('/v0/collections/{collection}/records/{record}', recordOf(await recordsTargetOf(scope, collection), id)))),
  rollup: async (scope, collection, { q, by, order, where, ...rest }) => {
    if (q !== undefined) unsupported('records.rollup.q');
    const target = await recordsTargetOf(scope, collection);
    const orderKey = order === undefined ? undefined : order.startsWith('-') ? `-${keyOf(target, order.slice(1))}` : keyOf(target, order);
    const body = { ...rest, by: by.map((name) => keyOf(target, name)), ...(orderKey !== undefined && { order: orderKey }), ...(where && { where: wireValuesOf(target, where) }) };
    return resultOf(await api(callOf(scope), 'POST', apiPathOf<RollupCollectionRecordsData>('/v0/collections/{collection}/records:rollup', recordsOf(target)), body), async (r) => (await jsonOf<{ rows: readonly AggregateValues[] }>(r)).rows.map((row) => namedValuesOf(target, row, true)));
  },
  rebuild: async (scope, collection, range, rows) => {
    const target = await recordsTargetOf(scope, collection);
    return resultOf(await api(callOf(scope), 'POST', apiPathOf<RebuildCollectionRecordsData>('/v0/collections/{collection}/records:rebuild', recordsOf(target)), { range, rows: rows.map((row) => wireValuesOf(target, row)) }), async (r) => (await jsonOf<{ count: number }>(r)).count);
  },
});

/** エンドユーザーの経路の値（/v0/end-users/<ID>。主体はインストール自身） */
const endUserOf = (endUserId: string) => ({ end_user: endUserId });

/** 権利の期間の本文 */
const periodOf = ({ startsOn, endsOn }: Readonly<{ startsOn?: string; endsOn?: string | null }>) => ({ ...(startsOn !== undefined && { starts_on: startsOn }), ...(endsOn !== undefined && { ends_on: endsOn }) });

const entitlementOf = (endUserId: string, entitlementId: string) => ({ end_user: endUserId, entitlement: entitlementId });

/** 発行者の組と主体の本文（ほかの項目は送らない） */
const issuerOf = ({ issuer, audience }: AppEndUserIssuer) => ({ issuer, audience });
const identityOf = ({ subject, ...issuer }: AppEndUserIdentity) => ({ ...issuerOf(issuer), subject });

/** 一覧の全ページ */
async function allPagesOf<T>(scope: AppScope, path: string, query: Readonly<Record<string, string>> = {}): Promise<AppPortResult<readonly T[]>> {
  const rows: T[] = [];
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ ...query, ...(cursor !== null && { cursor }) });
    const res = await api(callOf(scope), 'GET', params.size ? `${path}?${params}` : path);
    if (!res.ok) return failureOf(res);
    const page = await jsonOf<ListPage<T>>(res);
    rows.push(...page.data);
    cursor = page.next_cursor ?? null;
  } while (cursor !== null);
  return { ok: true, value: rows };
}

type EndUserIdentityRow = Readonly<{ id: string; subject: string; created_at: string; end_user_id: string }>;

/** 発行者の組の確認済みの紐付けの絞り込み */
const activeIdentitiesOf = (issuer: AppEndUserIssuer) => ({ 'filter[issuer][eq]': issuer.issuer, 'filter[audience][eq]': issuer.audience, 'filter[state][eq]': 'active' });

/** 人の発行者の組の確認済みの紐付け（古い順） */
const endUserIdentitiesOf = (scope: AppScope, endUserId: string, issuer: AppEndUserIssuer) => allPagesOf<EndUserIdentityRow>(scope, apiPathOf<ListEndUserIdentitiesData>('/v0/end-users/{end_user}/identities', endUserOf(endUserId)), activeIdentitiesOf(issuer));

/** マニフェストのチャネルの種類が登録した発行者か（ほかの発行者の組は not_found で、target は発行者） */
const unregisteredOf = (scope: AppScope, { issuer }: AppEndUserIssuer): AppPortFailure | null =>
  (callOf(scope).manifest.channel_kinds ?? []).some((k) => k.identities?.some((d) => d.issuer === issuer)) ? null : { ok: false, error: 'not_found', params: { target: issuer } };

/** 登録した発行者の組だけで呼ぶ */
const registered = <T>(scope: AppScope, issuer: AppEndUserIssuer, run: () => Promise<AppPortResult<T>>): Promise<AppPortResult<T>> => {
  const refused = unregisteredOf(scope, issuer);
  return refused ? Promise.resolve(refused) : run();
};

/** 外部の ID の確認済みの紐付け（なければ null） */
const identityRowOf = async (scope: AppScope, identity: AppEndUserIdentity): Promise<AppPortResult<EndUserIdentityRow | null>> =>
  mapped(await allPagesOf<EndUserIdentityRow>(scope, apiPathOf<ListEndUserIdentitiesData>('/v0/end-users/{end_user}/identities', endUserOf('-')), activeIdentitiesOf(identity)), (rows) => rows.find((r) => r.subject === identity.subject) ?? null);

/** 本文を返さない応答（読めない人の 204）を not_found の結果にする */
const readableOf = async <T>(res: Response, read: (res: Response) => Promise<T>): Promise<AppPortResult<T>> => (res.status === 204 ? { ok: false, error: 'not_found', params: { target: 'end_user' } } : resultOf(res, read));

/** 状態ごとの操作のパス */
const STATUS_PATHS: Readonly<Record<EndUserStatus, (endUserId: string) => string>> = {
  active: (id) => apiPathOf<ActivateEndUserData>('/v0/end-users/{end_user}:activate', endUserOf(id)),
  suspended: (id) => apiPathOf<SuspendEndUserData>('/v0/end-users/{end_user}:suspend', endUserOf(id)),
  withdrawn: (id) => apiPathOf<WithdrawEndUserData>('/v0/end-users/{end_user}:withdraw', endUserOf(id)),
};

/** 人の ID の一覧の1件が条件に当たるか（POST /v0/end-users:query の ids） */
const matchesOf = async (scope: AppScope, endUserId: string, body: object): Promise<AppPortResult<boolean>> =>
  resultOf(await api(callOf(scope), 'POST', '/end-users:query', { ...body, ids: [endUserId] }), async (r) => (await jsonOf<Readonly<{ data: readonly unknown[] }>>(r)).data.length > 0);

/** ラベルの付け外し（対象は1人。changed は付け外しをしたか） */
const labelCall = async (scope: AppScope, endUserId: string, labelId: string, verb: 'attach' | 'detach'): Promise<AppPortResult<boolean>> =>
  resultOf(await api(callOf(scope), 'POST', `/labels/${encodeURIComponent(labelId)}:${verb}`, { targets: [{ kind: 'end_user', id: endUserId }] }), async (r) => (await jsonOf<Readonly<{ targets: readonly Readonly<{ changed: boolean }>[] }>>(r)).targets[0]?.changed ?? false);

/** エンドユーザーの口（セグメントの条件は項目の名前を変えずに送る。絞り込みのキーは項目の ID かキー） */
const endUsers: AppEndUsersPort = {
  setStatus: async (scope, endUserId, status) => {
    const looked = await resultOf(await api(callOf(scope), 'GET', apiPathOf<GetEndUserData>('/v0/end-users/{end_user}', endUserOf(endUserId))), jsonOf<Readonly<{ end_user: Readonly<{ status: EndUserStatus; version: number }> }>>);
    if (!looked.ok) return looked;
    const { end_user: current } = looked.value;
    if (current.status === status) return { ok: true, value: undefined };
    return done(await api(callOf(scope), 'POST', STATUS_PATHS[status](endUserId), { version: current.version }));
  },
  erase: async (scope, endUserId) => resultOf(await api(callOf(scope), 'POST', apiPathOf<EraseEndUserData>('/v0/end-users/{end_user}:erase', endUserOf(endUserId)), { confirm: endUserId }), jsonOf<EndUserErasure>),
  ensure: (scope, identity, entry) => registered(scope, identity, async () =>
    resultOf(await api(callOf(scope), 'POST', '/end-users:ensure', { ...identityOf(identity), ...(entry && { entry: wireKeysOf(entry) }) }), async (r) => ({ endUserId: (await jsonOf<Readonly<{ id: string }>>(r)).id, created: r.status === 201 }))),
  setLinkProfile: (scope, identity, profile) => registered(scope, identity, async () => {
    const found = await identityRowOf(scope, identity);
    if (!found.ok) return found;
    if (found.value === null) return { ok: false, error: 'not_found', params: { target: 'end_user' } };
    return done(await api(callOf(scope), 'PATCH', apiPathOf<UpdateEndUserIdentityData>('/v0/end-users/{end_user}/identities/{identity}', { end_user: found.value.end_user_id, identity: found.value.id }), { profile: { name: profile.name, picture: profile.picture } }));
  }),
  noteLink: async (scope, endUserId, entry) => done(await api(callOf(scope), 'POST', apiPathOf<CreateEndUserEntryChangeData>('/v0/end-users/{end_user}/entry-changes', endUserOf(endUserId)), wireKeysOf(entry))),
  findBySubject: (scope, identity) => registered(scope, identity, async () => mapped(await identityRowOf(scope, identity), (row) => row?.end_user_id ?? null)),
  subjectOf: (scope, endUserId, issuer) => registered(scope, issuer, async () => mapped(await endUserIdentitiesOf(scope, endUserId, issuer), (rows) => rows[0]?.subject ?? null)),
  holdersOf: (scope, issuer) => registered(scope, issuer, async () => mapped(await allPagesOf<EndUserIdentityRow>(scope, apiPathOf<ListEndUserIdentitiesData>('/v0/end-users/{end_user}/identities', endUserOf('-')), activeIdentitiesOf(issuer)), (rows) => [...new Set(rows.map((r) => r.end_user_id))])),
  linkedAt: (scope, endUserId, issuer) => registered(scope, issuer, async () => mapped(await endUserIdentitiesOf(scope, endUserId, issuer), (rows) => rows[0]?.created_at ?? null)),
  issueEmailConfirmation: async (scope, source) => resultOf(await api(callOf(scope), 'POST', '/email-confirmations:issue', wireKeysOf(source)), async (r) => codeKeysOf(await fieldOf('confirmation')(r)) as AppEmailConfirmation | null),
  confirmEmail: async (scope, reply) => resultOf(await api(callOf(scope), 'POST', `/email-confirmations/${encodeURIComponent(reply.code)}:confirm`, { address: reply.address }), jsonOf<Readonly<{ confirmed: boolean }>>),
  recordConsent: async (scope, endUserId, { channelId, ...consent }) => done(await api(callOf(scope), 'POST', apiPathOf<CreateEndUserConsentData>('/v0/end-users/{end_user}/consents', endUserOf(endUserId)), { channel: channelId, ...consent, method: 'opt_in' })),
  setChannelBlock: async (scope, endUserId, channelId, blocked) => done(await api(callOf(scope), 'PATCH', apiPathOf<UpdateEndUserChannelData>('/v0/end-users/{end_user}/channels/{channel}', { end_user: endUserId, channel: channelId }), { blocked })),
  attachLabel: async (scope, endUserId, labelId) => mapped(await labelCall(scope, endUserId, labelId, 'attach'), (attached) => ({ attached })),
  detachLabel: async (scope, endUserId, labelId) => mapped(await labelCall(scope, endUserId, labelId, 'detach'), (detached) => ({ detached })),
  segmentPeople: async (scope, segmentId, { after, limit }) =>
    resultOf(await api(callOf(scope), 'POST', '/end-users:query', { segment_id: segmentId, limit, ...(after !== null && { cursor: after }) }), async (r) => {
      const { data, next_cursor } = await jsonOf<ListPage<Readonly<{ id: string }>>>(r);
      return { ids: data.map((p) => p.id), next: next_cursor };
    }),
  segmentCount: async (scope, segmentId) => resultOf(await api(callOf(scope), 'POST', '/end-users:count', { segment_id: segmentId }), fieldOf<number>('count')),
  segmentMatch: (scope, segmentId, endUserId) => matchesOf(scope, endUserId, { segment_id: segmentId }),
  conditionMatch: (scope, condition, endUserId) => matchesOf(scope, endUserId, { condition }),
  entitlements: (scope, endUserId) => allPagesOf<EndUserEntitlementView>(scope, apiPathOf<ListEndUserEntitlementsData>('/v0/end-users/{end_user}/entitlements', endUserOf(endUserId))),
  grantEntitlement: async (scope, endUserId, { targetCollection, targetId, key, ...period }) =>
    readableOf(await api(callOf(scope), 'POST', apiPathOf<CreateEndUserEntitlementData>('/v0/end-users/{end_user}/entitlements', endUserOf(endUserId)), { target_id: targetId, ...(targetCollection !== undefined && { target_collection: targetCollection }), ...periodOf(period), ...(key !== undefined && { key }) }), jsonOf<EndUserEntitlementView>),
  changeEntitlement: async (scope, endUserId, entitlementId, { version, ...period }) => readableOf(await api(callOf(scope), 'PATCH', apiPathOf<UpdateEndUserEntitlementData>('/v0/end-users/{end_user}/entitlements/{entitlement}', entitlementOf(endUserId, entitlementId)), { ...periodOf(period), version }), jsonOf<EndUserEntitlementView>),
  endEntitlement: async (scope, endUserId, entitlementId) => readableOf(await api(callOf(scope), 'POST', apiPathOf<EndEndUserEntitlementData>('/v0/end-users/{end_user}/entitlements/{entitlement}:end', entitlementOf(endUserId, entitlementId))), jsonOf<EndUserEntitlementView>),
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

type PaymentPage = Readonly<{ url: string; pass: string; expires_at: string }>;

/** 決済の画面の応答の移動 */
const navigationOf = async (res: Response): Promise<PaymentNavigation> => {
  const { url, pass, expires_at } = await jsonOf<PaymentPage>(res);
  return { url, pass, expiresAt: expires_at };
};

/** 本人の決済の代理の操作（本人のない scope は同梱と同じく forbidden） */
const asEndUser = <T>(scope: AppScope, run: (endUserId: string) => Promise<AppPortResult<T>>): Promise<AppPortResult<T>> => {
  const { endUser } = callOf(scope);
  return endUser === null ? Promise.resolve({ ok: false, error: 'forbidden', params: { target: 'end_user' } }) : run(endUser);
};

type PaymentRecordRow = Readonly<{ id: string; offer_id: string; offer_name: string; kind: AccountPayment['kind']; amount: number; currency: AccountPayment['currency']; tax_category: AccountPayment['taxCategory']; refunded: number; paid_at: string; entitlement_id: string | null }>;

/** 本人の購入の状態（購読、支払い、買い切りの権利の期間。active は導入先のタイムゾーンの今日に効いているか） */
async function paymentAccountOf(scope: AppScope, endUserId: string): Promise<AppPortResult<PaymentAccount>> {
  const [subscriptions, payments, entitlements, project] = await Promise.all([
    allPagesOf<unknown>(scope, apiPathOf<ListEndUserSubscriptionsData>('/v0/end-users/{end_user}/subscriptions', endUserOf(endUserId))),
    allPagesOf<PaymentRecordRow>(scope, '/payment-records', { 'filter[end_user_id][eq]': endUserId }),
    allPagesOf<EndUserEntitlementView>(scope, apiPathOf<ListEndUserEntitlementsData>('/v0/end-users/{end_user}/entitlements', endUserOf(endUserId))),
    projectOf(callOf(scope)),
  ]);
  if (!subscriptions.ok) return subscriptions;
  if (!payments.ok) return payments;
  if (!entitlements.ok) return entitlements;
  const today = Temporal.Now.plainDateISO(project.time_zone).toString();
  const byId = new Map(entitlements.value.map((e) => [e.id, e]));
  const entitlementOf = (id: string | null): AccountPayment['entitlement'] => {
    const e = id === null ? undefined : byId.get(id);
    return e ? { startsOn: e.starts_on, endsOn: e.ends_on, active: e.starts_on <= today && (e.ends_on === null || today <= e.ends_on) } : null;
  };
  return {
    ok: true,
    value: {
      subscriptions: (subscriptions.value as readonly Readonly<Record<string, unknown>>[]).map(({ created_at: _, ...s }) => codeKeysOf(s) as AccountSubscription),
      payments: payments.value.map((p) => ({ id: p.id, offerId: p.offer_id, offerName: p.offer_name, kind: p.kind, amount: p.amount, currency: p.currency, taxCategory: p.tax_category, refunded: p.refunded, paidAt: p.paid_at, entitlement: entitlementOf(p.entitlement_id) })),
    },
  };
}

const payments = partialPort<AppPaymentsPort>('payments', {
  reflectSubscription: (scope, reflection) => portCall(scope, PAYMENT_PORT, 'POST', '/app/payments/subscriptions:record', reflection),
  reflectPayment: (scope, reflection) => portCall(scope, PAYMENT_PORT, 'POST', '/app/payments/charges:record', reflection),
  platformFee: async (scope) => mapped(await portCall(scope, PAYMENT_PORT, 'GET', '/platform-fee'), (terms) => codeKeysOf(terms) as PlatformFeeTerms),
  offers: async (scope, { price, target } = {}) => {
    const filter = { ...(price !== undefined && { 'filter[price_id][eq]': price }), ...(target && { 'filter[target_collection][eq]': target.collection, 'filter[target_id][eq]': target.record }) };
    return mapped(await allPagesOf<unknown>(scope, '/offers', filter), (rows) => codeKeysOf(rows) as readonly SaleOffer[]);
  },
  account: (scope) => asEndUser(scope, (id) => paymentAccountOf(scope, id)),
  checkout: (scope, request, options) => asEndUser(scope, async (id) => resultOf(await api(callOf(scope), 'POST', '/payments:checkout', wireKeysOf({ endUserId: id, ...request }), options?.idempotencyKey), navigationOf)),
  confirm: (scope, checkoutRef) => asEndUser(scope, (id) => purchaseOf<Readonly<{ state: PaymentConfirmState }>>(scope, 'POST', '/payments:confirm', { endUserId: id, checkoutRef })),
  portal: (scope, returnUrl) => asEndUser(scope, async (id) => resultOf(await api(callOf(scope), 'POST', '/payments:open-portal', wireKeysOf({ endUserId: id, returnUrl })), navigationOf)),
  changeSubscription: (scope, change, options) => asEndUser(scope, (id) => purchaseOf<Readonly<{ timing: SubscriptionChangeTiming }>>(scope, 'POST', '/payments:switch-plan', { endUserId: id, ...change }, options?.idempotencyKey)),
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
  claim: async (scope, domain) => resultOf(await mailDeclaredOr(await api(callOf(scope), 'POST', '/app/mail/domains', { domain })), jsonOf<AppMailDomain>),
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
const CHANNEL_TARGETS: readonly unknown[] = SecretOwnerKindSchema.enum;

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

/** 公開の API のチャネル（結んだチャネルは全部の項目、結んでいないつながりの入口のあるチャネルは公開の項目だけ） */
type ChannelRow = Readonly<{ id: string; kind: string; kind_label: string; name: string; follow: Readonly<{ label: string; url: string; identifiable: boolean }> | null }> &
  Partial<Readonly<{ capabilities: AppChannel['capabilities']; address: AppChannel['address']; is_default: boolean; settings: AppChannel['settings']; external_keys: AppChannel['externalKeys']; external_states: Readonly<Record<string, Readonly<{ attention: string | null; deadline: string | null; observed_at: string; usable: boolean }>>>; secrets: readonly Readonly<{ key: string; configured: boolean }>[]; inbound_urls: Readonly<Record<string, string>>; last_received_at: string | null }>>;

/** 結んだチャネルの行（公開の項目だけの行は結んでいない） */
type BoundChannelRow = ChannelRow & Required<Pick<ChannelRow, 'capabilities' | 'secrets' | 'inbound_urls'>>;
const isBound = (row: ChannelRow): row is BoundChannelRow => row.capabilities !== undefined;

/** プロジェクトのチャネル（拒否は例外） */
async function channelRowsOf(scope: AppScope): Promise<readonly ChannelRow[]> {
  const rows = await allPagesOf<ChannelRow>(scope, '/channels');
  if (!rows.ok) throw Object.assign(new Error('app_port_refused'), { code: rows.error });
  return rows.value;
}

const boundChannelsOf = async (scope: AppScope): Promise<readonly BoundChannelRow[]> => (await channelRowsOf(scope)).filter(isBound);

/** 結んだチャネル（なければ null） */
async function boundChannelOf(scope: AppScope, channelId: string): Promise<BoundChannelRow | null> {
  const res = await api(callOf(scope), 'GET', `/channels/${encodeURIComponent(channelId)}`);
  if (res.status === 404) return null;
  if (!res.ok) return apiFailed(res);
  const row = await jsonOf<ChannelRow>(res);
  return isBound(row) ? row : null;
}

/** アプリが読むチャネルの形 */
const appChannelOf = (row: BoundChannelRow): AppChannel => ({
  id: row.id,
  kind: row.kind,
  name: row.name,
  capabilities: row.capabilities,
  address: row.address ?? null,
  isDefault: row.is_default ?? false,
  settings: row.settings ?? {},
  externalKeys: row.external_keys ?? {},
  externalStates: Object.fromEntries(Object.entries(row.external_states ?? {}).map(([mode, { observed_at, ...state }]) => [mode, { ...state, observedAt: observed_at }])),
});

/** マニフェストのチャネルの種類が宣言した値の名前（秘密値のキーか受信の name。宣言のない名前は app_channel_undeclared） */
function channelDeclaredName(scope: AppScope, part: 'secrets' | 'inbound', name: string): void {
  const kinds = callOf(scope).manifest.channel_kinds ?? [];
  const declared = kinds.some((k) => (part === 'secrets' ? k.secrets?.some((d) => d.key === name) : k.inbound?.some((d) => d.name === name)));
  if (!declared) throw Object.assign(new Error('app_channel_undeclared'), { target: name });
}

/** 結んだチャネルの不在（target は channel） */
const NO_CHANNEL = { ok: false, error: 'not_found', params: { target: 'channel' } } as const;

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
  list: async (scope) => (await boundChannelsOf(scope)).map(appChannelOf),
  get: async (scope, channelId) => {
    const row = await boundChannelOf(scope, channelId);
    return row && appChannelOf(row);
  },
  verifyHmac: async (scope, channelId, key, { body, ...check }) => {
    const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body;
    return channelCall(scope, 'verified', 'POST', channelPath(channelId, ':verify'), { key, check: { ...check, body: await base64Of(new Blob([bytes as Uint8Array<ArrayBuffer>])) } });
  },
  configured: async (scope, channelId, key) => {
    channelDeclaredName(scope, 'secrets', key);
    const row = await boundChannelOf(scope, channelId);
    if (!row) return NO_CHANNEL;
    const secret = row.secrets.find((d) => d.key === key);
    if (!secret) throw Object.assign(new Error('app_channel_undeclared'), { target: key });
    return { ok: true, value: secret.configured };
  },
  configuredOf: async (scope, key) => {
    channelDeclaredName(scope, 'secrets', key);
    const rows = await boundChannelsOf(scope);
    return { ok: true, value: Object.fromEntries(rows.flatMap((r) => r.secrets.filter((d) => d.key === key).map((d) => [r.id, d.configured]))) };
  },
  egress: (scope, channelId, input, init) => egressCall(scope, 'channel', input, init, { channelId }),
  connectionEgress: (scope, { connectionId, channelKind }, input, init) => egressCall(scope, 'connection', input, init, { connectionId, channelKind }),
  inboundUrl: async (scope, channelId, name) => {
    channelDeclaredName(scope, 'inbound', name);
    const row = await boundChannelOf(scope, channelId);
    return row ? { ok: true, value: row.inbound_urls[name] ?? null } : NO_CHANNEL;
  },
  inboundUrlsOf: async (scope, name) => {
    channelDeclaredName(scope, 'inbound', name);
    const rows = await boundChannelsOf(scope);
    const urls = Object.fromEntries(rows.flatMap((r) => (r.inbound_urls[name] === undefined ? [] : [[r.id, r.inbound_urls[name]]])));
    const based = rows.some((r) => Object.keys(r.inbound_urls).length > 0);
    return { ok: true, value: Object.keys(urls).length || based || !rows.length ? urls : null };
  },
  lastReceivedOf: async (scope) => ({ ok: true, value: Object.fromEntries((await boundChannelsOf(scope)).flatMap((r) => (r.last_received_at ? [[r.id, r.last_received_at]] : []))) }),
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

/** つながりの URL を持つプロジェクトのチャネル */
const channelFollowsOf = async (scope: AppScope): Promise<readonly AppChannelFollow[]> =>
  (await channelRowsOf(scope)).flatMap(({ id, kind, kind_label, name, follow }) => (follow ? [{ id, kind, kindLabel: kind_label, name, followLabel: follow.label, url: follow.url, identifiable: follow.identifiable }] : []));

type SiteRow = Readonly<{ id: string; name: string; default?: boolean; provider: string | null; origin: string | null }>;

/** 公開のオリジンを持つプロジェクトのサイト（既定のサイトが先） */
async function siteOriginsOf(scope: AppScope): Promise<readonly AppSiteOrigin[]> {
  const rows = await allPagesOf<SiteRow>(scope, '/sites');
  if (!rows.ok) throw Object.assign(new Error('app_port_refused'), { code: rows.error });
  const sites = rows.value.flatMap((s) => (s.origin === null ? [] : [{ site: s, origin: s.origin }]));
  return sites.toSorted((a, b) => Number(b.site.default === true) - Number(a.site.default === true)).map(({ site, origin }) => ({ id: site.id, name: site.name, origin, hosted: site.provider === 'tunasand' }));
}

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
  deleteEvent: async (scope, channel, key) => (await portResult<Readonly<{ data: readonly Awaited<ReturnType<AppCalendarPort['deleteEvent']>>[] }>>(scope, CALENDAR_PORT, 'POST', '/app/calendar/events:batch-delete', { channel, keys: [key] })).data[0]!,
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

/** 出来事の照合（/events:check。照らすのは種類、対象、相手の人、data） */
const checkEvent = async <T>(scope: AppScope, { type, subject, end_user, data }: AppHeldEvent, query: Readonly<{ where?: Parameters<AppEventsPort['holds']>[2]; times?: true }>): Promise<T> => {
  const res = await api(callOf(scope), 'POST', '/events:check', { event: { type, subject, end_user, data }, ...query });
  if (res.status === 404) return { holds: false, times: null } as T;
  return res.ok ? jsonOf<T>(res) : apiFailed(res);
};

const events: AppEventsPort = {
  holds: async (scope, event, where) => (await checkEvent<{ holds: boolean }>(scope, event, where ? { where } : {})).holds,
  times: async (scope, event) => (await checkEvent<{ times: Readonly<Record<string, string | null>> | null }>(scope, event, { times: true })).times,
};

/** ファイルを指すレコードの項目（コレクションは環境の ID、項目は key） */
async function fileHolderOf(scope: AppScope, { collection, record, field }: Readonly<{ collection: string; record: string; field: string }>): Promise<Readonly<{ target: RecordsTarget; query: Readonly<{ collection: string; record: string; field: string }> }>> {
  const target = await recordsTargetOf(scope, collection);
  if (target.fields !== null && !Object.hasOwn(target.fields, field)) throw new Error('app_collection_undeclared');
  return { target, query: { collection: target.collection, record, field: keyOf(target, field) } };
}

/** 項目の値の指すファイルの ID（ファイルの参照か ID の文字列。空は null） */
const fileIdOf = (value: unknown): string | null => (typeof value === 'string' ? value : typeof value === 'object' && value !== null && typeof (value as { id?: unknown }).id === 'string' ? (value as { id: string }).id : null);

const files = partialPort<AppFilesPort>('files', {
  read: async (scope, holder) => {
    const { target, query } = await fileHolderOf(scope, holder);
    const found = await api(callOf(scope), 'GET', `${apiPathOf<GetCollectionRecordData>('/v0/collections/{collection}/records/{record}', recordOf(target, query.record))}?${new URLSearchParams({ perspective: 'latest', fields: query.field })}`);
    if (found.status === 404) return { ok: true, value: null };
    if (!found.ok) return failureOf(found);
    const file = fileIdOf((await jsonOf<AppRecord>(found))[query.field]);
    if (file === null) return { ok: true, value: null };
    const res = await api(callOf(scope), 'GET', `/files/${encodeURIComponent(file)}/content?${new URLSearchParams(query)}`);
    return resultOf(res, async (r) => (r.status === 204 ? null : r.blob()));
  },
  sign: async (scope, { file, ...holder }, options) => {
    const { query } = await fileHolderOf(scope, holder);
    const res = await api(callOf(scope), 'POST', `/files/${encodeURIComponent(file)}:sign`, { ...query, ...(options?.expiresInSec !== undefined && { expires_in_sec: options.expiresInSec }) });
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

/** 配信するコレクション（スラッグか ID）のレコードのスラッグの id（配信の一覧の filter[_slug][in]。配信しないコレクションは null） */
async function resolveSlugsOf(scope: AppScope, collection: string, slugs: readonly string[]): Promise<ResolvedSlugs | null> {
  const id = COLLECTION_ID.test(collection) ? collection : (await schemaOf(callOf(scope))).schema.collections.find((c) => c.slug === collection)?.id;
  if (id === undefined) return null;
  const ids: Record<string, string> = {};
  const unique = [...new Set(slugs)];
  const chunks = unique.length ? Array.from({ length: Math.ceil(unique.length / IDS_MAX) }, (_, i) => unique.slice(i * IDS_MAX, (i + 1) * IDS_MAX)) : [[]];
  for (const chunk of chunks) {
    const query = new URLSearchParams([...chunk.map((slug) => ['filter[_slug][in]', slug]), ['perspective', 'latest'], ['fields', '_id,_slug'], ['limit', String(PAGE_MAX)]]);
    const res = await api(callOf(scope), 'GET', `/collections/${encodeURIComponent(id)}/records?${query}`);
    if (res.status === 403 || res.status === 404) return null;
    if (!res.ok) return apiFailed(res);
    for (const r of (await jsonOf<ListPage<AppRecord>>(res)).data) if (typeof r._slug === 'string' && chunk.includes(r._slug)) ids[r._slug] = r._id;
  }
  return { collection: id, ids };
}

/** 通知（対応するまで残る通知は要対応の項目、ほかは受信箱。対象のコレクションは環境の ID） */
const notify: AppNotifyPort = async (scope, { standing, target, ...notice }) => {
  const body = { ...notice, target: { ...target, collection: await collectionIdOf(scope, target.collection) } };
  return resultOf(await api(callOf(scope), 'POST', standing ? '/action-items' : '/inbox-items', body), async (r) => (await jsonOf<{ data: readonly AppNotifyResult[] }>(r)).data);
};

const resolveNotices: AppResolveNoticesPort = async (scope, request) => resultOf(await api(callOf(scope), 'POST', '/action-items:batch-resolve', request), async (r) => (await jsonOf<{ resolved: number }>(r)).resolved);

type ProjectBody = Readonly<{ id: string; name: string; time_zone: string; week_start: AppSetupContext<unknown>['site']['weekStart']; country: AppRegion['country']; currency: AppRegion['currency'] }>;

async function projectOf(call: Call): Promise<ProjectBody> {
  const res = await api(call, 'GET', '/settings/general');
  if (!res.ok) return apiFailed(res);
  return jsonOf<ProjectBody>(res);
}

async function siteOf(call: Call): Promise<AppSetupContext<unknown>['site']> {
  const { id, name, time_zone, week_start } = await projectOf(call);
  return { id, name, timeZone: time_zone, weekStart: week_start };
}

type OrganizationBody = Readonly<{ id: string; name: string; business: Readonly<{ business_name: string; representative: string; address: string | null; phone: string | null; email: string; extra_fees: string | null; contact_on_request: boolean; disclosure_url: string | null; tax_status: PublicBusinessProfile['taxStatus']; tax_registration_number: string | null }> | null }>;

/** 組織（GET /organization。持ち主のメールアドレスはホスティングのコードに渡さないので contactEmail は null） */
async function organizationOf(scope: AppScope): Promise<AppOrganization> {
  const res = await api(callOf(scope), 'GET', '/organization');
  if (!res.ok) return apiFailed(res);
  const { id, name, business: b } = await jsonOf<OrganizationBody>(res);
  const business = b && { businessName: b.business_name, representative: b.representative, address: b.address, phone: b.phone, email: b.email, extraFees: b.extra_fees, contactOnRequest: b.contact_on_request, disclosureUrl: b.disclosure_url, taxStatus: b.tax_status, taxRegistrationNumber: b.tax_registration_number };
  return { id, name, contactEmail: null, business };
}

/** 今のコンテンツスキーマのうち、インストールが読めるコレクションと、スキーマから決まる事実（get_schema の応答の schema と resolved_collections） */
async function schemaOf(call: Call): Promise<ReadableSchema> {
  const res = await api(call, 'GET', '/schema');
  if (!res.ok) return apiFailed(res);
  const { schema, resolved_collections } = await jsonOf<{ schema: CollectionSchema; resolved_collections: Readonly<Record<string, ResolvedCollection>> }>(res);
  return { schema, resolved_collections };
}

const readableSchemaOf = (scope: AppScope): Promise<ReadableSchema> => schemaOf(callOf(scope));

async function regionOf(scope: AppScope): Promise<AppRegion> {
  const { country, currency, time_zone } = await projectOf(callOf(scope));
  return { country, currency, timeZone: time_zone };
}

/** 組み立てで扱うサーバー（設定値の型 S のほかは広げた型） */
type Server<S = unknown> = AppServer<AppDefinition<S>>;

async function settingsOf<S>(server: Server<S>, call: Call): Promise<S> {
  const res = await api(call, 'GET', '/app');
  if (!res.ok) return apiFailed(res);
  return server.app.settings.parse((await jsonOf<{ settings: Readonly<Record<string, unknown>> }>(res)).settings);
}

/** 組み立ての時点の値（schema はインストールが読めるコレクションのスキーマとスキーマから決まる事実） */
type SetupValues<S> = AppSetupContext<S> & Readonly<{ schema: ReadableSchema }>;
/** 組み立ての時点の値のうち、引いたもの */
type Setup<S> = Partial<SetupValues<S>>;
/** 組み立てで読んだ値 */
type SetupReads = Record<keyof SetupValues<unknown>, boolean>;

const SETUP_KEYS: readonly (keyof SetupReads)[] = ['site', 'settings', 'schema'];

const SETUP_UNREAD = new Error('code_setup_unread');

/** 組み立ての時点の値の既定（宣言と処理の名前の確かめだけに使う） */
const SETUP_DEFAULTS = <S>(server: Server<S>): SetupValues<S> => ({ site: { id: '', name: '', timeZone: 'Asia/Tokyo', weekStart: 0 }, settings: server.app.settings.parse({}), schema: { schema: { collections: [] }, resolved_collections: {} } });

const PARTS: readonly (keyof AppServerParts)[] = ['saveChecks', 'routes', 'deliveryRoutes', 'sitePages', 'jobs', 'on', 'provides', 'mailTransport', 'inbound', 'inboundMail', 'rules', 'publishChecks', 'recordListValues', 'draftCollections', 'indicators', 'aggregates', 'onSchedule', 'preview'];

/** 予定の時刻（schedule.wakeAt）に onSchedule を呼ぶ種類 schedule の名前（コアの APP_WAKE_SCHEDULE。定期の処理の名前の形の外） */
const APP_WAKE_SCHEDULE = '@wake';

/** ホスティングするアプリのコードが on で AppEvent の形（HostedAppEvent）で受ける種類（コアの受け手 apps.on が配る種類） */
const HOSTED_EVENT_SHAPES: readonly AppEventName[] = ['form.submitted', 'end_user.created', 'end_user.status_changed', 'end_user.deleted', 'end_user.merged', 'end_user.email_confirmation_requested', 'import.completed', 'label.attached', 'label.detached', 'activity.occurred', 'activity.rescheduled', 'activity.retracted', 'message.received', 'message.media_ready', 'calendar.event_changed', 'calendar.channel_state_changed', 'search.channel_state_changed', 'transcription.completed', 'image_generation.completed', 'speech_synthesis.completed', 'payment.recorded'];

/** on で組んだ出来事（コアの受け手 hosted-app.on と apps.on が配る種類） */
const EVENTS: readonly string[] = ['record.saved', 'entitlement.saved', ...HOSTED_EVENT_SHAPES];

/** 組み立ての結果（部品と、宣言に結んだ経路と定期の処理） */
type Assembled = Readonly<{
  parts: AppServerParts;
  routes: readonly BoundRoute<AppContext>[];
  deliveryRoutes: readonly BoundRoute<AppDeliveryContext>[];
  runs: readonly ScheduledRun[];
  saveChecks: readonly Readonly<{ collection: string; check: SaveCheck }>[];
}>;

/** 組み立ての結果（組んでいない部品、宣言と処理の名前の過不足があれば例外。引いていない組み立ての時点の値を読むと、reads に印を付けて SETUP_UNREAD を投げる） */
function partsOf<S>(server: Server<S>, setup: Setup<S>, reads: SetupReads): Assembled {
  const read = <K extends keyof SetupReads>(key: K): SetupValues<S>[K] => {
    if (key in setup) return setup[key] as SetupValues<S>[K];
    reads[key] = true;
    throw SETUP_UNREAD;
  };
  const context: Partial<AppServerContext<AppDefinition<S>>> = {
    // サーバーはレコードを record_values_schema の形で返し、定義のコレクションの型はその文書から生成した型
    records: records as AppRecordsPort,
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
    channelFollows: channelFollowsOf,
    siteOrigins: siteOriginsOf,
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
  const parts = server.create(partialPort<AppServerContext<AppDefinition<S>>>('context', context));
  const other = Object.keys(parts).find((k) => !PARTS.includes(k as keyof AppServerParts)) ?? Object.keys(parts.on ?? {}).filter((k) => !EVENTS.includes(k)).map((k) => `on.${k}`)[0];
  if (other !== undefined) throw Object.assign(new Error('code_part_unsupported'), { part: other });
  return assembledOf(server.app, parts);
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

/** 手順をその場で進める（集計の作り直しの手順。定期の呼び出しの中で終える） */
const directStep: AppStep = { do: (_name, run) => run(), sleep: (_name, ms) => new Promise((resolve) => setTimeout(resolve, ms)) };

/** 定期で流す処理（マニフェストの schedules の名前ごと。一度だけの移行の処理は流さない。集計は直近の作り直しを流す） */
type ScheduledRun = Readonly<{ name: string; run: (scope: AppScope) => Promise<unknown> }>;

/** 公開の前の検査で、段とコレクションが合う規則の問題（コレクションはインストールが読めるスキーマの定義と、その resolved_collections） */
async function ruleProblemsOf(scope: AppScope, parts: AppServerParts, input: PublishCheckRequest): Promise<readonly Problem[]> {
  const ruleSets = Object.entries(parts.rules ?? {});
  const targets = await Promise.all(ruleSets.map(async ([collection]) => (COLLECTION_ID.test(collection) ? collection : (await collectionTargetOf(scope, collection))?.collection)));
  const ruled = ruleSets.flatMap(([, rules], i) => (targets[i] === input.collection.id ? rules.filter((r) => r.stages.includes(input.stage)) : []));
  const provided = Object.entries(parts.publishChecks ?? {}).flatMap(([id, check]) => (check.stages.includes(input.stage) ? [{ id, ...check }] : []));
  if (!ruled.length && !provided.length) return [];
  const readable = await readableSchemaOf(scope);
  const collection = readable.schema.collections.find((c) => c.id === input.collection.id);
  const resolved = readable.resolved_collections[input.collection.id];
  if (!collection || !resolved) return [];
  const matching = [...ruled, ...provided.filter((r) => collection.publish_checks?.includes(r.id))];
  const ctx = { scope, id: input.record?.id ?? '', row: input.values as AppRow, collection, resolved };
  return (await Promise.all(matching.map((r) => r.check(ctx)))).flat();
}

/** 保存の前の検査の答え（呼び出しのコレクションに当たる検査を、本体の検査の済んだ値で呼ぶ。答えの values は検査が変えた項目だけ） */
async function saveCheckAnswerOf(scope: AppScope, checks: Assembled['saveChecks'], input: SaveCheckRequest): Promise<AppCheckAnswer> {
  for (const { collection, check } of checks) {
    if ((await collectionIdOf(scope, collection)) !== input.collection.id) continue;
    const result = await check({ scope, values: input.values, id: input.record?.id ?? null, imported: input.imported === true });
    if ('problems' in result) return { issues: result.problems, values: null };
    const changed = Object.entries(result.values).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(input.values[k]));
    return { issues: [], values: changed.length ? Object.fromEntries(changed) : null };
  }
  return { issues: [], values: null };
}

/** 検査の答え（save_check は saveChecks、publish_check は規則と提供する公開の前の検査の問題） */
async function checkAnswerOf({ parts, saveChecks }: Assembled, scope: AppScope, call: Readonly<{ name: CheckHook; input: SaveCheckRequest | PublishCheckRequest }>): Promise<AppCheckAnswer> {
  if (call.input.hook === 'save_check') {
    if (!saveChecks.length) throw new Error('code_trigger_unregistered');
    return saveCheckAnswerOf(scope, saveChecks, call.input);
  }
  if (!parts.rules && !parts.publishChecks) throw new Error('code_trigger_unregistered');
  return { issues: await ruleProblemsOf(scope, parts, call.input), values: null };
}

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
    const at = utcTextOf(v);
    return plainDateOf(date) !== null && v.slice(10, 19) === 'T00:00:00' && at ? { date, at } : null;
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

/** 処理に渡す入力（区間の値と、宣言の zod で検査した query と本文） */
type RouteInputValues = Readonly<{ params: Readonly<Record<string, string>>; query: unknown; body: unknown }>;

/** 宣言に結んだ経路（path は宣言のパス、input は宣言の入力の読み方。宣言のない経路の行は入力を持たない） */
type BoundRoute<Ctx> = Readonly<{ method: string; path: `/${string}`; input: RouteInputReader | null; handle: (request: Request, ctx: Ctx & RouteInputValues) => Promise<Response> }>;

/** query の値の読み方（宣言の JSON Schema の型） */
type QueryValueKind = 'number' | 'boolean' | 'text';
type QueryKey = Readonly<{ many: boolean; kind: QueryValueKind }>;

const queryValueKindOf = (schema: unknown): QueryValueKind => {
  const type = (schema as { type?: unknown } | undefined)?.type;
  return type === 'integer' || type === 'number' ? 'number' : type === 'boolean' ? 'boolean' : 'text';
};

/** 宣言の query の JSON Schema の項目ごとの読み方（array は繰り返しの値で、型は items の型） */
function queryKeysOf(query: NonNullable<AppRouteRequest['query']>): Readonly<Record<string, QueryKey>> {
  const properties = (inputSchemaOf(query).properties ?? {}) as Readonly<Record<string, { type?: unknown; items?: unknown }>>;
  return Object.fromEntries(Object.entries(properties).map(([key, p]) => [key, p.type === 'array' ? { many: true, kind: queryValueKindOf(p.items) } : { many: false, kind: queryValueKindOf(p) }]));
}

/** query の1つの値（数と真偽の形でない値は文字列のまま、宣言の検査で落ちる） */
function queryValueOf(kind: QueryValueKind, text: string): unknown {
  if (kind === 'number') return text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : text;
  if (kind === 'boolean') return text === 'true' ? true : text === 'false' ? false : text;
  return text;
}

/** 要求の query の値（宣言にない名前は1つ目の値の文字列） */
function queryValuesOf(params: URLSearchParams, keys: Readonly<Record<string, QueryKey>>): Readonly<Record<string, unknown>> {
  return Object.fromEntries(
    [...new Set(params.keys())].map((name) => {
      const key = keys[name] ?? { many: false, kind: 'text' };
      return [name, key.many ? params.getAll(name).map((v) => queryValueOf(key.kind, v)) : queryValueOf(key.kind, params.get(name)!)];
    }),
  );
}

/** 宣言の入力を要求から読んで検査する（誤りは invalid_input の応答） */
type RouteInputReader = (request: Request) => Promise<Omit<RouteInputValues, 'params'> | Response>;

/** 宣言の入力の読み方（query は JSON Schema の型で読み、本文は JSON。どちらも zod で検査した値。要求の本文は処理が読めるように残す） */
export function routeInputReaderOf(declared: AppRouteRequest | undefined): RouteInputReader | null {
  const { query, body } = declared ?? {};
  if (!query && !body) return null;
  const keys = query ? queryKeysOf(query) : {};
  return async (request) => {
    let parsedQuery: unknown;
    if (query) {
      const parsed = query.safeParse(queryValuesOf(new URL(request.url).searchParams, keys));
      if (!parsed.success) return appInvalid(request, parsed.error, 'query');
      parsedQuery = parsed.data;
    }
    let parsedBody: unknown;
    if (body) {
      const text = await request.clone().text();
      let json: unknown;
      try {
        json = text.trim() ? JSON.parse(text) : undefined;
      } catch {
        return appFailure(request, 'invalid_input', undefined, { issues: [appIssue({ path: 'body', message: 'body_not_json' })] });
      }
      const parsed = body.safeParse(json);
      if (!parsed.success) return appInvalid(request, parsed.error, 'body');
      parsedBody = parsed.data;
    }
    return { query: parsedQuery, body: parsedBody };
  };
}

/** 宣言の名前と処理の名前を結ぶ（宣言に処理がなければ code_<種類>_unhandled: <名前>、処理に宣言がなければ code_<種類>_undeclared: <名前> の例外で、target は名前） */
function handlersOf<H>(kind: string, declared: readonly string[], handlers: Readonly<Record<string, H>> = {}): Readonly<Record<string, H>> {
  const unhandled = declared.find((name) => !Object.hasOwn(handlers, name));
  if (unhandled !== undefined) throw Object.assign(new Error(`code_${kind}_unhandled: ${unhandled}`), { target: unhandled });
  const undeclared = Object.keys(handlers).find((name) => !declared.includes(name));
  if (undeclared !== undefined) throw Object.assign(new Error(`code_${kind}_undeclared: ${undeclared}`), { target: undeclared });
  return handlers;
}

/** 定義の宣言に部品の処理を結ぶ（マニフェストの routes、delivery_routes、site_pages、schedules、checks、list_values、indicators、event_preview、publish_checks と部品の過不足は例外） */
function assembledOf<S>(app: AppDefinition<S>, parts: AppServerParts): Assembled {
  const { manifest } = app;
  if (parts.draftCollections && !(manifest.settings ?? []).some((s) => s.drafts === true)) throw new Error('code_drafts_undeclared');
  const routes = handlersOf('route', Object.keys(app.routes), parts.routes);
  const deliveryRoutes = handlersOf('delivery_route', Object.keys(app.deliveryRoutes), parts.deliveryRoutes);
  handlersOf('site_page', (manifest.site_pages ?? []).map(({ path }) => path), parts.sitePages);
  const declaredChecks = (hook: CheckHook) => (manifest.checks ?? []).filter((c) => c.hook === hook).map((c) => c.collection);
  const saveChecks = handlersOf('save_check', declaredChecks('save_check'), parts.saveChecks);
  const listValues = handlersOf('list_values', (manifest.list_values ?? []).map(({ key }) => key), parts.recordListValues);
  const routeIndicators = Object.entries(manifest.indicators ?? {}).flatMap(([name, { source }]) => (source.kind === 'route' ? [{ name, path: source.route }] : []));
  const indicators = handlersOf('indicator', routeIndicators.map(({ name }) => name), parts.indicators);
  const aggregateCollections = aggregateCollectionsOf(manifest);
  const aggregateNames = aggregateCollections.map(aggregateScheduleNameOf);
  const jobSchedules = (manifest.schedules ?? []).map(({ name }) => name).filter((name) => !aggregateNames.includes(name));
  const jobs = handlersOf('job', jobSchedules, Object.fromEntries(Object.entries(parts.jobs ?? {}).filter(([, job]) => !job.oneTime)));
  const aggregates = handlersOf('aggregate', aggregateCollections, parts.aggregates);
  handlersOf('publish_check', manifest.publish_checks ?? [], parts.publishChecks);
  const unchecked = Object.keys(parts.rules ?? {}).find((collection) => !COLLECTION_ID.test(collection) && !declaredChecks('publish_check').includes(collection));
  if (unchecked !== undefined) throw Object.assign(new Error(`code_rule_unchecked: ${unchecked}`), { target: unchecked });
  if (manifest.event_preview === true && !parts.preview) throw new Error('code_preview_unhandled');
  if (manifest.event_preview !== true && parts.preview) throw new Error('code_preview_undeclared');
  return {
    parts,
    routes: [
      ...Object.entries(app.routes).map(([name, { method, path, request }]): BoundRoute<AppContext> => ({ method, path, input: routeInputReaderOf(request), handle: routes[name]! })),
      ...(manifest.list_values ?? []).map(({ key, route }): BoundRoute<AppContext> => ({ method: 'GET', path: route, input: null, handle: (request, ctx) => listValuesResponse(listValues[key]!, request, ctx) })),
      ...routeIndicators.map(({ name, path }): BoundRoute<AppContext> => ({ method: 'GET', path, input: null, handle: (request, ctx) => indicatorResponse(indicators[name]!, request, ctx) })),
    ],
    deliveryRoutes: Object.entries(app.deliveryRoutes).map(([name, { method, path, request }]): BoundRoute<AppDeliveryContext> => ({ method, path, input: routeInputReaderOf(request), handle: deliveryRoutes[name]! })),
    saveChecks: Object.entries(saveChecks).map(([collection, check]) => ({ collection, check })),
    runs: [
      ...jobSchedules.map((name): ScheduledRun => ({ name, run: (scope) => jobs[name]!.run(scope) })),
      ...aggregateCollections.map((collection): ScheduledRun => ({ name: aggregateScheduleNameOf(collection), run: (scope) => aggregates[collection]!.rebuild(scope, 'recent', directStep) })),
    ],
  };
}

/** 区間の値（`:<名前>` はコロンのない空でない値、`:<名前>:<操作>` は値の後に `:<操作>`。合わなければ null） */
function segmentValue(want: string, got: string): string | null {
  const verb = want.indexOf(':', 1);
  const value = verb < 0 ? got : got.endsWith(want.slice(verb)) ? got.slice(0, got.length - (want.length - verb)) : '';
  return value !== '' && !value.includes(':') ? decodeURIComponent(value) : null;
}

/** 要求のパス（/v0/apps/<短い名前> からの相対）に合う経路と区間の値（固定の区間の多いものを先に） */
function routeOf<R extends Readonly<{ method: string; path: `/${string}` }>>(routes: readonly R[], method: string, path: string): Readonly<{ route: R; params: Readonly<Record<string, string>> }> | null {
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
function routeContextOf(manifest: AppManifest, operations: CodeOperations, caller: AppCaller | null): AppContext {
  return {
    scope: scopeOf(manifest, operations),
    caller,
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
function deliveryContextOf(manifest: AppManifest, operations: CodeOperations, endUser: AppDeliveryEndUser | null): AppDeliveryContext {
  const scope = scopeOf(manifest, operations, endUser?.id ?? null);
  return { scope, appScope: scope, endUser, visible: (collection, ids) => visibleOf(scope, collection, ids) };
}

/** 経路の処理を、区間の値と宣言の入力を読んだ文脈で呼ぶ（入力の誤りは処理を呼ばずにその応答） */
async function routeResponse<Ctx>(found: Readonly<{ route: BoundRoute<Ctx>; params: Readonly<Record<string, string>> }>, request: Request, ctx: Ctx): Promise<Response> {
  const input = found.route.input ? await found.route.input(request) : { query: undefined, body: undefined };
  if (input instanceof Response) return input;
  return found.route.handle(request, { ...ctx, params: found.params, ...input });
}

/** 同梱のアプリの形のサーバーを、ホスティングするアプリのコードの入口にする（モジュールの既定の export にする） */
export function appServerCode<A extends AppDefinition, P extends AppServerParts<A>>(given: Omit<AppServer<A>, 'create'> & Readonly<{ create(ctx: AppServerContext<A>): P & UnexpectedHandlers<P, A> }>): CodeHandler {
  // 部品の型は定義 A の宣言とコレクションの型で決まり、組み立ては宣言の名前で結ぶので、広げた型で扱う
  const server = given as Server;
  const { manifest } = server.app;
  const reads: SetupReads = { site: false, settings: false, schema: false };
  let shared: Assembled | null = null;
  // 宣言と処理の名前の過不足は、build が束を読むときに見つける（名前は組み立ての時点の値で変わらないので、既定の値で組んで確かめる）
  try {
    shared = partsOf(server, {}, reads);
  } catch (error) {
    if (error !== SETUP_UNREAD) throw error;
    partsOf(server, SETUP_DEFAULTS(server), { site: false, settings: false, schema: false });
  }
  /** 呼び出しの組み立て（組み立ての時点の値を読むアプリは、読んだ値を引いて組み立てる。読む値が増えれば引き足す） */
  const parts = async (operations: CodeOperations): Promise<Assembled> => {
    if (!SETUP_KEYS.some((key) => reads[key])) {
      try {
        return (shared ??= partsOf(server, {}, reads));
      } catch (error) {
        if (error !== SETUP_UNREAD) throw error;
      }
    }
    const call: Call = { operations, manifest, collections: new Map(), endUser: null, idempotencyKey: null };
    let setup: Setup<unknown> = {};
    const fetched: Readonly<{ [K in keyof SetupReads]: () => Promise<SetupValues<unknown>[K]> }> = { site: () => siteOf(call), settings: () => settingsOf(server, call), schema: () => schemaOf(call) };
    for (;;) {
      const read = SETUP_KEYS.filter((key) => reads[key]);
      setup = Object.fromEntries(await Promise.all(read.map(async (key) => [key, key in setup ? setup[key] : await fetched[key]()] as const))) as Setup<unknown>;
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
        const answer = (await parts(operations)).parts.preview;
        if (!answer) throw new Error('code_route_unknown');
        return Response.json(await answer(scopeOf(manifest, operations), (await request.json()) as AppEventPreview));
      }
      if (inbound) return inboundCallResponse((await parts(operations)).parts, inbound, request, scopeOf(manifest, operations));
      if (screen) {
        if (!server.endUserScreen) throw new Error('code_route_unknown');
        return server.endUserScreen(request, { apiOrigin: screen.apiOrigin, apiBase: `${screen.apiOrigin}${API_BASE}` });
      }
      if (provide) {
        const args = portArgsOf(provide.port, provide.method);
        const built = (await parts(operations)).parts;
        const transport = built.mailTransport;
        const methods = built.provides as Readonly<Record<string, Readonly<Record<string, unknown>> | undefined>> | undefined;
        const fn: unknown = provide.port === MAIL_TRANSPORT_PORT ? transport && ((scope: AppScope, sent: OutgoingMail) => transport(scope, sent, operations.fetch)) : args && methods?.[provide.port]?.[provide.method];
        if (!args || typeof fn !== 'function') throw new Error('code_route_unknown');
        const input = await portInputOf(request);
        return portResultResponse(await fn(scopeOf(manifest, operations, null, request.headers.get(IDEMPOTENCY_KEY_HEADER)), ...args.map((key) => input[key])));
      }
      if (page) {
        const pages = (await parts(operations)).parts.sitePages ?? {};
        const methods = Object.hasOwn(pages, page.path) ? pages[page.path as `/${string}`] : undefined;
        if (!methods) throw new Error('code_route_unknown');
        const handle = Object.hasOwn(methods, request.method) ? methods[request.method as keyof typeof methods] : undefined;
        if (!handle) return new Response('method_not_allowed', { status: 405, headers: { allow: Object.keys(methods).join(', '), 'content-type': 'text/plain; charset=utf-8' } });
        return handle(request, { appScope: scopeOf(manifest, operations), site: page.site, params: page.params });
      }
      const path = new URL(request.url).pathname;
      if (!path.startsWith(`${prefix}/`)) throw new Error('code_route_unknown');
      const built = await parts(operations);
      const relative = path.slice(prefix.length);
      if (delivery) {
        const found = routeOf(built.deliveryRoutes, request.method, relative);
        if (!found) throw new Error('code_route_unknown');
        return routeResponse(found, request, deliveryContextOf(manifest, operations, delivery.endUser));
      }
      const found = routeOf(built.routes, request.method, relative);
      if (!found) throw new Error('code_route_unknown');
      return routeResponse(found, request, routeContextOf(manifest, operations, caller ?? null));
    },
    event: async (call, operations) => {
      const on = EVENTS.includes(call.name) ? (await parts(operations)).parts.on : undefined;
      const scope = scopeOf(manifest, operations);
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
        await (await parts(operations)).parts.onSchedule?.(scopeOf(manifest, operations), { at: scheduledAt });
        return { ok: true };
      }
      const run = (await parts(operations)).runs.find((r) => r.name === name);
      if (!run) throw new Error('code_trigger_unregistered');
      await run.run(scopeOf(manifest, operations));
      return { ok: true };
    },
    check: async ({ name, input }: CodeCheck, operations) => checkAnswerOf(await parts(operations), scopeOf(manifest, operations), { name: name as CheckHook, input: input as SaveCheckRequest | PublishCheckRequest }),
  });
}

