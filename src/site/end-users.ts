/* 公開の SDK のエントリポイント site/end-users: サイトのサーバーがエンドユーザーの API を呼び、エンドユーザーだけの項目の出し分けを決める
   エンドユーザーの API（配信 API の /endUsers、鍵の @end_users の write）: 照合 verify、状態の取得 lookup、紐付け link（招待のコード）
   - 照合の準備 prepare: ログインの画面を返す時に呼び、照合の前に ID のサービスを起こす
   - 登録した発行者の外部 ID のエンドユーザー ensure（なければ作る）、フォームの回答済みか checkSubmission（ID トークン）
   - verify の ensure の指定: ID トークンの組の人がなければ作る（能力 ensure が要る。既存の人には結び付けない）
   - 線の上の JSON は snake_case（応答の型 EndUserApiResult はそのまま）
   - 業務の失敗（END_USER_API_ERRORS）は線の上のコードのまま値で返し、ほかの失敗は DeliveryError（code・requestId つき）
   出し分け: endUserAccess がエンドユーザーの状態・権利・コレクションの _requires から見せてよいかと理由を決め、
   visibleItem がエンドユーザーだけの項目を除く
   - 権利の判定の基準の日付: 応答の today（導入先のタイムゾーン）
   セッション: SDK は持たない。サイトが照合の結果で自分の Cookie を発行し、短い間隔で lookup で照合し直す（toolkit の @ryusenkei/web/session）
   障害の間の猶予: graceAccess が最後に成功した照合の結果と再照合の失敗から判定する
   イベント: 停止と削除を速く知るための Webhook の本文の型と判定（正しさは照合し直しが担う）
   本人のレコード: createSelfClient。インストールのトークンで、サイトが自分で確認した本人の代わりに本人のレコードを読み書きする
   - 業務の失敗（SELF_API_ERRORS）は値で返し、ほかの失敗は DeliveryError
   権利: createEndUsersClient の entitlements、grantEntitlement、changeEntitlement、endEntitlement
   - インストールのトークンで呼ぶ（経路と入力の形は入口 api の createEndUserEntitlement ほかと同じ）
   - 付与の出どころは呼び出したインストールで、ほかの出どころの権利の変更は forbidden。版の不一致は version_conflict
   エンドユーザーのトークン: createEndUsersClient の issueToken、refreshToken、revokeToken（チャネルのインストールのトークンで呼ぶ）
   - createTokenSelfClient はエンドユーザーのトークンを付けた接続で本人のレコードを読み書きする（本人はトークンで決まる）
   - アクセストークンが invalid_end_user_token になったら refreshToken で更新する
   - 更新も invalid_end_user_token なら ID トークンで発行し直す
   エンドユーザーの管理とセグメントの操作と型は入口 api */
import type * as Public from '../gen/workspace/types.gen.ts';
import type { Issue } from '../app/server/types.ts';
import { type Delivery, DeliveryError } from '../delivery/client.ts';
import { hostedDelivery } from '../delivery/hosted.ts';
import { epochMsOf } from '@tunasand/foundation/datetime';
import type { Immutable } from '../internal/immutable.ts';
import { END_USER_API_ERRORS, END_USER_EVENTS, END_USER_GRACE_SEC, SELF_API_ERRORS, type WebhookMessage } from '../internal/wire.ts';
import type { EndUserApiEntitlement, EndUserApiResult, EndUserEnsureResult, EndUserEntitlementResult, EndUserEntitlementView, EndUserEventData, EndUserMergedEventData, EndUserTokens } from '../app/end-users/types.ts';

export { END_USER_API_ERRORS, END_USER_EVENTS, SELF_API_ERRORS } from '../internal/wire.ts';
export type { Issue } from '../app/server/types.ts';
export type { EndUserApiEntitlement, EndUserApiResult, EndUserEnsureResult, EndUserEntitlementView, EndUserEventData, EndUserMergedEventData, EndUserStatus, EndUserTokens } from '../app/end-users/types.ts';

/** エンドユーザーの API の業務の失敗のコード */
export type EndUserApiError = (typeof END_USER_API_ERRORS)[number];

/** 本人のレコードのエンドポイントの業務の失敗のコード */
export type SelfApiError = (typeof SELF_API_ERRORS)[number];

/** 利用権の付与の入力（target_id は対象のレコード、ends_on の null は期限なし） */
export type EntitlementGrantInput = Readonly<{ target_collection?: string; target_id: string; starts_on?: string; ends_on?: string | null; key?: string }>;

/** 利用権の期間の変更の入力（version は条件） */
export type EntitlementPeriodInput = Readonly<{ starts_on?: string; ends_on?: string | null; version: number }>;

/** 業務の失敗の補足（エラーの本文の params と request_id） */
type FailureDetail = Readonly<{ params?: Readonly<Record<string, unknown>>; requestId?: string }>;

/** エンドユーザーの API の結果（業務の失敗は error のコード、T は成功の値） */
export type EndUserCall<T = EndUserApiResult> = Readonly<{ ok: true; value: T }> | (Readonly<{ ok: false; error: EndUserApiError }> & FailureDetail);

/** エラーの応答の本文を読む（JSON でなければ空） */
const failureOf = (text: string): Readonly<{ code?: unknown; params?: Readonly<Record<string, unknown>>; issues?: readonly Issue[]; request_id?: string }> => {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null ? (parsed as ReturnType<typeof failureOf>) : {};
  } catch {
    return {};
  }
};

/** 業務の失敗の補足 */
const detailOf = (f: ReturnType<typeof failureOf>): FailureDetail => ({ ...(f.params && { params: f.params }), ...(typeof f.request_id === 'string' && { requestId: f.request_id }) });

/** 紐付けの入力（招待のコードはワークスペースで発行したもの） */
export type LinkInput = Readonly<{ idToken: string; inviteCode: string }>;

/** 照合の指定（ensure は紐付けがなければ ID トークンの組で人を作る） */
export type VerifyOptions = Readonly<{ ensure?: boolean }>;

/** 本人の特定の入力（issuer と audience は登録した発行者、subject は発行者の sub） */
export type EnsureInput = Readonly<{ issuer: string; audience: string; subject: string }>;

const isEndUserApiError = (code: unknown): code is EndUserApiError => (END_USER_API_ERRORS as readonly unknown[]).includes(code);

/** 権利の一覧の1ページ */
export type EntitlementPage = Readonly<{ data: readonly EndUserEntitlementView[]; next_cursor: string | null }>;

/** エンドユーザーの API の呼び出し（delivery は配信 API への接続、外のサイトは鍵を付けた fetch） */
export function createEndUsersClient(delivery: Delivery = hostedDelivery()) {
  const send = async <T>(method: 'GET' | 'POST' | 'PATCH', path: string, body: unknown, valueOf: (json: unknown, status: number) => T): Promise<EndUserCall<T>> => {
    const res = await delivery(path, { method, ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
    if (res.ok) return { ok: true, value: valueOf(await res.json(), res.status) };
    const text = await res.text();
    const failure = failureOf(text);
    if (isEndUserApiError(failure.code)) return { ok: false, error: failure.code, ...detailOf(failure) };
    throw new DeliveryError(path, res.status, text);
  };
  const post = <T = EndUserApiResult>(path: string, body: unknown, valueOf: (json: unknown, status: number) => T = (json) => json as T): Promise<EndUserCall<T>> => send('POST', path, body, valueOf);
  const entitlementsOf = (endUserId: string, id?: string) => `/end-users/${encodeURIComponent(endUserId)}/entitlements${id === undefined ? '' : `/${encodeURIComponent(id)}`}`;
  const resource = (json: unknown) => json as EndUserEntitlementResult;
  return {
    /** エンドユーザーの権利の一覧（付与の順、cursor は前のページの next_cursor） */
    entitlements: (endUserId: string, cursor?: string) => send<EntitlementPage>('GET', `${entitlementsOf(endUserId)}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, undefined, (json) => json as EntitlementPage),
    /** 権利を付ける（出どころは呼び出したインストール。同じ key は前の権利を返し、created は false） */
    grantEntitlement: (endUserId: string, grant: EntitlementGrantInput) =>
      send('POST', entitlementsOf(endUserId), grant, (json, status) => ({ entitlement: resource(json), created: status === 201 })),
    /** 権利の期間を変える（自分が付けた権利だけ、版の不一致は version_conflict） */
    changeEntitlement: (endUserId: string, id: string, period: EntitlementPeriodInput) => send('PATCH', entitlementsOf(endUserId, id), period, resource),
    /** 権利を終える（終了日を昨日に。自分が付けた権利だけ） */
    endEntitlement: (endUserId: string, id: string) => send('POST', `${entitlementsOf(endUserId, id)}:end`, undefined, resource),
    /**
     * 登録した発行者の ID トークンで照合（紐付けがなければ end_user_not_linked、確認待ちは end_user_pending、検証できなければ invalid_id_token）
     * - ensure: 紐付けがなければ ID トークンの組で新しい人を作る（能力 ensure がなければ forbidden）
     */
    verify: (idToken: string, options: VerifyOptions = {}) => post('/end-users:verify', { id_token: idToken, ...(options.ensure && { ensure: true }) }),
    /** 照合の準備（ログインの画面を返す時に呼ぶ。ID のサービスの起動と鍵の取得を応答の後に始める。待つのは受け付けまでで、失敗は投げない） */
    prepare: async (): Promise<void> => {
      try {
        await (await delivery('/end-users:prepare', { method: 'POST' })).body?.cancel();
      } catch {
        // 準備の失敗は照合に影響しない
      }
    },
    /** エンドユーザーの ID で状態を取り直す（セッションの照合し直し、エンドユーザーがいなければ not_found） */
    lookup: (endUserId: string) => post('/end-users:lookup', { end_user_id: endUserId }),
    /** 招待のコードのエンドユーザーに ID トークンの本人を紐付ける（紐付け済みは already_linked、招待のコードの誤りは invalid_invite） */
    link: ({ idToken, inviteCode }: LinkInput) => post('/end-users:link', { id_token: idToken, invite_code: inviteCode }),
    /** 登録した発行者の外部 ID のエンドユーザー（紐付けがなければ作る。登録していない発行者は not_found） */
    ensure: (identity: EnsureInput) => post<EndUserEnsureResult>('/end-users:ensure', identity, (json, status) => ({ end_user: json as EndUserEnsureResult['end_user'], created: status === 201 })),
    /** 登録した発行者の ID トークンで、呼び出したチャネルのエンドユーザーのトークンを発行する（照合と同じ失敗のコード） */
    issueToken: (idToken: string) => post<EndUserTokens>('/end-users:issue-token', { id_token: idToken }),
    /** リフレッシュトークンを新しい組に替える（誤り、再使用、失効は invalid_end_user_token。再使用はファミリーを失効する） */
    refreshToken: (refreshToken: string) => post<EndUserTokens>('/end-users:refresh-token', { refresh_token: refreshToken }),
    /** リフレッシュトークンのファミリーを失効する（ログアウト。知らない値も成功） */
    revokeToken: (refreshToken: string) => post<Readonly<{ revoked: true }>>('/end-users:revoke-token', { refresh_token: refreshToken }),
    /** ID トークンの人がフォーム（コレクション、設問の版 version）に回答済みか */
    checkSubmission: (collection: string, idToken: string, version = '') =>
      post<Readonly<{ submitted: boolean }>>(`/forms/${encodeURIComponent(collection)}/submissions:check${version ? `?version=${encodeURIComponent(version)}` : ''}`, { id_token: idToken }),
  };
}

/** エンドユーザーの API の呼び出し */
export type EndUsersClient = ReturnType<typeof createEndUsersClient>;

/** 本人のレコードの1件（_id、本人が見られる項目、_version は更新の版の条件、_deleted_at は削除の応答だけ） */
export type SelfItem = Readonly<{ _id: string; _created_at: string; _updated_at: string; _version: number; _deleted_at?: string }> & Readonly<Record<string, unknown>>;

/** 本人のレコードの一覧の1ページ（next_cursor は次のページの cursor、最後のページは null） */
export type SelfPage = Readonly<{ data: readonly SelfItem[]; next_cursor: string | null }>;

/**
 * 本人のレコードのエンドポイントの結果
 * （業務の失敗は error のコード、invalid_input と save_unmet は issues つき、invalid_state は params.reason）
 */
export type SelfCall<T> = Readonly<{ ok: true; value: T }> | (Readonly<{ ok: false; error: SelfApiError; issues?: readonly Issue[] }> & FailureDetail);

const isSelfApiError = (code: unknown): code is SelfApiError => (SELF_API_ERRORS as readonly unknown[]).includes(code);

/** 本人のレコードの経路で、サイトが確かめた本人の ID を渡すヘッダー */
const END_USER_HEADER = 'tunasand-end-user';

/** 本人のレコードの経路の呼び出し（endUserId はサイトの申告の本人で、エンドユーザーのトークンの接続は null） */
const selfCall = async <T>(delivery: Delivery, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', call: string, endUserId: string | null, body?: unknown): Promise<SelfCall<T>> => {
  const res = await delivery(call, { method, headers: { ...(endUserId !== null && { [END_USER_HEADER]: endUserId }), ...(body !== undefined && { 'content-type': 'application/json' }) }, ...(body !== undefined && { body: JSON.stringify(body) }) });
  if (res.ok) return { ok: true, value: (await res.json()) as T };
  const text = await res.text();
  const failure = failureOf(text);
  if (isSelfApiError(failure.code)) return { ok: false, error: failure.code, ...(failure.issues && { issues: failure.issues }), ...detailOf(failure) };
  throw new DeliveryError(call, res.status, text);
};

/** エンドユーザーの画面のトークン（交換の応答） */
export type EndUserScreenToken = Immutable<Public.EndUserScreenToken>;

/** エンドユーザーの画面のトークンの交換（installation は画面のインストール済みアプリ、endUserId はサイトの申告の本人でエンドユーザーのトークンの接続は null） */
const screenTokenCall = async (delivery: Delivery, installation: string, endUserId: string | null): Promise<SelfCall<EndUserScreenToken>> => {
  const call = '/end-users:issue-screen-token';
  const res = await delivery(call, { method: 'POST', headers: { 'content-type': 'application/json', ...(endUserId !== null && { [END_USER_HEADER]: endUserId }) }, body: JSON.stringify({ installation_id: installation }) });
  if (res.ok) return { ok: true, value: (await res.json()) as EndUserScreenToken };
  const text = await res.text();
  const failure = failureOf(text);
  if (isSelfApiError(failure.code)) return { ok: false, error: failure.code, ...detailOf(failure) };
  throw new DeliveryError(call, res.status, text);
};

/** 本人のレコードの経路（<基点>/collections/<コレクション>/records。範囲は本人のレコード） */
const at = (collection: string, id?: string) => `/collections/${encodeURIComponent(collection)}/records${id === undefined ? '' : `/${encodeURIComponent(id)}`}`;

/**
 * 本人のレコードのエンドポイントの呼び出し（#712）
 * - delivery はインストールのトークンを付けた接続（配信 API の鍵では呼べない）。endUserId はサイトが自分で確認した本人で、ヘッダーで送る
 * - query は配信 API の一覧の文法（filter[key]・order・ids・limit・cursor）で、絞れるのは本人が見られる項目だけ
 */
export function createSelfClient(delivery: Delivery = hostedDelivery()) {
  const call = <T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, endUserId: string, body?: unknown) => selfCall<T>(delivery, method, path, endUserId, body);
  return {
    /** 本人のレコードの一覧（コレクション type、本人 endUserId） */
    list: (collection: string, endUserId: string, query: Readonly<Record<string, string>> = {}) => call<SelfPage>('GET', `${at(collection)}${Object.keys(query).length ? `?${new URLSearchParams(query)}` : ''}`, endUserId),
    /** 作成（作ったレコード。同じ組のレコードがあれば作らずにそのレコード） */
    create: (collection: string, endUserId: string, values: Readonly<Record<string, unknown>>) => call<SelfItem>('POST', at(collection), endUserId, values),
    /**
     * 更新（values を JSON Merge Patch で重ね、null は値を空に。更新後のレコード）
     * - version: 一覧の _version。古ければ version_conflict
     */
    update: (collection: string, id: string, endUserId: string, version: number, values: Readonly<Record<string, unknown>>) => call<SelfItem>('PATCH', at(collection, id), endUserId, { ...values, _version: version }),
    /** 削除（ゴミ箱へ。_deleted_at つきのレコード） */
    delete: (collection: string, id: string, endUserId: string) => call<SelfItem>('DELETE', at(collection, id), endUserId),
    /**
     * エンドユーザーの画面のトークン（installation は画面のインストール済みアプリ。サーバーで交換し、値をローダーの identify から返す）
     * - サイトの同意が画面のアプリのルート（`@app:<アプリの ID>` の call）を明示していなければ forbidden
     */
    screenToken: (installation: string, endUserId: string) => screenTokenCall(delivery, installation, endUserId),
  };
}

/** 本人のレコードのエンドポイントの呼び出し */
type SelfClient = ReturnType<typeof createSelfClient>;

/**
 * エンドユーザーのトークンでの本人のレコードのエンドポイントの呼び出し（#912）
 * - delivery はエンドユーザーのトークン（issueToken の access_token）を Bearer に付けた接続。本人はトークンで決まり、ヘッダーを送らない
 * - トークンの期限切れと失効は invalid_end_user_token（refreshToken で更新する）
 */
export function createTokenSelfClient(delivery: Delivery) {
  return {
    /** 本人のレコードの一覧 */
    list: (collection: string, query: Readonly<Record<string, string>> = {}) => selfCall<SelfPage>(delivery, 'GET', `${at(collection)}${Object.keys(query).length ? `?${new URLSearchParams(query)}` : ''}`, null),
    /** 作成（作ったレコード。同じ組のレコードがあれば作らずにそのレコード） */
    create: (collection: string, values: Readonly<Record<string, unknown>>) => selfCall<SelfItem>(delivery, 'POST', at(collection), null, values),
    /** 更新（values を JSON Merge Patch で重ねる。version は一覧の _version） */
    update: (collection: string, id: string, version: number, values: Readonly<Record<string, unknown>>) => selfCall<SelfItem>(delivery, 'PATCH', at(collection, id), null, { ...values, _version: version }),
    /** 削除（ゴミ箱へ。_deleted_at つきのレコード） */
    delete: (collection: string, id: string) => selfCall<SelfItem>(delivery, 'DELETE', at(collection, id), null),
    /** エンドユーザーの画面のトークン（installation は画面のインストール済みアプリ。期限は元のトークンの期限を超えない） */
    screenToken: (installation: string) => screenTokenCall(delivery, installation, null),
  };
}

/** エンドユーザーのトークンでの本人のレコードのエンドポイントの呼び出し */
type TokenSelfClient = ReturnType<typeof createTokenSelfClient>;

/** 権利の時期（今日 today との比較、日付は YYYY-MM-DD で終了日を含む） */
export type EntitlementPhase = 'active' | 'upcoming' | 'expired';

/** 権利の時期 */
export const entitlementPhase = (e: Pick<EndUserApiEntitlement, 'starts_on' | 'ends_on'>, today: string): EntitlementPhase =>
  e.starts_on > today ? 'upcoming' : e.ends_on !== null && e.ends_on < today ? 'expired' : 'active';

/**
 * 見せてよいかの判定
 * - reason: signed_out（照合の結果なし）・suspended・withdrawn（退会）・no_entitlement・unavailable（再照合が失敗し猶予もない）
 * - expired は endsOn に最後の終了日、upcoming は startsOn に最初の開始日（SDK の判定の値、線の上の ends_on・starts_on から）
 */
export type EndUserAccess =
  | Readonly<{ ok: true }>
  | Readonly<{ ok: false; reason: 'signed_out' | 'suspended' | 'withdrawn' | 'no_entitlement' | 'unavailable' }>
  | Readonly<{ ok: false; reason: 'expired'; endsOn: string }>
  | Readonly<{ ok: false; reason: 'upcoming'; startsOn: string }>;

/**
 * エンドユーザーだけの項目を見せてよいか
 * - requires: 配信の _requires（undefined はエンドユーザーの出し分けのないコレクションで誰でも可、空は有効な権利を1つでも持つ人）
 * - endUser: 照合か状態の取得の結果（ログインしていなければ null）
 * - today: 判定の基準の日付（既定は応答の today）
 */
export function endUserAccess(endUser: EndUserApiResult | null, requires: readonly string[] | undefined, today: string | undefined = endUser?.today): EndUserAccess {
  if (!endUser) return requires === undefined ? { ok: true } : { ok: false, reason: 'signed_out' };
  const day = today ?? endUser.today;
  return accessOf(endUser, requires, (e) => entitlementPhase(e, day));
}

function accessOf(endUser: EndUserApiResult, requires: readonly string[] | undefined, phaseOf: (e: EndUserApiEntitlement) => EntitlementPhase): EndUserAccess {
  if (requires === undefined) return { ok: true };
  if (endUser.end_user.status !== 'active') return { ok: false, reason: endUser.end_user.status };
  // 見られるかは権利が決める（#683）。空の requires も権利のない人（承認の前）は通さない
  const matched = requires.length === 0 ? endUser.entitlements : endUser.entitlements.filter((e) => requires.includes(e.record.id));
  if (matched.some((e) => phaseOf(e) === 'active')) return { ok: true };
  const ended = matched.filter((e) => phaseOf(e) === 'expired').flatMap((e) => (e.ends_on === null ? [] : [e.ends_on]));
  if (ended.length) return { ok: false, reason: 'expired', endsOn: ended.sort().at(-1)! };
  const upcoming = matched.filter((e) => phaseOf(e) === 'upcoming').map((e) => e.starts_on);
  if (upcoming.length) return { ok: false, reason: 'upcoming', startsOn: upcoming.sort()[0]! };
  return { ok: false, reason: 'no_entitlement' };
}

/** 最後に成功した照合（result は照合か状態の取得の結果、checkedAt はその時刻のミリ秒。再照合が失敗しても更新しない） */
export type EndUserSnapshot = Readonly<{ result: EndUserApiResult; checkedAt: number }>;

/**
 * 再照合の失敗に猶予が効くか（Tunasand に届かないか 5xx だけ）
 * - failure: エンドユーザーの API の呼び出しが投げた例外か、業務の失敗の結果（{ ok: false }、明示の拒否なので効かない）
 * - 届かない: fetch の TypeError と時間切れ（TimeoutError）
 */
export function isTransientFailure(failure: unknown): boolean {
  if (failure instanceof DeliveryError) return failure.status >= 500;
  if (failure instanceof TypeError) return true;
  return failure instanceof Error && failure.name === 'TimeoutError';
}

/** 猶予の期限のミリ秒（最後に成功した照合の時刻に応答の grace_sec を足す、grace_sec は0から86400に収める） */
export const graceDeadline = (snapshot: EndUserSnapshot): number =>
  snapshot.checkedAt + Math.min(Math.max(snapshot.result.grace_sec ?? END_USER_GRACE_SEC.initial, END_USER_GRACE_SEC.min), END_USER_GRACE_SEC.max) * 1000;

/**
 * 再照合が失敗したときのエンドユーザーだけの項目の判定
 * - 猶予の間（isTransientFailure で now が graceDeadline より前）は最後の結果で判定し、権利の expires_at は now で効かせる
 * - それ以外は unavailable（requires が undefined の型は誰でも可）
 */
export function graceAccess(last: EndUserSnapshot, failure: unknown, requires: readonly string[] | undefined, now: number = Date.now()): EndUserAccess {
  if (requires === undefined) return { ok: true };
  if (!isTransientFailure(failure) || now >= graceDeadline(last)) return { ok: false, reason: 'unavailable' };
  const { result } = last;
  return accessOf(result, requires, (e) => (e.expires_at != null && now >= epochMsOf(e.expires_at) ? 'expired' : entitlementPhase(e, result.today)));
}

/** 見せてよくなければアクセス権の項目（keys、entitledKeysOf の値）を除いた1件 */
export function visibleItem<T extends Readonly<Record<string, unknown>>>(item: T, access: EndUserAccess, keys: readonly string[]): T {
  if (access.ok) return item;
  return Object.fromEntries(Object.entries(item).filter(([k]) => !keys.includes(k))) as T;
}

/** エンドユーザーのイベントの Webhook の本文（type はイベントの名前、timestamp はイベントの日時。統合は data の merged_end_user_id が統合元） */
export type EndUserEvent = WebhookMessage<typeof END_USER_EVENTS.statusChanged | typeof END_USER_EVENTS.deleted, EndUserEventData> | WebhookMessage<typeof END_USER_EVENTS.merged, EndUserMergedEventData>;

/** 本文がエンドユーザーのイベントか（署名の検証の後に使う） */
export function isEndUserEvent(body: unknown): body is EndUserEvent {
  if (typeof body !== 'object' || body === null) return false;
  const b = body as Record<string, unknown>;
  const data = b.data as Record<string, unknown> | undefined;
  if (typeof data !== 'object' || data === null || typeof data.end_user_id !== 'string') return false;
  if (b.type === END_USER_EVENTS.merged) return typeof data.merged_end_user_id === 'string';
  return b.type === END_USER_EVENTS.statusChanged || b.type === END_USER_EVENTS.deleted;
}
