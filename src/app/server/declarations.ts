/* アプリのサーバーの側の約束のうち、関数、型引数、呼び出しの文脈（AppScope）を持つ型と、文書 app.json の生成で形の変わる型
   値の形はコアの契約と同じにする（同梱のアプリはコアの値をこの型で受ける） */

import type { Step } from '@ryusenkei/core/jobs';
import type { z } from 'zod';
import type { ParamValue } from '../../internal/messages.ts';
import type * as W from '../../gen/workspace/types.gen.ts';
import type { Country, Currency } from '@tunasand/spec/tax';
import type { Collection, CollectionSchema, ResolvedCollection } from '../../internal/schemaDocument.ts';
import type {
  AppChannel,
  AppChannelKind,
  AppImageGenerationProvider,
  AppInboundMail,
  AppMailDomain,
  AppMailSendRequest,
  AppSpeechProvider,
  AppTranscriptionProvider,
  CalendarBusy,
  CalendarChannelStateChanged,
  CalendarChannelStateInput,
  CalendarEventChanged,
  CalendarEventChangedInput,
  CalendarEventInput,
  CalendarListedEvent,
  CalendarListing,
  CalendarRange,
  CalendarResult,
  CalendarWrite,
  CalendarWritten,
  ChannelCreateBody,
  ChannelMode,
  ChannelSettingValue,
  ChannelPatch,
  ChannelView,
  ExternalAccountState,
  HostingPortActivateRequest,
  HostingPortDeployRequest,
  HostingPortDeployResult,
  HostingPortDomainRequest,
  HostingPortDomainResult,
  HostingPortRemoveRequest,
  HostingPortStatus,
  HostingPortStatusRequest,
  MailDomainStatus,
  MailTransportEgress,
  MailTransportOutcome,
  MediaCompleted,
  MessageContentRequest,
  MessageContentResult,
  MessageMediaReady,
  MessageProviderReadResult,
  MessageProviderResult,
  MessageReadRequest,
  MessageReadResult,
  MessageReceivedData,
  MessageReceivedInput,
  MessageSendRequest,
  MessageSendResult,
  OutgoingMail,
  PaymentAccount,
  PaymentCheckout,
  PaymentCheckoutRequest,
  PaymentConfirmRequest,
  PaymentPortalRequest,
  PaymentRecordedData,
  PaymentReflection,
  PaymentSubscriptionChangeRequest,
  ProviderSendRequest,
  ReflectionResult,
  SearchChannelStateChanged,
  SearchChannelStateInput,
  SearchInspection,
  SearchPerformance,
  SearchPerformanceQuery,
  SearchPerformanceReading,
  SearchPropertiesReading,
  SearchProperty,
  SearchResult,
  SearchUrlInspection,
  SubscriptionChangeTiming,
  SubscriptionReflection,
} from '../ports.ts';
import type * as gen from '../../gen/app/types.gen.ts';
import type { Immutable } from '../../internal/immutable.ts';
import type { CodeFetchInit } from '../code.ts';
import type { AppManifest } from '../manifest.ts';
import type {
  ActivityEventData,
  CountedActivity,
  EntitlementSavedData,
  ImportCompletedData,
  PaymentConfirmResult,
  PaymentConfirmState,
  SaleOfferFilter,
  AggregateExtent,
  AggregateRange,
  AggregateRollup,
  AggregateValues,
  AppCaller,
  AppCollectionTarget,
  AppDeliveryCaller,
  AppDeliveryEndUser,
  AppDispatched,
  AppEndUserIdentity,
  AppEndUserIssuer,
  AppEventEffect,
  AppEventName,
  AppEventPreview,
  AppHmacHash,
  AppInboundAccepted,
  AppInboundEvent,
  AppInboundReceipt,
  AppLinkedRecord,
  AppLinkProfile,
  AppListedRecord,
  AppNotifyRequest,
  AppNotifyResult,
  AppPageRequest,
  AppPortFailure,
  AppRecord,
  AppRecordFilter,
  AppRecordIntake,
  AppRecordPage,
  AppRecordQuery,
  AppRecordSaved,
  AppRouteArea,
  AppRouteCredentials,
  AppRouteMethod,
  AppScheduleCall,
  AppSettingRowField,
  AppSignatureEncoding,
  AppUi,
  AppWriteCondition,
  AppWriteOptions,
  DailyViews,
  EmailConfirmationRequestedData,
  EndUserEntitlementView,
  EndUserErasure,
  EndUserMergedData,
  EndUserStatus,
  EndUserStatusData,
  EventEndUser,
  EventSubject,
  FormSubmittedData,
  IndicatorRange,
  IndicatorUnit,
  IndicatorValue,
  LabelEventData,
  ListSpec,
  Problem,
  ResolvedSlugs,
  RouteEffect,
  RuleStage,
  ViewInput,
  VisibleRecords,
} from './types.ts';
import type { CALENDAR_PORT, HOSTING_PORT, IMAGE_GENERATION_PORT, MESSAGE_PORT, PAYMENT_PORT, SEARCH_PORT, SPEECH_TO_TEXT_PORT, TEXT_TO_SPEECH_PORT } from './values.ts';
import type { API_BASE } from '../../internal/apiBase.ts';

/** 受信の処理の結果（undefined は何もしない） */
export type AppInboundOutcome = Immutable<gen.AppInboundOutcome> | undefined;

/** セグメントの条件（述語の中は書き換えできる形。本体の条件の値をそのまま受ける） */
export type SegmentCondition = Readonly<{ op: gen.SegmentCondition['op']; items: readonly gen.SegmentCondition['items'][number][] }>;

/** 呼び出しのプロジェクトの文脈（中身はコアだけが読み、値はコアだけが作る） */
export type AppScope = Readonly<{ readonly __appScope: never }>;

/** 口の呼び出しの任意の値（idempotencyKey は業務で決まる冪等の鍵。同じ鍵の再送は最初の結果を返す。なしは呼ぶたびに新しい鍵） */
export type AppCallOptions = Readonly<{ idempotencyKey?: string }>;

/** 人を作るときの入口のメタ情報（trigger は自分のマニフェストの entry_triggers の key。公開の API の /end-users/{id}/entry-changes の本文） */
export type AppEntryNote = Immutable<W.CreateEndUserEntryChangeData['body']>;

/** メールアドレスの確認の発行の元（フォームの回答か、スタッフの依頼。公開の API の /email-confirmations:issue の本文） */
export type AppEmailConfirmationSource = Immutable<W.IssueEmailConfirmationsData['body']>;

/** 発行したメールアドレスの確認（公開の API の /email-confirmations:issue の応答の confirmation） */
export type AppEmailConfirmation = Immutable<NonNullable<W.IssueEmailConfirmationsResponses[200]['confirmation']>>;

/** プロジェクトの地域の設定（公開の API の GET /settings/general の country、currency、time_zone） */
export type AppRegion = Immutable<Pick<W.GetGeneralSettingsResponses[200], 'country' | 'currency' | 'time_zone'>>;

/** 経路の応答の宣言（status は成功の状態、also はもう1つの成功の状態、body は本文の zod の定義） */
type AppRouteResponse = Readonly<{ status: 200 | 201 | 204; also?: 200 | 201 | 204 | readonly (200 | 201 | 204)[]; body?: z.ZodType }>;

/** 入力の JSON Schema（オブジェクトの形。$schema は付けない） */
export type AppInputSchema = Immutable<gen.AppInputSchema>;

/**
 * 経路の入力の宣言（query と本文の zod。パスの値はパスから導く。本文を省けるのは zod の optional）
 * - SDK が処理の前に1か所で検査し、処理は検査した値（z.output）を ctx.query と ctx.body で受ける。誤りは invalid_input の400
 * - query の値は、宣言の JSON Schema の型で読む（array は繰り返しの値の並び、integer と number は数、boolean は true と false、ほかは文字列）
 */
export type AppRouteRequest = Readonly<{ query?: z.ZodObject<z.ZodRawShape>; body?: z.ZodType }>;

/** パスの1つの区間の名前（`:<名前>` と `:<名前>:<操作>`） */
type SegmentParamOf<S extends string> = S extends `:${infer N}:${string}` ? N : S extends `:${infer N}` ? N : never;

/** パスの名前つきの区間の名前の和 */
type PathParamNamesOf<P extends string> = P extends `${infer Head}/${infer Rest}` ? SegmentParamOf<Head> | PathParamNamesOf<Rest> : SegmentParamOf<P>;

/** 経路のパスの `:<名前>` の区間の値（パスの型が文字列に広がった宣言は名前を絞らない） */
export type AppPathParams<P extends string> = `/${string}` extends P ? Readonly<Record<string, string>> : Readonly<Record<PathParamNamesOf<P extends `/${infer R}` ? R : P>, string>>;

/** 宣言の入力の検査した値（宣言のない入力は undefined、型の広がった宣言は unknown） */
type DeclaredInputOf<R, K extends keyof AppRouteRequest> =
  R extends Readonly<Record<K, infer T>> ? (T extends z.ZodType ? z.output<T> : undefined) : R extends Readonly<Partial<Record<K, unknown>>> ? (K extends keyof R ? unknown : undefined) : undefined;

/** 経路の処理が受ける入力（params はパスの区間の値、query と body は宣言の zod で検査した値） */
export type AppRouteInput<D extends Readonly<{ path: `/${string}`; request?: AppRouteRequest }>> = Readonly<{ params: AppPathParams<D['path']>; query: DeclaredInputOf<D['request'], 'query'>; body: DeclaredInputOf<D['request'], 'body'> }>;

/** 数えるレコード（指標の records と共通。at は日時の項目） */
type CountedRecords<F = string> = Readonly<{ collection: string; at: F }>;

type SettingsRecord = Readonly<Record<string, unknown>>;

type AppRouteBody = Readonly<{
  path: `/${string}`;
  credentials: AppRouteCredentials;
  area?: AppRouteArea;
  summary: string;
  response: AppRouteResponse;
  /**
   * 入力の宣言（クエリと本文。パスの値はパスから導く）。MCP と AI の describe_operation の入力になる
   * - zod。SDK が処理の前に同じ値で検査し、処理は検査した値を受ける（宣言と処理の検査を1つの値にする）。書き込みで本文のないルートは NO_INPUT
   * - ホスティングするアプリはマニフェストに JSON Schema で載り、コアが受け付けで検査する
   */
  request?: AppRouteRequest;
  list?: ListSpec;
}>;

/** 管理の API と公開の API を呼ぶクライアント（path は /api か /v0 から、呼んだ人の資格のまま） */
export type WorkspaceClient = Readonly<{ fetch(path: `/api/${string}` | `${typeof API_BASE}/${string}`, init?: RequestInit): Promise<Response> }>;

/** 管理の API の経路の処理に渡す文脈（egress はマニフェストの outbound の宣言に当たる要求だけ、scope は呼び出しのプロジェクトの文脈） */
export type AppContext = Readonly<{
  workspace: WorkspaceClient;
  scope: AppScope;
  /** 経路を呼んだ人（人のない呼び出し、インストール、API の鍵、エンドユーザーは null） */
  caller: AppCaller | null;
  egress: (input: string | URL, init?: RequestInit) => Promise<Response>;
  /** 応答の後へ回す処理（実行の文脈がない呼び出しではなし） */
  defer?: (task: Promise<unknown>) => void;
}>;

/**
 * アプリの経路の宣言（定義の routes の値。path は /v0/apps/<短い名前> からの経路、`:<名前>` は1つの区間。組み立ての後は appRoutePathOf のパス）
 * - credentials・summary・response・list はマスタの経路の宣言と同じ意味
 * - list: 応答は { data, next_cursor }。アプリのコレクションを読む一覧の索引の表は c_{<マニフェストのコレクションの名前>}、索引の名前は i_c_{<名前>}_<列>
 * - effect: 書き込みの経路の外部への影響（必須）。後で送る処理を始める経路（一斉配信の開始、シナリオの公開と登録）も send。MCP の除く操作と注釈はここから導く
 */
export type AppRouteDeclaration = (Readonly<{ method: 'GET'; effect?: undefined }> | Readonly<{ method: Exclude<AppRouteMethod, 'GET'>; effect: RouteEffect }>) & AppRouteBody;

/** 経路の宣言 D の処理の文脈（AppContext と、宣言から型の付いた入力） */
export type AppRouteContext<D extends AppRouteDeclaration = AppRouteDeclaration> = AppContext & AppRouteInput<D>;

/** 経路の宣言 D の処理（サーバーの routes の値。宣言の名前に結ぶ） */
export type AppRouteHandler<D extends AppRouteDeclaration = AppRouteDeclaration> = (request: Request, ctx: AppRouteContext<D>) => Promise<Response>;

/** 規則（C は点検の材料） */
export type Rule<C> = Readonly<{ id: string; label: string; stages: readonly RuleStage[]; check: (ctx: C) => Promise<readonly Problem[]> | readonly Problem[] }>;

/** コレクションの規則の材料（row は検査するレコードの値、resolved はコレクションのスキーマから決まる事実。get_schema の resolved_collections） */
export type RecordRuleContext = Readonly<{ scope: AppScope; id: string; row: Readonly<Record<string, unknown>>; collection: Collection; resolved: ResolvedCollection }>;

/** 提供する公開の前の検査（AppServerParts の publishChecks の値。キーはマニフェストの publish_checks の ID） */
export type AppPublishCheck = Omit<Rule<RecordRuleContext>, 'id'>;

/**
 * 定期の処理（run の戻り値は件数、null は設定なしで未実行）
 * - 間隔はマニフェストの schedules の every。oneTime でない処理は、キーと同じ名前の schedules の宣言に結ぶ
 */
export type AppJob = Readonly<{
  label: string;
  run: (scope: AppScope) => Promise<number | null>;
  /** 未実行のときの理由（履歴の画面の表示） */
  skipped?: string;
  /**
   * Cron で流さず、デプロイの一度だけの移行と手動の実行だけで流すか（schedules に宣言しない）
   * - 流す前に、同梱のアプリのコレクションを今のマニフェストに揃える
   */
  oneTime?: boolean;
}>;

/**
 * 保存の値（R はコレクションのレコードの型 AppRecordOf<C, K>。_ で始まるシステムの値を除いた項目で、保存は一部の項目だけのことがある）
 * - 本体が保存の検査の前に項目の型を検査するので、値は R の項目の型で受ける
 */
export type AppSavedValues<R> = Partial<Omit<R, `_${string}`>>;

/** 保存の前の検査の引数（R はコレクションのレコードの型。values は保存の値、id は作成なら null、imported は取り込みの保存） */
export type SaveCheckContext<R = AppRecord> = Readonly<{ scope: AppScope; values: AppSavedValues<R>; id: string | null; imported: boolean }>;

/** 保存の前の検査の結果（values は補正した値、problems は拒否の理由） */
export type SaveCheckResult<R = AppRecord> = Extract<Immutable<gen.SaveCheckResult>, Readonly<{ problems: unknown }>> | Readonly<{ values: AppSavedValues<R> }>;

/** コレクションの保存の前の検査（R はレコードの型。答えの values は検査が変えた項目だけを返す） */
export type SaveCheck<R = AppRecord> = (ctx: SaveCheckContext<R>) => Promise<SaveCheckResult<R>> | SaveCheckResult<R>;

/** 保存の前の検査の部品（キーはマニフェストのコレクションの名前で、マニフェストの checks に save_check の宣言が要る。C にコレクションの型がなければ名前を絞らない） */
type SaveChecksPart<C> = [keyof C] extends [never] ? Readonly<Record<string, SaveCheck>> : { readonly [K in keyof C & string]?: SaveCheck<C[K]> };

/** 宣言のコレクションの保存のコレクションと変わった項目（C のコレクションごとに、項目の名前の型を絞る。C にコレクションの型がなければ名前を絞らない） */
type DeclaredSavedOf<C> = [keyof C] extends [never]
  ? Readonly<{ collection: string; changed: readonly string[] }>
  : { [K in keyof C & string]: Readonly<{ collection: K; changed: readonly (keyof AppSavedValues<C[K]> & string)[] }> }[keyof C & string];

/** record.saved の data（C は tunasand types --app の AppCollections。declared のコレクションと変わった項目を C で絞る） */
export type AppRecordSavedOf<C = Record<never, never>> = Omit<AppRecordSaved, 'declared'> & Readonly<{ declared: DeclaredSavedOf<C> | null }>;

/** 宣言のコレクションの保存（collection と changed はマニフェストのコレクションの名前とフィールドの key、id はレコードの ID） */
export type AppDeclaredSave<C = Record<never, never>> = Readonly<{ action: AppRecordSaved['action']; id: string; imported: boolean }> & DeclaredSavedOf<C>;

/**
 * 配信 API の経路の処理に渡す文脈（defer は応答の後へ回す処理、実行の文脈がない呼び出しではなし）
 * - visible: ids のうち、この要求の見え方（読む版と権限）で配信の API が返すレコード。collection はスラッグか id で、配信するコレクションでなければ null
 * - endUser: エンドユーザーの代理の呼び出しの本人（コアが確かめた本人）。ほかの主体は null
 *   このときの scope のデータの口の読み書きは、アプリの同意、本人の権利、本人のレコードの共通部分で判定する
 */
export type AppDeliveryContext = Readonly<{
  scope: AppScope;
  /** アプリ自身の主体の文脈（本人の権限の外のレコードを読み、書き込みの条件 when を使う。本人の確認は経路が scope と endUser で行う） */
  appScope: AppScope;
  endUser: AppDeliveryEndUser | null;
  defer?: (task: Promise<unknown>) => void;
  visible: (collection: string, ids: readonly string[]) => Promise<VisibleRecords | null>;
}>;

/**
 * 公開の API の経路の宣言（定義の deliveryRoutes の値。path は /v0/apps/<短い名前> からの経路、ログインなし）
 * - summary・response・list はマスタの経路の宣言と同じ意味
 * - callers: 受ける主体（なしはエンドユーザーの代理のほかのすべての呼び出しで、鍵なしと読み取りのトークンを含む）。宣言にない主体は forbidden
 *   api_key と installation の鍵の判定はすべてのコレクションの read。end_user はほかの主体と混ぜられない
 *   end_user の本人は、エンドユーザーのトークンか、インストール済みアプリの資格とヘッダー tunasand-end-user の申告で、応答は共有のキャッシュに置かない
 *   anonymous は公開のエンドポイントの資格のない GET で、end_user とだけ混ぜられる。応答は共有のキャッシュに置かず、回数は接続元の IP ごとに数える
 * - reach: 資格の範囲（なしはすべてのコレクションに届く資格か、同意が @app:<アプリの ID> の call を名指しした資格）
 *   visible は応答を ctx.visible（呼んだ資格の見え方）で絞る経路で、どれかのコレクションに届く資格を受ける。すべてに届かない資格の応答は資格の範囲ごとにキャッシュする
 * - request: 入力の宣言（管理の API の経路と同じく SDK が処理の前に検査する。マニフェストには載らない）
 */
export type AppDeliveryRouteDeclaration = Readonly<{ method: AppRouteMethod; path: `/${string}`; summary: string; response: AppRouteResponse; list?: ListSpec; callers?: readonly AppDeliveryCaller[]; reach?: 'visible'; request?: AppRouteRequest }>;

/** 公開の API の経路の宣言 D の処理の文脈（AppDeliveryContext と、宣言から型の付いた入力） */
export type AppDeliveryRouteContext<D extends AppDeliveryRouteDeclaration = AppDeliveryRouteDeclaration> = AppDeliveryContext & AppRouteInput<D>;

/** 公開の API の経路の宣言 D の処理（サーバーの deliveryRoutes の値。宣言の名前に結ぶ） */
export type AppDeliveryRouteHandler<D extends AppDeliveryRouteDeclaration = AppDeliveryRouteDeclaration> = (request: Request, ctx: AppDeliveryRouteContext<D>) => Promise<Response>;

/**
 * アプリのサイトのページの処理に渡す文脈
 * - appScope: アプリ自身の主体の文脈（来訪者は資格を持たない）
 * - site: ページを返すサイト（channel はサイトのチャネルの ID、origin は要求のホストのオリジン）
 * - params: パスの `:<名前>` の区間の値
 */
export type AppSitePageContext = Readonly<{ appScope: AppScope; site: Readonly<{ channel: string; origin: string }>; params: Readonly<Record<string, string>>; defer?: (task: Promise<unknown>) => void }>;

/**
 * サイトのページのメソッドごとの処理（AppServerParts の sitePages の値。キーはマニフェストの site_pages の path。定義のパスに当たる要求は、/a/<短い名前> の下と alias の下のどちらも届く）
 * - 処理のないメソッドは405
 * - 応答の cache-control、x-robots-tag、referrer-policy はコアが既定の値に置き換える
 * - CSP に frame-ancestors がなければ、コアが 'none' を足す
 */
export type AppSitePage = Readonly<Partial<Record<AppRouteMethod, (request: Request, ctx: AppSitePageContext) => Promise<Response>>>>;

/** 長い処理の手順（step.do の戻り値は保存され、再開のときに実行し直さない。名前は処理の中で一意） */
export type AppStep = Step;

/**
 * 集計の作り直し（アプリのコレクションの集計を書く処理。書くのは records の rebuild）
 * - コアが定期（recent、間隔はコアの1か所の定数）と、管理者の手動・環境のコピーの後（full）に実行する
 * - 何度流しても同じ結果にする。戻り値は書いた行の数、元のデータの接続がなければ null（未実行）
 * - 読む量が元のデータの量で伸びるため、処理は step の手順の並びで書く。full は長い処理として手順ごとに保存しながら進む
 */
export type AggregateRebuild = Readonly<{
  label: string;
  rebuild: (scope: AppScope, extent: AggregateExtent, step: AppStep) => Promise<number | null>;
  /** 未実行のときの理由（履歴の画面の表示） */
  skipped?: string;
}>;

/**
 * 受ける経路の処理
 * - accept: 要求の中で署名を検証して本文を出来事に分ける。書き込みをしない（送り手の待ち時間に入るため、口の呼び出しは署名の検証だけにする）
 * - process: 受け付けた出来事を1件処理する（応答の後とキューで呼ぶ。届く順は出来事の順と限らず、何度呼ばれても同じ結果にする）
 */
export type AppInboundHandler = Readonly<{
  accept: (scope: AppScope, request: AppInboundRequest) => Promise<AppInboundAccepted>;
  // メソッドの形にして、アプリが accept で作った出来事の型で受けられるようにする（コアは accept の出来事をそのまま渡す）
  process(scope: AppScope, event: AppInboundEvent, receipt: AppInboundReceipt): Promise<AppInboundOutcome | void>;
}>;

/** 経路の宣言の表（キーは宣言の名前） */
export type AppRouteDeclarations = Readonly<Record<string, AppRouteDeclaration>>;
/** 公開の API の経路の宣言の表（キーは宣言の名前） */
export type AppDeliveryRouteDeclarations = Readonly<Record<string, AppDeliveryRouteDeclaration>>;

/**
 * 宣言の名前ごとの処理の持ち方（名前を絞らない型は任意の名前、宣言がなければ持たず、宣言があれば全部を持つ）
 * - 名前の過不足は型で落ち、型を通らない組み立てもコードの入口の組み立てで例外にする
 */
type NamedHandlers<Field extends string, Names, Handlers> = string extends Names ? Readonly<{ [F in Field]?: Handlers }> : [Names] extends [never] ? Readonly<{ [F in Field]?: never }> : Readonly<{ [F in Field]: Handlers }>;

/** 宣言の表の名前ごとの処理 */
type RouteHandlersOf<R extends AppRouteDeclarations> = { readonly [K in keyof R]: AppRouteHandler<R[K]> };
type DeliveryRouteHandlersOf<D extends AppDeliveryRouteDeclarations> = { readonly [K in keyof D]: AppDeliveryRouteHandler<D[K]> };

/** 定義の設定値、経路の宣言、コレクションの型（C は tunasand types --app の AppCollections） */
type SettingsOf<A extends AppDefinition> = ReturnType<A['settings']['parse']>;
type CollectionsOf<A extends AppDefinition> = NonNullable<A['types']>['collections'];

/**
 * 定義 A のサーバーの側の内容（routes と deliveryRoutes のキーと処理の入力の型は A の宣言から、保存の値の型は A の AppCollections から決まる）
 * - 結び付きはすべて宣言の名前のキー（経路は宣言の名前、jobs は schedules の name、aggregates は集計のコレクション、saveChecks と rules はコレクション、publishChecks は publish_checks の ID、
 *   indicators は route の指標の名前、recordListValues は list_values の key、sitePages は site_pages の path、inbound は inbound の name、provides はポート、on はイベントの種類）
 */
export type AppServerParts<A extends AppDefinition = AppDefinition> = NamedHandlers<'routes', keyof A['routes'], RouteHandlersOf<A['routes']>> &
  NamedHandlers<'deliveryRoutes', keyof A['deliveryRoutes'], DeliveryRouteHandlersOf<A['deliveryRoutes']>> &
  AppServerOtherParts<CollectionsOf<A>>;

/** AppServerParts の名前つきの部品 */
type NamedPart = 'routes' | 'deliveryRoutes' | 'sitePages' | 'jobs' | 'aggregates' | 'saveChecks' | 'rules' | 'publishChecks' | 'indicators' | 'recordListValues' | 'inbound' | 'on';

/**
 * 定義 A の部品 P の名前 N の処理の型（別のモジュールに書く処理の型。例: AppPartOf<typeof app, 'routes', 'page'>）
 */
export type AppPartOf<A extends AppDefinition, P extends NamedPart, N extends keyof NonNullable<AppServerParts<A>[P]>> = NonNullable<NonNullable<AppServerParts<A>[P]>[N]>;

type AppServerOtherParts<C> = Readonly<{
  /** サイトのページの処理（キーはマニフェストの site_pages の path） */
  sitePages?: Readonly<Record<`/${string}`, AppSitePage>>;
  /** 定期の処理（キーはマニフェストの schedules の名前。一度だけの処理は schedules にない名前） */
  jobs?: Readonly<Record<string, AppJob>>;
  /** 集計の作り直し（キーはマニフェストの集計のコレクションの名前） */
  aggregates?: Readonly<Record<string, AggregateRebuild>>;
  /**
   * 保存の前の検査（キーはマニフェストの checks の save_check のコレクションの名前。値の型は C のそのコレクションのレコードの型）
   * scope は読み取りだけで、書き込みと外への要求は失敗する。並行する書き込みとの競合で、同じ依頼を2回以上受けることがある
   */
  saveChecks?: SaveChecksPart<C>;
  /**
   * 仮の出来事で動くものの数（POST /v0/events:preview と、ラベルの付け外しの応答。数が0のものは返さない）
   * scope は読み取りだけで、書き込みと外への要求は失敗する
   */
  preview?: (scope: AppScope, preview: AppEventPreview) => Promise<readonly AppEventEffect[]>;
  /**
   * コレクションの提出・公開の前の規則（キーはコレクションの id かマニフェストのコレクションの名前、コアの規則の後に点検）
   * 名前のキーは、マニフェストの checks にそのコレクションの publish_check の宣言が要る
   */
  rules?: Readonly<Record<string, readonly Rule<RecordRuleContext>[]>>;
  /** 提供する公開の前の検査（キーはマニフェストの publish_checks の ID。コレクションが publish_checks に ID を宣言したときだけ掛かる） */
  publishChecks?: Readonly<Record<string, AppPublishCheck>>;
  /** 編集中の版を受け付けるコレクションの id（公開が承認の人に、公開中のレコードの保存と変更の破棄を許す） */
  draftCollections?: (scope: AppScope) => Promise<readonly string[]>;
  /** route の指標の値（キーはマニフェストの route の指標の名前。経路の宣言は定義がマニフェストの route から作る、AppIndicatorHandler） */
  indicators?: Readonly<Record<string, AppIndicatorHandler>>;
  /** 管理の API のレコードの一覧の行に付ける値（キーはマニフェストの list_values の key。キーの前に_を付けた名前で行に付ける、AppRecordListValues） */
  recordListValues?: Readonly<Record<string, AppRecordListValues>>;
  /** 提供するポートの処理（マニフェストの provides で route を持たないポート） */
  provides?: Readonly<{
    [MESSAGE_PORT]?: AppMessageProvider;
    [PAYMENT_PORT]?: AppPaymentProvider;
    [HOSTING_PORT]?: AppHostingProvider;
    [CALENDAR_PORT]?: AppCalendarProvider;
    [SEARCH_PORT]?: AppSearchProvider;
    [SPEECH_TO_TEXT_PORT]?: AppTranscriptionProvider;
    [IMAGE_GENERATION_PORT]?: AppImageGenerationProvider;
    [TEXT_TO_SPEECH_PORT]?: AppSpeechProvider;
  }>;
  /** 外のサービスから受ける経路の処理（キーはマニフェストの inbound の name。主体はインストール済みアプリ自身、appInbound.ts） */
  inbound?: Readonly<Record<string, AppInboundHandler>>;
  /**
   * 送信の部品（マニフェストで mail.send を宣言したアプリだけ。appMail.ts）。コアがメールの関門の後に、ctx.mail.send を呼んだアプリ自身の部品を呼ぶ
   * egress は送信の部品の印（outbound の mail_transport）の宣言にも送れる外への要求
   */
  mailTransport?: (scope: AppScope, mail: OutgoingMail, egress: MailTransportEgress) => Promise<MailTransportOutcome>;
  /** 受けたメールの記録（受信の処理の遷移の mail を、コアが確定の後に受けたチャネルを添えて渡す。主体はインストール済みアプリ自身、例外はコアの再試行） */
  inboundMail?: (scope: AppScope, mail: AppInboundMail) => Promise<void>;
  /**
   * 受けるイベント（キーは種類。失敗は送り直すので、何度呼ばれても同じ結果にする）
   * - AppEventName の種類はマニフェストの events で購読したものだけが届く（購読のない種類を書くと組み立てで失敗する）
   * - 一括のインポートの中の出来事は record.saved のほかは届かない
   * - ポートの出来事（message.*、calendar.*、search.*）は、購読に加えてマニフェストの uses でそのポートを宣言したアプリだけ
   */
  on?: AppEventHandlers<C>;
  /** アプリの予定の時刻に呼ぶ処理（AppSchedulePort の wakeAt。取りこぼしても毎日の定期の処理が呼ぶので、何度呼ばれても同じ結果にする） */
  onSchedule?: (scope: AppScope, call: AppScheduleCall) => Promise<void>;
}>;

/**
 * route の指標の値（呼んだ人の資格の文脈で、期間の順の値を返す。呼んだ人に読めない元があれば forbidden）
 * - 人数と件数は整数、十進数の合計は10進の文字列。区切りの全体の値はコアがマニフェストの over で求める
 */
export type AppIndicatorHandler = (ctx: AppContext, ranges: readonly IndicatorRange[]) => Promise<readonly IndicatorValue[] | 'forbidden'>;

/**
 * 管理の API のレコードの一覧の行に付ける値（一覧の1ページごとに、呼んだ人の資格の文脈で1回呼ぶ。人の代理のアプリの要求では呼ばない）
 * - collection はコレクションの id、records はページの行、can は呼んだ人のコレクションの viewer_can
 * - 戻り値はレコードの id → 値。値のないレコードには付けない。読み取りはページの行の ID で1つにまとめる
 */
export type AppRecordListValues = (ctx: AppContext, list: Readonly<{ collection: string; records: readonly AppListedRecord[]; can: readonly string[] }>) => Promise<ReadonlyMap<string, unknown>>;

/** AppServerParts の on の種類ごとの受け手（C は tunasand types --app の AppCollections） */
export type AppEventHandlers<C = Record<never, never>> = { readonly [T in AppEventName]?: (scope: AppScope, event: AppEvent<T, C>) => Promise<void> };

/**
 * メッセージのポートのプロバイダーの処理
 * - send: コアが能力、テスト環境、同意と抑止を確かめた後に呼ぶ。宛先の解決と内容の検査はプロバイダー。一時的な失敗は例外
 *   外部のサービスの冪等の鍵は idempotencyKeyOf(scope)（コアが要求の鍵から作る。同じ送信の再送で同じ値）
 * - channel: 送るチャネル（依頼の channel_id のチャネルか、プロジェクトの既定のチャネル）。channel_kinds で送信の種類を宣言しないプロバイダーは null
 * - fetchContent: 受信の画像と動画の本体の参照（content）の取得。コアの取り込みが呼ぶ。channel は受けたチャネル。一時的な失敗は例外
 * - markRead: 受信の既読の値（read_mark）で既読を付ける。コアがテスト環境を確かめた後に呼ぶ。なければ既読を持たないチャネル
 */
export type AppMessageProvider = Readonly<{
  send: (scope: AppScope, request: ProviderSendRequest, channel: AppChannel | null) => Promise<MessageProviderResult>;
  fetchContent?: (scope: AppScope, request: MessageContentRequest, channel: AppChannel | null) => Promise<MessageContentResult>;
  markRead?: (scope: AppScope, readMark: string, channel: AppChannel) => Promise<MessageProviderReadResult>;
}>;

/**
 * カレンダーのポートのプロバイダーの処理（calendarPort.ts。コアがチャネルと送信のモードを確かめた後に呼ぶ）
 * - channels と channel は、このインストールに結んだカレンダーの能力のあるチャネル
 * - readBusy: チャネルごとの予定のある区間。外部のサービスがカレンダーごとに失敗を返したチャネルは null
 * - upsertEvent: 同じ鍵は同じ予定を更新する。deleteEvent: ない予定の削除は成功。listEvents: 鍵を持つ予定だけ
 * - 外部のサービスの失敗は CalendarResult の ok: false（一時的か恒久的）で返す
 */
export type AppCalendarProvider = Readonly<{
  readBusy: (scope: AppScope, channels: readonly AppChannel[], range: CalendarRange) => Promise<CalendarResult<CalendarBusy>>;
  upsertEvent: (scope: AppScope, channel: AppChannel, key: string, event: CalendarEventInput) => Promise<CalendarResult<CalendarWritten>>;
  deleteEvent: (scope: AppScope, channel: AppChannel, key: string) => Promise<CalendarResult<void>>;
  listEvents: (scope: AppScope, channel: AppChannel, range: CalendarRange) => Promise<CalendarResult<readonly CalendarListedEvent[]>>;
}>;

/**
 * 検索の実績のポートのプロバイダーの処理（searchPort.ts。コアがチャネル、送信のモード、条件の形を確かめた後に呼ぶ）
 * - channel は、このインストールに結んだ検索の能力のあるチャネル
 * - readPerformance: 確定した値だけを、クリック数の多い順に query.limit 行まで返す
 * - inspectUrl: 任意。ないプロバイダーのチャネルの検査は、コアが unsupported を返す
 * - 外部のサービスの失敗は SearchResult の ok: false（一時的か恒久的）で返す
 */
export type AppSearchProvider = Readonly<{
  readPerformance: (scope: AppScope, channel: AppChannel, query: SearchPerformanceQuery) => Promise<SearchResult<SearchPerformance>>;
  inspectUrl?: (scope: AppScope, channel: AppChannel, url: string) => Promise<SearchResult<SearchUrlInspection>>;
  /** 接続のアカウントが読めるプロパティ（connectionId はこのアプリが定義した接続の種類の、有効な接続。外への要求はチャネルの口の connectionEgress） */
  properties?: (scope: AppScope, connectionId: string) => Promise<SearchResult<readonly SearchProperty[]>>;
}>;

/**
 * 決済のポートのプロバイダーの処理（コアがオファー、価格、購入者を確かめた後に呼ぶ）
 * - checkout: 支払いの画面の URL を作る。外部の価格は request.price.lookup_key で対応づけ、なければ作る。決済のアカウントが受け取れない状態なら refused
 * - portal: 購入者の顧客の支払いの画面（解約、支払い方法、領収書）の URL を作る
 * - confirm: 申し込みを取り直し、依頼の人、環境、チャネルの申し込みなら ctx.payments で反映して状態を返す（ほかは null）
 * - changeSubscription: 購読の価格を替える（timing の now はすぐに差額を請求、period_end は期間の終わりに日割りなし）。反映は受信で行う
 * - channel: 依頼の決済のチャネル（依頼の channel_id のチャネルか、プロバイダーの決済の種類の既定のチャネル）
 * - 外部のサービスの一時的な失敗は例外
 * - checkout と changeSubscription の外部のサービスの冪等の鍵は idempotencyKeyOf(scope)（コアが要求の鍵から作る。同じ依頼の再送で同じ値）
 */
export type AppPaymentProvider = Readonly<{
  checkout: (scope: AppScope, request: PaymentCheckoutRequest, channel: AppChannel) => Promise<PaymentCheckout>;
  portal: (scope: AppScope, request: PaymentPortalRequest, channel: AppChannel) => Promise<Readonly<{ url: string }>>;
  confirm: (scope: AppScope, request: PaymentConfirmRequest, channel: AppChannel) => Promise<PaymentConfirmResult>;
  changeSubscription: (scope: AppScope, request: PaymentSubscriptionChangeRequest, channel: AppChannel) => Promise<void>;
}>;

/**
 * ホスティングのポートのプロバイダーの処理（外部のホスティング先のアプリ。hostingPort.ts）
 * - コアが割り当て、権限、同意、改訂の番号、ドメインの所有の確認を確かめた後に呼ぶ
 * - setDomain は能力 hosting.auto_domain を宣言したプロバイダーだけ
 * - 外部のサービスの一時的な失敗は例外
 */
export type AppHostingProvider = Readonly<{
  deploy: (scope: AppScope, request: HostingPortDeployRequest) => Promise<HostingPortDeployResult>;
  activate: (scope: AppScope, request: HostingPortActivateRequest) => Promise<void>;
  setDomain?: (scope: AppScope, request: HostingPortDomainRequest) => Promise<HostingPortDomainResult>;
  remove: (scope: AppScope, request: HostingPortRemoveRequest) => Promise<void>;
  status: (scope: AppScope, request: HostingPortStatusRequest) => Promise<HostingPortStatus>;
}>;

/**
 * 決済の口（反映と手数料の条件は決済のポートのプロバイダーだけ。paymentPort.ts）
 * - 主体はインストール済みアプリ自身で、許可はマニフェストの能力 `@end_users` の `write_entitlements`
 * - channel_id はこのインストールに結んだ、決済の能力のあるチャネルだけ（ほかは app_channel_undeclared）
 * - 拒否は AppPortError
 */
export type AppPaymentsPort = Readonly<{
  reflectSubscription: (scope: AppScope, reflection: SubscriptionReflection) => Promise<AppPortResult<ReflectionResult>>;
  /** 決済の記録の反映（支払い1回ごと。買い切りはコアが権利を付けて終える。継続は購読の反映の後に呼ぶと、記録をその購読に結ぶ） */
  reflectPayment: (scope: AppScope, reflection: PaymentReflection) => Promise<AppPortResult<ReflectionResult>>;
  /** この環境のプロジェクトの今のプラットフォームの手数料の条件（率、返金と異議の戻し方。続いている購読の率を揃えるときと、返金と異議の受信で読む） */
  platformFee: (scope: AppScope) => Promise<AppPortResult<Immutable<W.PlatformFee>>>;
  /**
   * エンドユーザーの代理の呼び出しの操作（paymentPort.ts の「エンドユーザーの画面の決済の口」。scope は配信の経路の ctx.scope）
   * - 本人のない scope は forbidden（target は end_user）。アプリの実効の同意に `@end_users` の purchase が要る
   * - offers と account は決済のポートを使うアプリだけ
   * - ほかはポートの利用に申し込みの画面の能力（PAYMENT_CHECKOUT_CAPABILITY）を宣言したアプリだけ
   * - 宣言のないアプリの呼び出しは UsageError の app_port_undeclared
   * - 拒否のコードは公開の API の申し込みと同じ（payment_not_accepting、already_entitled、payment_customer_missing など）
   */
  offers: (scope: AppScope, filter?: SaleOfferFilter) => Promise<AppPortResult<readonly Immutable<W.Offer>[]>>;
  account: (scope: AppScope) => Promise<AppPortResult<PaymentAccount>>;
  checkout: (scope: AppScope, request: Immutable<Omit<W.CheckoutPaymentsData['body'], 'end_user_id'>>, options?: AppCallOptions) => Promise<AppPortResult<Immutable<W.PaymentPage>>>;
  confirm: (scope: AppScope, checkoutRef: string) => Promise<AppPortResult<Readonly<{ state: PaymentConfirmState }>>>;
  portal: (scope: AppScope, returnUrl: string) => Promise<AppPortResult<Immutable<W.PaymentPage>>>;
  changeSubscription: (scope: AppScope, change: Immutable<Omit<W.SwitchPaymentsPlanData['body'], 'end_user_id'>>, options?: AppCallOptions) => Promise<AppPortResult<Readonly<{ timing: SubscriptionChangeTiming }>>>;
}>;

/** 占有するレコード（client は持ち主を示す値。レコードの書き込みのクエリ hold と同じ値の書き込みは止めない） */
export type AppHoldTarget = Immutable<gen.AppHoldTarget>;

/**
 * アプリ用の状態の置き場（インストール済みアプリごとのキーと値。個人情報を入れない、業務のデータは宣言のコレクションに置く）
 * - 値は JSON にできる値。get はないキーで null
 * - getMany は複数のキーの値を1回で読む（ないキーは null。キーの数は keysMax まで、超えると invalid_input で target は keys）
 * - 空か長いキーと大きい値は invalid_input（target は key か value）
 * - キーの数の上限は invalid_state（reason は app_state_keys_full）
 * - hold と release はレコードの占有。経路を呼んだ人の操作として、その人が更新できるレコードだけを占有する
 * - hold の held が false ならほかの占有があり、holder はその人の表示名
 * - 規則の scope（DB だけの文脈）では get と getMany だけを使える（ほかは app_scope_without_bindings）
 */
export type AppStatePort = Readonly<{
  get: (scope: AppScope, key: string) => Promise<AppPortResult<unknown>>;
  getMany: (scope: AppScope, keys: readonly string[]) => Promise<AppPortResult<Readonly<Record<string, unknown>>>>;
  set: (scope: AppScope, key: string, value: unknown) => Promise<AppPortResult<void>>;
  delete: (scope: AppScope, key: string) => Promise<AppPortResult<void>>;
  hold: (scope: AppScope, target: AppHoldTarget) => Promise<AppPortResult<Readonly<{ held: boolean; holder: string | null }>>>;
  release: (scope: AppScope, target: AppHoldTarget) => Promise<AppPortResult<void>>;
}>;

/**
 * アプリの口の結果（ok で分ける Result の形に、拒否の params と issues を足したもの）
 * - 呼ぶ側の誤りは APP_USAGE_ERRORS の UsageError、一時的な失敗は例外で、結果にしない
 */
export type AppPortResult<T> = Readonly<{ ok: true; value: T }> | AppPortFailure;

/** records の口が返すコレクション K のレコード（C にある名前は C[K]、ほかは AppRecord） */
export type AppRecordOf<C, K extends string> = K extends keyof C ? C[K] : AppRecord;

/**
 * 業務のデータの読み書きの口（collection はマニフェストのコレクションの名前）
 * - 主体はインストール済みアプリ自身で、変更の履歴と操作の履歴にインストールが残る。権限はマニフェストの宣言のコレクションだけ
 * - 規則・保存前の検査・削除の可否と on_delete は、人の操作と同じ書き込みの入口が当てる
 * - update は送った項目だけを置き換える
 * - when の対象を読む主体は、同梱のアプリの管理の API の経路では呼んだ人、ほかはアプリ自身
 * - 規則の scope（DB だけの文脈）では使えない（app_scope_without_bindings）
 * - 保存前の検査の scope では読み取り（list、get、query、find）だけを使う
 * - C は tunasand types --app が生成する AppCollections。読み取りは C にある名前のレコードを C[K] で返し、ほかの名前とコレクションの id は AppRecord
 */
export type AppRecordsPort<C = Record<never, never>> = Readonly<{
  list: <K extends string>(scope: AppScope, collection: K, page?: AppPageRequest) => Promise<AppPortResult<AppRecordPage<AppRecordOf<C, K>>>>;
  get: <K extends string>(scope: AppScope, collection: K, id: string) => Promise<AppPortResult<AppRecordOf<C, K> | null>>;
  /** ID の列のレコード（get と同じ値で ID の順。ないものと読めないものは除き、重なりは1件にする。ids は APP_RECORD_QUERY_LIMITS.valuesMax 件まで、集計のコレクションは invalid_state） */
  getMany: <K extends string>(scope: AppScope, collection: K, ids: readonly string[]) => Promise<AppPortResult<readonly AppRecordOf<C, K>[]>>;
  /** where と range の絞り込みの1ページ（where の条件は走査した行に当て、外れた行も走査の数に入る） */
  query: <K extends string>(scope: AppScope, collection: K, query: AppRecordQuery & AppPageRequest) => Promise<AppPortResult<AppRecordPage<AppRecordOf<C, K>>>>;
  /**
   * 一意の組（コレクションの宣言 unique か、unique を付けたエンドユーザーへの参照のフィールド）の値で1件
   * - values のキーは組の項目と同じ集合。合う組がなければ invalid_input、読めないかなければ null
   */
  find: <K extends string>(scope: AppScope, collection: K, values: Readonly<Record<string, string | number>>) => Promise<AppPortResult<AppRecordOf<C, K> | null>>;
  create: (scope: AppScope, collection: string, values: Readonly<Record<string, unknown>>, when?: AppWriteCondition, options?: AppWriteOptions) => Promise<AppPortResult<Readonly<{ id: string }>>>;
  /**
   * レコードと、それを参照するレコードを1つの確定で作る（どれかが拒まれれば何も作らない）
   * - linked の field は、linked のコレクションの、collection への1つの値の参照の項目で、値は作るレコードの ID になる
   * - 結果の linked は linked と同じ順の ID。エンドユーザーの文脈では使えない（app_record_condition_end_user）
   */
  createLinked: (scope: AppScope, collection: string, values: Readonly<Record<string, unknown>>, linked: readonly AppLinkedRecord[]) => Promise<AppPortResult<Readonly<{ id: string; linked: readonly string[] }>>>;
  update: (scope: AppScope, collection: string, id: string, values: Readonly<Record<string, unknown>>, when?: AppWriteCondition, options?: AppWriteOptions) => Promise<AppPortResult<void>>;
  delete: (scope: AppScope, collection: string, id: string) => Promise<AppPortResult<void>>;
  /**
   * 受け付けで読む、宣言の外のコレクションのレコードの値（AppRecordIntake。collection はコレクションの id）
   * - 型 end_user の項目を持つコレクションだけで、ほかのコレクションとないレコードは null
   * - マニフェストの events で record.saved を購読し、そのコレクションを読めるインストールだけ（ほかは forbidden の結果で、params.target はコレクション）
   * - 宣言のない名前は app_collection_undeclared
   */
  intake: (scope: AppScope, collection: string, id: string) => Promise<AppPortResult<AppRecordIntake | null>>;
  /** マニフェストのコレクションのこの環境の id（利用者の権限で管理の API を呼ぶとき、権限の表と作成の依頼のキー。宣言のない名前は app_collection_undeclared） */
  collectionId: (scope: AppScope, collection: string) => Promise<string>;
  /** マニフェストの役割が結び付いているか（任意の役割を導入先が使わないときは false。false の役割の読み書きは app_collection_undeclared） */
  bound: (scope: AppScope, collection: string) => Promise<boolean>;
  /** 集計のコレクションの range の行を rows で置き換える（range が null は全体。集計でないコレクションは invalid_state、利用者の書き込みは集計に効かない） */
  rebuild: (scope: AppScope, collection: string, range: AggregateRange | null, rows: readonly AggregateValues[]) => Promise<AppPortResult<number>>;
  /** 集計のコレクションの行を次元でまとめる（by は宣言の次元と時刻のフィールドだけ、集計でないコレクションは invalid_state） */
  rollup: (scope: AppScope, collection: string, rollup: AggregateRollup) => Promise<AppPortResult<readonly AggregateValues[]>>;
}>;

/**
 * エンドユーザーの操作の口
 * - 主体はインストール済みアプリ自身で、操作の履歴にインストールが残る
 * - 許可はマニフェストの能力 `@end_users` の `update_status`（setStatus）、`delete`（erase）、`ensure`（ensure）、
 *   `read_identities`（findBySubject、subjectOf、holdersOf、linkedAt）、
 *   `write_consents`（recordConsent、setChannelBlock）、
 *   `read_state`（entitlements、segmentPeople、segmentCount、segmentMatch）、
 *   `check_condition`（conditionMatch）、
 *   `write_entitlements`（grantEntitlement、changeEntitlement、endEntitlement）、
 *   `update`（attachLabel、detachLabel）
 * - setLinkProfile は ensure と同じ能力と発行者の組の制限で、紐付けに連携のプロフィール（名前と画像の URL）を置く
 *   エンドユーザーの表示名とアイコンは、スタッフが入れた名前がなければ最初の紐付けのプロフィールから決まる。紐付けがなければ not_found
 * - 権利の操作は公開の API の /v0/end-users/{id}/entitlements と同じ操作。付与の出どころはこのインストール
 *   変えられるのは自分が付けた権利だけ（ほかは forbidden）
 *   grantEntitlement の key は冪等キーで、同じキーは前の権利を返す。changeEntitlement は version の一致が要る（違えば version_conflict）
 * - setStatus は同じ状態なら何もしない。erase は本人の削除の求めと同じ戻せない削除（結果は公開の API と同じ held）
 * - ensure・findBySubject・subjectOf・holdersOf は、このインストールがマニフェストの identities で登録した
 *   issuer と audience の組だけ（ほかは end_user_identity_unregistered）。ensure は紐付けがなければエンドユーザーを作り、セッションは出さない
 *   紐付けの出どころは channel（チャネルの署名つきのイベントで得た、確認済みの紐付け）で、同じ外部 ID のログインで login になる
 * - recordConsent・setChannelBlock は、このインストールに結んだ、マニフェストの channel_kinds の種類のチャネルの ID だけ（ほかは
 *   app_channel_undeclared）。同意とブロックはチャネルごと。記録の取り方は opt_in で、チャネルのアプリの記録を本人の証明とする（チャネルが署名などで確かめた
 *   本人の操作を受けて呼ぶ）。本人の証明つきの opt_in の granted はブロックを外す
 */
export type AppEndUsersPort = Readonly<{
  setStatus: (scope: AppScope, endUserId: string, status: EndUserStatus) => Promise<AppPortResult<void>>;
  erase: (scope: AppScope, endUserId: string) => Promise<AppPortResult<EndUserErasure>>;
  /** entry は人を作るときの入口のメタ情報（きっかけは自分のマニフェストの entry_triggers の key。作らなかったときは使わない） */
  ensure: (scope: AppScope, identity: AppEndUserIdentity, entry?: AppEntryNote) => Promise<AppPortResult<Readonly<{ end_user: Immutable<W.EndUser>; created: boolean }>>>;
  /** 紐付けの連携のプロフィールを置き換える（null は消す）。能力は `ensure` */
  setLinkProfile: (scope: AppScope, identity: AppEndUserIdentity, profile: AppLinkProfile) => Promise<AppPortResult<void>>;
  /** 連携状態の変化の履歴に1件足す（追記だけ。同じきっかけと出来事の ID は足さない）。能力は `ensure` */
  noteLink: (scope: AppScope, endUserId: string, entry: AppEntryNote) => Promise<AppPortResult<void>>;
  findBySubject: (scope: AppScope, identity: AppEndUserIdentity) => Promise<AppPortResult<string | null>>;
  subjectOf: (scope: AppScope, endUserId: string, issuer: AppEndUserIssuer) => Promise<AppPortResult<string | null>>;
  /** 発行者の組の確認済みの紐付けを持つ人の id（紐付けの古い順） */
  holdersOf: (scope: AppScope, issuer: AppEndUserIssuer) => Promise<AppPortResult<readonly string[]>>;
  /**
   * 人が発行者の組の確認済みの紐付けを持った日時（ISO 8601。紐付けがなければ null）
   * - 最も古い紐付けの作成の日時。取り込みが作った紐付けは人の作成の日時（取り込みは元の日時を人に持たせ、紐付けの作成の日時は取り込みの日時になるため）
   * - 外部のサービスでの出来事の日時が分からないときの近似（例: 前から友だちの人の追加の日時）
   */
  linkedAt: (scope: AppScope, endUserId: string, issuer: AppEndUserIssuer) => Promise<AppPortResult<string | null>>;
  /**
   * メールアドレスの確認のコードを発行する。能力は `ensure`
   * - 回答（collection と record_id）: 匿名のフォームの送信で作った未確認の人に、回答のメールアドレスで発行する
   *   フォームの宣言の confirm_email のフォームで、回答の人の項目の人が未確認のときだけ。アドレスごとの回数の上限を超えたときも null
   * - スタッフの依頼（end_user.email_confirmation_requested の相手の人と request_id）: 依頼で書いた確認待ちのアドレスで発行し直す
   *   確認待ちのアドレスがなければ null
   * - 同じ人への発行し直しは前の未使用のコードを取り消す
   */
  issueEmailConfirmation: (scope: AppScope, source: AppEmailConfirmationSource) => Promise<AppPortResult<AppEmailConfirmation | null>>;
  /** 確認のメールの返信でアドレスを確かめる（address は認証を通った送り主。コードの人の確認待ちのアドレスと合えば confirmed が true）。能力は `ensure` */
  confirmEmail: (scope: AppScope, reply: Readonly<{ code: string; address: string }>) => Promise<AppPortResult<Readonly<{ confirmed: boolean }>>>;
  recordConsent: (scope: AppScope, endUserId: string, consent: Immutable<Pick<W.CreateEndUserConsentData['body'], 'channel' | 'purpose' | 'state' | 'key'>>) => Promise<AppPortResult<void>>;
  setChannelBlock: (scope: AppScope, endUserId: string, channelId: string, blocked: boolean) => Promise<AppPortResult<void>>;
  entitlements: (scope: AppScope, endUserId: string) => Promise<AppPortResult<readonly EndUserEntitlementView[]>>;
  grantEntitlement: (scope: AppScope, endUserId: string, grant: Immutable<W.CreateEndUserEntitlementData['body']>) => Promise<AppPortResult<EndUserEntitlementView>>;
  changeEntitlement: (scope: AppScope, endUserId: string, entitlementId: string, period: Immutable<W.UpdateEndUserEntitlementData['body']>) => Promise<AppPortResult<EndUserEntitlementView>>;
  endEntitlement: (scope: AppScope, endUserId: string, entitlementId: string) => Promise<AppPortResult<EndUserEntitlementView>>;
  /** ラベルを付ける（付いていれば attached が false で何もしない）。能力は `update` */
  attachLabel: (scope: AppScope, endUserId: string, labelId: string) => Promise<AppPortResult<Readonly<{ attached: boolean }>>>;
  /** ラベルを外す（付いていなければ detached が false で何もしない）。能力は `update` */
  detachLabel: (scope: AppScope, endUserId: string, labelId: string) => Promise<AppPortResult<Readonly<{ detached: boolean }>>>;
  /** 保存したセグメントに当たる有効な人の ID のページ（ID の順。次のページは next を after に渡す。終わりは next が null）。能力は `read_state` */
  segmentPeople: (scope: AppScope, segmentId: string, page: Readonly<{ after: string | null; limit: number }>) => Promise<AppPortResult<Readonly<{ ids: readonly string[]; next: string | null }>>>;
  /** 保存したセグメントに当たる有効な人の数。能力は `read_state` */
  segmentCount: (scope: AppScope, segmentId: string) => Promise<AppPortResult<number>>;
  /** 1人が保存したセグメントに当たるか（状態が有効でない人は当たらない）。能力は `read_state` */
  segmentMatch: (scope: AppScope, segmentId: string, endUserId: string) => Promise<AppPortResult<boolean>>;
  /**
   * 1人がアプリの定義の中の条件に当たるか（状態が有効でない人は当たらない）。能力は `check_condition`
   * - 保存したセグメントと同じく、レコードの述語をアプリの読める範囲で絞らない。条件の誤りは invalid_input
   */
  conditionMatch: (scope: AppScope, condition: SegmentCondition, endUserId: string) => Promise<AppPortResult<boolean>>;
}>;

/**
 * ファイルの読み出しの口
 * - read: 宣言のコレクション（既存に当てたものを含む）のレコードの、宣言した1つのファイルの項目が指すファイルの実体
 *   レコードはインストール済みアプリ自身の読み取りの判定を通す。読めない・ないレコードと空の項目は null
 * - 画像はメタ情報（位置など）をマスクした実体。マスクできない画像は null
 * - 宣言のないコレクションと項目、繰り返しの項目は app_collection_undeclared。上限を超える実体は file_too_large
 * - sign: 宣言したファイルか本文の項目が指すファイル file の配信の URL
 *   レコードは口の主体の読み取りを通す（エンドユーザーの代理なら本人の権利と本人のレコード）
 *   提供の範囲を限ったファイルはプロジェクトの署名の鍵で署名し、本体を暗号化したファイルは復号して返す配信 API の短い期限の URL、全員に提供するファイルは署名のない URL
 *   署名できなければ拒否: 読めないレコードと項目が指さないファイルは not_found、公開中でないファイルは invalid_state の not_published、
 *   鍵のないプロジェクトは invalid_state の signing_key_missing、配信の構成がなければ not_configured
 *   expires_in_sec は期限までの秒（既定と上限はコアが決める）
 */
export type AppFilesPort = Readonly<{
  read: (scope: AppScope, target: Readonly<{ collection: string; record: string; field: string }>) => Promise<AppPortResult<Blob | null>>;
  sign: (scope: AppScope, target: Readonly<{ collection: string; record: string; field: string; file: string }>, options?: Immutable<Pick<W.SignFileData['body'], 'expires_in_sec'>>) => Promise<AppPortResult<string>>;
}>;

/**
 * アプリの秘密値の口（マニフェストの secrets で宣言したキーだけ。値は返さない）
 * - verifyHmac: 秘密値を鍵にした HMAC の署名の検証（定数時間で比較。未設定は false）
 * - configured: 値が入力済みか
 * - 宣言にないキーは app_secret_undeclared の UsageError
 */
export type AppSecretsPort = Readonly<{
  verifyHmac: (scope: AppScope, key: string, check: AppHmacCheck) => Promise<AppPortResult<boolean>>;
  configured: (scope: AppScope, key: string) => Promise<AppPortResult<boolean>>;
}>;

/**
 * 通知を書く口（メールの件名と本文はコアの定型で、レコードの値を含めない）
 * - アカウントの宛先は、メンバーか、宛先のアカウントの権限でそのレコードを読めるかを確かめてから書く。例外にせず結果で返す（@members は空の結果）
 * - コレクションがないかアプリが読めないコレクションは app_collection_undeclared の UsageError、宛先の数の超過とキーの長さの超過は invalid_input
 */
export type AppNotifyPort = (scope: AppScope, request: AppNotifyRequest) => Promise<AppPortResult<readonly AppNotifyResult[]>>;

/** 通知を解消する口（key はアプリの通知のキー、accounts を渡すとその宛先の通知だけ。結果は解消した数） */
export type AppResolveNoticesPort = (scope: AppScope, request: Readonly<{ key: string; accounts?: readonly string[] }>) => Promise<AppPortResult<number>>;

/**
 * メッセージのポートの口（マニフェストの uses と provides の宣言の範囲だけ）
 * - send: 使う側の送信。宣言の能力の外は rejected、テスト環境、同意なし、抑止は skipped で、プロバイダーを呼ばない
 *   送信のモードを決められない実行は unavailable（送り直す）
 * - received: プロバイダーの受信。使う側のアプリの on に渡し、本文を保存しない
 *   形の誤りと結んでいない受信のチャネルは invalid_input、受け手の失敗は例外（チャネルの再送に任せる）
 * - markRead: 使う側の既読。チャネルのプロバイダーに渡す。チャネルがないかプロジェクトのチャネルでなければ invalid_input
 */
export type AppMessagesPort = Readonly<{
  send: (scope: AppScope, request: MessageSendRequest, options?: AppCallOptions) => Promise<AppPortResult<MessageSendResult>>;
  received: (scope: AppScope, input: MessageReceivedInput) => Promise<AppPortResult<void>>;
  markRead: (scope: AppScope, request: MessageReadRequest) => Promise<AppPortResult<MessageReadResult>>;
}>;

/**
 * アプリの予定の口（インストールごとに、次に起こす時刻を1つ持つ）
 * - wakeAt: 時刻 at（ISO 8601）に、AppServerParts の onSchedule を呼ぶ。持っている時刻より遅い時刻は無視し、早い時刻に付け替える
 * - onSchedule は起こす時刻の予定を消してから呼ぶ。次の時刻が残るなら、onSchedule の中で wakeAt を入れ直す
 */
export type AppSchedulePort = Readonly<{ wakeAt: (scope: AppScope, at: string) => Promise<AppPortResult<void>> }>;

/**
 * カレンダーのポートの口（マニフェストの uses と provides の宣言の範囲だけ。calendarPort.ts）
 * - 使う側（uses）: channels と channel はプロジェクトの、カレンダーのポートのプロバイダーのインストールに結んだ、カレンダーの能力のあるチャネル
 *   ほかのチャネルとプロバイダーのないチャネルは permanent。readBusy は同じチャネルと範囲の結果をコアが決める短い間だけ再利用し、
 *   fresh は再利用しない。live の方針でない環境では、プロバイダーを呼ばず、空きは予定なし、書き込みと一覧は test_environment
 * - プロバイダー（provides）: eventChanged と channelStateChanged で受信を出す
 *   channel_id はこのインストールに結んだチャネルだけ（ほかは invalid_input）
 *   受け手の失敗は例外
 * - 宣言のない側の呼び出しは app_port_undeclared の UsageError
 */
export type AppCalendarPort = Readonly<{
  readBusy: (scope: AppScope, channels: readonly string[], range: CalendarRange, options?: Readonly<{ fresh?: boolean }>) => Promise<CalendarResult<CalendarBusy>>;
  upsertEvent: (scope: AppScope, channel: string, key: string, event: CalendarEventInput) => Promise<CalendarResult<CalendarWrite>>;
  deleteEvent: (scope: AppScope, channel: string, key: string) => Promise<CalendarResult<void>>;
  listEvents: (scope: AppScope, channel: string, range: CalendarRange) => Promise<CalendarResult<CalendarListing>>;
  eventChanged: (scope: AppScope, input: CalendarEventChangedInput) => Promise<AppPortResult<void>>;
  channelStateChanged: (scope: AppScope, input: CalendarChannelStateInput) => Promise<AppPortResult<void>>;
}>;

/**
 * 検索の実績のポートの口（マニフェストの uses と provides の宣言の範囲だけ。searchPort.ts）
 * - 使う側（uses）: channel はプロジェクトの、検索のポートのプロバイダーのインストールに結んだ、検索の能力のあるチャネル
 *   ほかのチャネル、プロバイダーのないチャネル、条件の誤り（isSearchPerformanceQuery、URL の字数）は permanent
 *   live の方針でない環境では、プロバイダーを呼ばず test_environment
 * - プロバイダー（provides）: channelStateChanged で受信を出す
 *   channel_id はこのインストールに結んだチャネルだけ（ほかは invalid_input）。受け手の失敗は例外
 * - 宣言のない側の呼び出しは app_port_undeclared の UsageError
 */
export type AppSearchPort = Readonly<{
  readPerformance: (scope: AppScope, channel: string, query: SearchPerformanceQuery) => Promise<SearchResult<SearchPerformanceReading>>;
  inspectUrl: (scope: AppScope, channel: string, url: string) => Promise<SearchResult<SearchInspection>>;
  /** プロジェクトの有効な接続ごとの、読めるプロパティ（チャネルを作る前の候補。一覧を返せるプロバイダーの接続だけ） */
  properties: (scope: AppScope) => Promise<SearchResult<SearchPropertiesReading>>;
  channelStateChanged: (scope: AppScope, input: SearchChannelStateInput) => Promise<AppPortResult<void>>;
}>;

/**
 * 閲覧の記録の口（content-views の公開の操作 POST /v0/apps/content-views/views:record だけが使う）
 * - プロジェクト、資格、閲覧者の接続元はコアが要求から決め、入力から受け取らない。配信 API の経路の外の scope は usage error
 * - 結果: recorded は記録した、duplicate は重複で記録しなかった。回数の上限は rate_limited、記録先のない構成は not_configured
 */
export type AppViewsPort = Readonly<{ record: (scope: AppScope, view: ViewInput) => Promise<AppPortResult<'recorded' | 'duplicate'>> }>;

/** 照らすイベント（受けたイベントか、受け手が覚えた起点の種類、対象、人、data。type ごとに data の形が分かれる。値の解釈は heldEventOf） */
export type AppHeldEvent<T extends AppEventName = AppEventName> = T extends AppEventName ? Pick<AppEvent<T>, 'type' | 'subject' | 'end_user' | 'data'> : never;

/**
 * イベントの口（受けたイベントで動く前に、今の状態で照らす）
 * - holds: 出来事が今も成り立つか。アクティビティはレコードが今も宣言に当たり同じ人か（取り消しは当たらないか）、
 *   ラベルは今も付いているか（解除は付いていないか）、レコードとフォームの受付は今もあるか、人は今の状態が変化の先か。ほかの種類は true
 *   where を渡すと、対象のレコードが今の値でその絞り込みにも当たるか（対象がレコードでなければ当たらない）
 * - times: アクティビティのイベントの、今のレコードの日時（宣言の times の名前ごと。空の項目は null）。今も当たらないアクティビティとほかの種類は null
 */
export type AppEventsPort = Readonly<{
  holds: (scope: AppScope, event: AppHeldEvent, where?: AppRecordFilter) => Promise<boolean>;
  times: (scope: AppScope, event: AppHeldEvent) => Promise<Readonly<Record<string, string | null>> | null>;
}>;

/** 外部の接続の読み込み元（キーは manifest.connections の id） */
export type AppConnections = Readonly<{
  /** サイトが記録した閲覧の日ごとの数（since 以降の日付） */
  'analytics-engine': Readonly<{ daily: (since: string) => Promise<readonly DailyViews[]> }>;
}>;

/** インストールが読めるコンテンツスキーマ（get_schema の応答の schema と、コレクションの id ごとのスキーマから決まる事実 resolved_collections） */
export type ReadableSchema = Readonly<{ schema: CollectionSchema; resolved_collections: Readonly<Record<string, ResolvedCollection>> }>;

/**
 * サーバーの側の組み立ての引数（settingsOf は画面で保存した値を含む設定値、schema は組み立ての時点のコンテンツスキーマとスキーマから決まる事実の ReadableSchema）
 * - collections: マニフェストのコレクションの名前の解決。当てていない、コレクションかフィールドが今のスキーマにない、この環境に入っていなければ null
 * - boundCollectionOf: ほかの同梱のアプリ（app はアプリの id）がマニフェストのコレクションの名前に結んだコレクションの id
 *   入っていない、結んでいない、今のスキーマにない、プロジェクトの文脈の外（規則の scope）なら null。値は読めず、読むのは能力の範囲だけ
 * - resolveSlugs: 配信するコレクションのスラッグか id と、レコードのスラッグを id に
 *   配信の API が出す値だけを返し、配信しないコレクションは null
 * - connection: 外部の接続の読み込み元（この環境で接続していなければ null。接続の状態はコアがこの環境の読み込み元の有無で決める）
 * - readableSchema: 今のコンテンツスキーマのうち、アプリが読めるコレクションと、その resolved_collections（ReadableSchema。結び付いたコレクションと、マニフェストの capabilities の能力で読むコレクション）
 *   能力で読むコレクションは、records の口に名前の代わりにコレクションの id を渡して読む
 * - channelFollows: プロジェクトの動いているチャネルのうち、種類が follow_url を宣言し、設定で URL を解決できたもの（どのアプリのチャネルも。値は公開の値）
 * - siteOrigins: プロジェクトのサイトのうち、公開のオリジンを持つもの（既定のサイトが先）
 * - identify: チャネルの本人確認の往復（AppIdentifyPort）
 */
export type AppServerContext<A extends AppDefinition = AppDefinition> = ServerContext<SettingsOf<A>, CollectionsOf<A>>;

/** 設定値 S とコレクションの型 C のサーバーの側の create の引数 */
type ServerContext<S, C> = AppSetupContext<S> &
  Readonly<{
    settingsOf: (scope: AppScope) => Promise<S>;
    schema: ReadableSchema;
    state: AppStatePort;
    secrets: AppSecretsPort;
    messages: AppMessagesPort;
    /** カレンダーのポート（AppCalendarPort） */
    calendar: AppCalendarPort;
    /** 検索の実績のポート（AppSearchPort） */
    search: AppSearchPort;
    /** イベントの口（AppEventsPort） */
    events: AppEventsPort;
    /** メールの送信とドメイン（AppMailPort） */
    mail: AppMailPort;
    /** アプリのチャネル（AppChannelsPort） */
    channels: AppChannelsPort;
    channelFollows: (scope: AppScope) => Promise<readonly Immutable<W.Channel>[]>;
    siteOrigins: (scope: AppScope) => Promise<readonly Immutable<W.Site>[]>;
    identify: AppIdentifyPort;
    records: AppRecordsPort<C>;
    files: AppFilesPort;
    endUsers: AppEndUsersPort;
    /** アプリの予定（AppSchedulePort） */
    schedule: AppSchedulePort;
    /** 決済の結果の反映（AppPaymentsPort） */
    payments: AppPaymentsPort;
    collections: (scope: AppScope, name: string) => Promise<AppCollectionTarget | null>;
    boundCollectionOf: (scope: AppScope, app: string, name: string) => Promise<string | null>;
    resolveSlugs: (scope: AppScope, collection: string, slugs: readonly string[]) => Promise<ResolvedSlugs | null>;
    readableSchema: (scope: AppScope) => Promise<ReadableSchema>;
    connection: <K extends keyof AppConnections>(scope: AppScope, id: K) => Promise<AppConnections[K] | null>;
    /** 閲覧の記録（AppViewsPort） */
    views: AppViewsPort;
    /** 通知を書く（AppNotifyPort） */
    notify: AppNotifyPort;
    /** 通知を解消する（AppResolveNoticesPort） */
    resolveNotices: AppResolveNoticesPort;
    /** マニフェストの outbound の宣言に当たる要求だけの外への要求（イベントと定期の処理から。経路の処理は AppContext の egress） */
    egress: (scope: AppScope, input: string | URL, init?: CodeFetchInit) => Promise<Response>;
    /**
     * 持ち主の秘密値（publisher_secrets）の sandbox の組だけを載せる外への要求（live の環境から外部のサービスのテストのアカウントを作る）
     * 宣言の auth が publisher_secrets のキーを指す要求だけ。ほかは送らずに例外（EgressDenied）
     */
    sandboxEgress: (scope: AppScope, input: string | URL, init?: RequestInit) => Promise<Response>;
    /** この環境のチャネルの外部のキーのモード（live の方針の環境だけ live） */
    channelMode: (scope: AppScope) => Promise<ChannelMode>;
    /**
     * 持ち主の秘密値に組で登録した公開の値（宣言の public_value のある publisher_secrets のキーだけ。組はこの環境のモード）
     * 画面に渡してよい値（決済のサービスの公開可能キーなど）。未登録は null、宣言のないキーは UsageError の app_secret_undeclared
     */
    publisherPublicValue: (scope: AppScope, key: string) => Promise<string | null>;
    /** この環境のプロジェクトの組織（外部のサービスに作る組織の単位のアカウントの名前と、公開の事業者の情報） */
    organization: (scope: AppScope) => Promise<Immutable<W.ProjectOrganization>>;
    /** この環境のプロジェクトの地域の設定（今の保存した値。税の規則、法の表記、書類の書式はアプリの中の国ごとの表を country で引く） */
    region: (scope: AppScope) => Promise<AppRegion>;
  }>;

/** 処理のうち、宣言の名前にないキー */
type ExtraNames<Handlers, Names> = [NonNullable<Handlers>] extends [never] ? never : Exclude<keyof NonNullable<Handlers>, Names>;

/**
 * 宣言にない名前の処理（その処理の型を never にして、appServerCode に渡す create の戻り値で型を止める）
 * - 宣言の名前の処理がない組み立ては AppServerParts の型が止め、宣言にない名前の処理はこの型が止める
 */
export type UnexpectedHandlers<P extends Readonly<{ routes?: object; deliveryRoutes?: object }>, A extends AppDefinition> = Readonly<{
  routes?: Readonly<Record<ExtraNames<P['routes'], keyof A['routes']>, never>>;
  deliveryRoutes?: Readonly<Record<ExtraNames<P['deliveryRoutes'], keyof A['deliveryRoutes']>, never>>;
}>;

/** 定義 A のアプリのサーバーの側（設定値とコレクションの型と経路の宣言は A から決まる。create は組み立ての時点で1回） */
export type AppServer<A extends AppDefinition = AppDefinition> = Readonly<{
  app: A;
  create(ctx: AppServerContext<A>): AppServerParts<A>;
  /**
   * アプリの単位の受信の振り分け（キーは dispatch: 'app' の inbound の name。運営の組織のアプリだけ。ホスティングするアプリは今のバージョンのコードで呼ぶ）
   * プロジェクトの文脈の外で呼ぶので create の外に置く。署名の検証は持ち主の秘密値（publisher）で行う
   */
  inboundDispatch?: Readonly<Record<string, (request: AppDispatchRequest, publisher: AppPublisherSecrets) => Promise<AppDispatched>>>;
  /**
   * 運営者が登録する外部のキーの確認（キーはチャネルの種類の名前。external_key を定義した種類だけ）
   * そのモードの持ち主の秘密値で外部のアカウントを取得できれば true。プロジェクトの文脈の外で呼ぶ。一時的な失敗は例外
   */
  externalKeyCheck?: Readonly<Record<string, (externalKey: string, mode: ChannelMode, publisher: AppPublisherSecrets) => Promise<boolean>>>;
  /**
   * エンドユーザーの画面の部品（マニフェストの end_user_ui の画面のコード）。埋め込みの部品のホストに届いたリクエストに、HTML とその資源を返す
   * プロジェクトの文脈の外で呼ぶ配布物で、データは画面が配信の API の外に出す操作から読む。CSP はコアが付ける
   * context の apiOrigin は画面が呼ぶ配信の API のオリジン（CSP の connect-src と同じ値）、apiBase はその基点の URL（画面の実行部の apiBase。分からなければ context はなし）
   */
  endUserScreen?: (request: Request, context?: Readonly<{ apiOrigin: string; apiBase: string }>) => Promise<Response>;
}>;

/** 設定値の解釈（S はアプリの設定値。メソッドの形で引数を双変にし、AppDefinition<unknown> の一覧に入れられるように） */
export type AppSettings<S> = Readonly<{
  /** 導入先の指定・画面で保存した値からアプリの設定値（不正な値は SettingProblem の例外） */
  parse(input: Readonly<Record<string, unknown>>): S;
  /**
   * 保存する設定値の中の項目とコレクションの参照を、内部の id とコレクションの ID に改めた値（参照を持たない設定値のアプリは省略）
   * - collections: マニフェストのコレクションの名前から当て先のコレクションの ID
   * - channels: プロジェクトの動いている、受信のできるチャネルの ID
   * - missing: 見つからない参照の設定値の道。改めた値からは外す。保存は変える項目の参照だけを拒み、一度だけの移行はログに残す
   */
  stored?(input: SettingsRecord, at: StoredSettingsContext): Readonly<{ settings: SettingsRecord; missing: readonly string[] }>;
}>;

/** 設定値の参照を解くスキーマと当て先のコレクションと、プロジェクトのチャネル */
export type StoredSettingsContext = Readonly<{ schema: CollectionSchema; collections: Readonly<Record<string, string>>; channels: readonly string[] }>;

/**
 * コードを持つアプリの定義（同梱のアプリ。defineApp が作る）
 * - key: 同梱のアプリのキー（レジストリの行を指す、変えない名前。ほかの同梱のアプリの参照もキーで書く）
 * - name: 短い名前（URL、MCP のツール、外向きの表記。配信がレジストリの短い名前をこれに揃える）
 * - manifest: 登録と build と tunasand types --app が読む完全なマニフェスト（routes と delivery_routes は routes と deliveryRoutes から、list_values と route の指標の経路の行と集計の schedules はマニフェストから導く）
 * - routes と deliveryRoutes: 経路の宣言（キーは宣言の名前で、サーバーの routes と deliveryRoutes の処理に結ぶ。名前は線に出ない）
 * - types: 型だけの値で、実行の時はない（collections は defineApp<AppCollections>() が結ぶ tunasand types --app の AppCollections）
 */
export type AppDefinition<S = unknown, R extends AppRouteDeclarations = AppRouteDeclarations, D extends AppDeliveryRouteDeclarations = AppDeliveryRouteDeclarations, C = Record<never, never>> = Readonly<{
  key: string;
  name: string;
  manifest: AppManifest;
  settings: AppSettings<S>;
  routes: R;
  deliveryRoutes: D;
  types?: Readonly<{ collections: C }>;
}>;

/** defineApp の入力（マニフェストの routes と delivery_routes は routes と deliveryRoutes から作るので書かない） */
export type AppDefinitionInput<S, R extends AppRouteDeclarations, D extends AppDeliveryRouteDeclarations> = Readonly<{
  key: string;
  name: string;
  manifest: Omit<AppManifest, 'routes' | 'delivery_routes'>;
  settings: AppSettings<S>;
  routes?: R;
  deliveryRoutes?: D;
}>;

/**
 * 各側の create の引数
 * - site: プロジェクトの一般の設定の保存した値（サーバーの側は、保存で組み立て直す）
 */
export type AppSetupContext<S> = Readonly<{
  settings: S;
  site: Immutable<Pick<W.GetGeneralSettingsResponses[200], 'id' | 'name' | 'time_zone' | 'week_start'>>;
}>;

/** 各側のアプリ（P は側ごとの内容、create は組み立ての時点で1回） */
export type AppSide<S, P> = Readonly<{
  app: AppDefinition<S>;
  create(ctx: AppSetupContext<S>): P;
}>;

/** MCP の側から API の呼び出し（パスと JSON の本文、応答は JSON） */
export type CallApi = (method: string, path: string, body?: unknown) => Promise<{ status: number; data: unknown }>;

/** MCP のツール */
export type McpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** 成功の応答の本文の JSON Schema（あれば応答に structuredContent を付ける） */
  outputSchema?: Record<string, unknown>;
  /** ツールの注釈（MCP の仕様の readOnlyHint、destructiveHint、idempotentHint、openWorldHint） */
  annotations?: Readonly<{ readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean }>;
  /** クライアント向けの付加情報（ChatGPT の openai/fileParams など） */
  _meta?: Record<string, unknown>;
  /** api はコアの API、own はツールのアプリ自身の経路（/v0/apps/<短い名前> からの相対のパス。コアのツールでは使わない） */
  run: (args: Record<string, unknown>, api: CallApi, own: CallApi) => Promise<{ status: number; data: unknown }>;
};

/**
 * MCP のツール、プロンプト、案内の文の材料
 * - primary: MCP で書くコレクション、collections: ツールの対象のコレクション（primary と一覧で管理するコレクション）
 * - source: 出典のコレクション（なしは null）
 */
export type McpProjectContext = Readonly<{ projectName: string; primary: Collection; collections: readonly Collection[]; source: Collection | null }>;

/** MCP のプロンプト（name と arguments の名前はクライアントが保存するため変えない） */
export type McpPrompt = Readonly<{
  name: string;
  title: (ctx: McpProjectContext) => string;
  description: (ctx: McpProjectContext) => string;
  arguments: readonly Readonly<{ name: string; description: string; required: boolean }>[];
  text: (ctx: McpProjectContext, args: Readonly<Record<string, string>>) => string;
}>;

/** MCP の側の内容（tools と prompts の名前は appToolPrefixOf の接頭辞で始める、instructions は initialize の案内に足す文） */
export type McpParts = Readonly<{ tools?: (ctx: McpProjectContext) => readonly McpTool[]; prompts?: readonly McpPrompt[]; instructions?: (ctx: McpProjectContext) => string }>;

/** MCP の側のアプリ */
type McpApp<S = unknown> = AppSide<S, McpParts>;

/** 種類ごとの data（キーは頭のない種類の名前） */
export type AppEventDataMap = {
  'record.saved': AppRecordSaved;
  'form.submitted': FormSubmittedData;
  'end_user.created': Readonly<Record<string, never>>;
  'end_user.status_changed': EndUserStatusData;
  'end_user.deleted': EndUserStatusData;
  'end_user.merged': EndUserMergedData;
  'end_user.email_confirmation_requested': EmailConfirmationRequestedData;
  'import.completed': ImportCompletedData;
  'label.attached': LabelEventData;
  'label.detached': LabelEventData;
  'activity.occurred': ActivityEventData;
  'activity.rescheduled': ActivityEventData;
  'activity.retracted': ActivityEventData;
  'message.received': MessageReceivedData;
  'message.media_ready': MessageMediaReady;
  'calendar.event_changed': CalendarEventChanged;
  'calendar.channel_state_changed': CalendarChannelStateChanged;
  'search.channel_state_changed': SearchChannelStateChanged;
  'transcription.completed': MediaCompleted;
  'image_generation.completed': MediaCompleted;
  'speech_synthesis.completed': MediaCompleted;
  'payment.recorded': PaymentRecordedData;
  'entitlement.saved': EntitlementSavedData;
};

/** 種類の data（record.saved は C で絞る） */
type AppEventData<T extends AppEventName, C> = T extends 'record.saved' ? AppRecordSavedOf<C> : AppEventDataMap[T];

/** アプリが受けるイベント（形は TunasandEvent。T が複数の種類なら type ごとに data の形が分かれる。C は tunasand types --app の AppCollections） */
export type AppEvent<T extends AppEventName = AppEventName, C = Record<never, never>> = T extends AppEventName ? TunasandEvent<T, AppEventData<T, C>> : never;

/**
 * イベントの形
 * - id: イベントの ID（冪等のキー。すべての受け手と送り直しで同じ）、seq: 環境の中で単調に増える位置（前後の判断の手がかりで、順の保証ではない）
 * - type: 種類（頭のない名前 <対象>.<過去分詞>）、source: 発行元（CloudEvents の source）、time: 発生の時刻（確定の時刻）
 * - causationid、correlationid、depth、traceparent: 連鎖とトレースの属性
 */
export type TunasandEvent<T extends string = string, D = unknown> = Readonly<{
  id: string;
  seq: number;
  type: T;
  source: string;
  time: string;
  subject: EventSubject | null;
  end_user: EventEndUser;
  data: D;
  causationid?: string;
  correlationid: string;
  depth: number;
  traceparent?: string;
}>;

/** 増えるのがよいか、減るのがよいか */
export type IndicatorBetter = Immutable<gen.IndicatorBetter>;

/** 項目の値の絞り込み（選択かステータスの項目と値のどれか。F は項目の参照の形） */
export type IndicatorWhere<F = string> = Readonly<{ field: F; values: readonly string[] }>;

/** 指標の元（route の over は期間の値のまとめ方で、sum は区切りの和、latest は区切りの最後の値。F は項目の参照の形） */
export type IndicatorSource<F = string> =
  | (Readonly<{ kind: 'activity'; count: 'people' | 'occurrences' }> & CountedActivity)
  | Readonly<{ kind: 'conversion'; from: string; to: string }>
  | (Readonly<{ kind: 'records'; where?: IndicatorWhere<F>; measure: 'count' | Readonly<{ sum: F }> }> & CountedRecords<F>)
  | Readonly<{ kind: 'route'; route: `/${string}`; over: 'sum' | 'latest' }>;

/** 指標の宣言（label は体言止めで「の」を含めない） */
export type IndicatorDeclaration<F = string> = Readonly<{ label: string; description?: string; unit: IndicatorUnit; better: IndicatorBetter; source: IndicatorSource<F> }>;

/**
 * 署名の検証の指定（body はパースの前の本文、signature は表記 encoding の署名。既定は SHA-256 と base64）
 * - key: 秘密値が base64 の鍵のとき（prefix を除いた残りを解いたバイト列を鍵にする。解けなければ false）。なしは秘密値の文字列のバイト列
 */
export type AppHmacCheck = Readonly<{ body: string | Uint8Array; signature: string; hash?: AppHmacHash; encoding?: AppSignatureEncoding; key?: Readonly<{ encoding: 'base64'; prefix?: string }> }>;

/**
 * アプリの持ち主の秘密値（マニフェストの publisher_secrets。運営の組織の bundled と hosted のアプリだけが使える）
 * - 値はアプリの持ち主の組織が登録簿に登録し（console のルート、CLI の tunasand app secret set）、すべてのプロジェクトで同じ
 * - アプリには値を返さず、外へのリクエストの auth と署名の検証にだけ使う
 * - 値はモード（live と sandbox）ごとの2組。外への要求はプロジェクトの方針で組を選ぶ（通常のプロジェクトは live、ほかは sandbox）
 * - キーは secrets とチャネルの種類の secrets のキーと重ねない
 */
export type AppPublisherSecrets = Readonly<{
  /** 署名の検証（mode は使う組。キーが未宣言か値がなければ false） */
  verifyHmac: (key: string, check: AppHmacCheck, mode: ChannelMode) => Promise<boolean>;
  /**
   * 持ち主の秘密値を載せる読み取りの外への要求（mode は載せる組）
   * GET だけで、マニフェストの outbound の宣言のうち auth が publisher_secrets のキーを指すものに当たる要求だけ。ほかは送らずに例外（EgressDenied）
   */
  egress: (mode: ChannelMode, input: string | URL, init?: RequestInit) => Promise<Response>;
}>;

/** 受けた要求（channelId は受けたチャネル、body はパースの前の本文） */
export type AppInboundRequest = Readonly<{ channelId: string; body: Uint8Array; headers: Headers }>;

/** アプリの単位の受信で受けた要求（チャネルは未定） */
export type AppDispatchRequest = Readonly<{ body: Uint8Array; headers: Headers }>;

/**
 * 本人確認の往復の口
 * - start: 本人確認の入口の URL。種類が identify_url を持たないか設定の値がないチャネルは null（切符を作らない）
 *   動いていないかないチャネルは not_found（target は channel）、戻り先が始めたアプリのサイトのページでなければ invalid_input（target は return_to）
 * - redeem: 始めたインストールだけが1回だけ引き換えられる。本人のエンドユーザーの ID、拒否、未完了、期限切れ、ほかのインストールの切符は null
 * - inspect: 切符のチャネル（このインストールに結んだチャネルの、使える切符だけ。ほかは null）
 * - complete: 本人確認を終えて戻り先を返す。使えない切符は not_found（target は ticket）
 *   検証できない ID トークンは invalid_id_token（切符は使えるまま）
 * - decline: 本人確認を拒んだ人の戻り先。使えない切符は not_found（target は ticket）
 */
export type AppIdentifyPort = Readonly<{
  start: (scope: AppScope, input: Immutable<W.StartAppIdentifyTicketsData['body']>) => Promise<AppPortResult<string | null>>;
  redeem: (scope: AppScope, ticket: string) => Promise<AppPortResult<string | null>>;
  inspect: (scope: AppScope, ticket: string) => Promise<AppPortResult<Readonly<{ channel: string }> | null>>;
  complete: (scope: AppScope, ticket: string, proof: Immutable<Omit<W.CompleteAppIdentifyTicketsData['body'], 'ticket'>>) => Promise<AppPortResult<string>>;
  decline: (scope: AppScope, ticket: string) => Promise<AppPortResult<string>>;
}>;

/**
 * チャネルの口（マニフェストの channel_kinds で宣言した種類の、このアプリのインストールに結んだチャネルだけ）
 * - list: プロジェクトのチャネル（止めたチャネルは含めない）、get: 1つ（ほかのアプリのチャネルと止めたチャネルは null）
 * - channelId がこのインストールに結んだ宣言の種類のチャネルでなければ not_found（target は channel）
 * - verifyHmac、configured: チャネルのこの環境の秘密値（種類の宣言の secrets のキーだけ。ほかは app_secret_undeclared の UsageError）
 * - configuredOf: 結んだすべてのチャネルの秘密値の有無を1回で読む（チャネルの ID ごと）
 *   キーを宣言しない種類のチャネルは false、どの種類も宣言しないキーは app_secret_undeclared
 * - egress: マニフェストの outbound の宣言に当たる外への要求で、auth にチャネルのこの環境の秘密値を載せる
 * - inboundUrl: 種類の inbound の name の、このチャネルの受信の URL（外のサービスの管理画面に貼る値）
 *   配信 API の公開の基点がない配置は null、宣言のない name は app_channel_undeclared の UsageError
 * - inboundUrlsOf: 結んだすべてのチャネルの受信の URL（チャネルの ID ごと、name を宣言しない種類のチャネルは含めない。基点がない配置は null）
 * - lastReceivedOf: 結んだすべてのチャネルの最後の受け付けの日時（チャネルの ID ごと、ISO 8601。受け付けのないチャネルは含めない）
 * - connectionEgress: チャネルを作る前の、接続そのものでの外への要求（外部のサービスの宛先の一覧の読み取り）。connectionId はこのアプリが定義した
 *   接続の種類の接続、channelKind は求めるスコープを決める、接続を使う宣言の種類。outbound の auth の connection が connection の宣言だけに載せる
 *   ほかの接続は not_found
 * - fillSettings: チャネルの設定の空のキーにだけ値を入れる（入れたら true）。キーは種類の宣言の settings だけで、入っているキー、ほかのキーと列は変えない
 *   書く時点でも空のときだけ書くので、並行の呼び出しと人の変更では先に入った値が残る。操作の履歴はアプリの channel.fillSettings
 * - registerExternalKey: アプリが持ち主の秘密値で外部のサービスに作ったアカウントのキーを、チャネルのプロジェクトの組織の空のモードにだけ書く
 *   キーは組織と種類に付き、組織のプロジェクトの同じ種類のチャネルが共有する（チャネルの external_keys に出る）
 *   使えるのは持ち主の秘密値（publisher_secrets）を宣言したアプリの、external_key を定義した種類だけ
 *   （ほかは app_channel_undeclared の UsageError）
 *   saved: 書いた（同じキーを含む）、exists: 組織のそのモードに別のキーがある（置き換えない）、taken: 同じ種類とモードのほかの組織にある
 * - reportExternalState: キーを定義したアプリが外部のサービスから読んだアカウントの状態を、チャネルの組織のそのモードのキーに書く
 *   使えるのは registerExternalKey と同じアプリと種類だけ。キーのないモードは not_found、形の違う状態は invalid_input
 *   結果は書いたか（前の値の observed_at より古い状態は書かずに false）
 * - acceptInbound: アプリが外部のサービスから取り直した出来事（取りこぼしの照合）を、受信と同じ受け付けの記録に入れ、同じ process で処理させる
 *   チャネルの種類の inbound の name を、この環境のモードで処理するアプリ自身のチャネルだけ（ほかは not_found）
 *   宣言のない name は app_channel_undeclared の UsageError
 *   受け付け済みの出来事の ID は除き、結果は新しく受け付けた数。出来事の数と ID の形は受信の accept と同じ上限
 * チャネルの作成、削除、空でない設定の変更と秘密値の入力は公開の API の経路（/v0/channels）で行い、口には置かない
 */
export type AppChannelsPort = Readonly<{
  list: (scope: AppScope) => Promise<readonly Immutable<W.Channel>[]>;
  get: (scope: AppScope, channelId: string) => Promise<Immutable<W.Channel> | null>;
  verifyHmac: (scope: AppScope, channelId: string, key: string, check: AppHmacCheck) => Promise<AppPortResult<boolean>>;
  configured: (scope: AppScope, channelId: string, key: string) => Promise<AppPortResult<boolean>>;
  configuredOf: (scope: AppScope, key: string) => Promise<AppPortResult<Readonly<Record<string, boolean>>>>;
  egress: (scope: AppScope, channelId: string, input: string | URL, init?: RequestInit) => Promise<AppPortResult<Response>>;
  connectionEgress: (scope: AppScope, via: Readonly<{ connectionId: string; channelKind: string }>, input: string | URL, init?: RequestInit) => Promise<AppPortResult<Response>>;
  inboundUrl: (scope: AppScope, channelId: string, name: string) => Promise<AppPortResult<string | null>>;
  inboundUrlsOf: (scope: AppScope, name: string) => Promise<AppPortResult<Readonly<Record<string, string>> | null>>;
  lastReceivedOf: (scope: AppScope) => Promise<AppPortResult<Readonly<Record<string, string>>>>;
  fillSettings: (scope: AppScope, channelId: string, settings: Readonly<Record<string, ChannelSettingValue>>) => Promise<AppPortResult<boolean>>;
  registerExternalKey: (scope: AppScope, channelId: string, mode: ChannelMode, externalKey: string) => Promise<AppPortResult<'saved' | 'exists' | 'taken'>>;
  reportExternalState: (scope: AppScope, channelId: string, mode: ChannelMode, state: ExternalAccountState) => Promise<AppPortResult<boolean>>;
  acceptInbound: (scope: AppScope, channelId: string, name: string, events: readonly AppInboundEvent[]) => Promise<AppPortResult<number>>;
}>;

/**
 * プロジェクトのドメインの持ち主の記録（mail.send。ドメインは小文字にして扱う）
 * - list: プロジェクトのドメインと送信の検証の状態
 * - claim: 持ち主として記録する（状態は pending。記録済みなら今の記録）。ほかのプロジェクトのドメインは in_use、
 *   形の誤りは invalid_input、数の上限（COLLECTION_SIZE_LIMITS.mailDomains）は invalid_state
 * - report: 記録済みのドメインの状態を書き直す（記録がなければ not_found）
 * - release: 記録を消す（なければ何もしない）
 * - 書き込みは操作の履歴に残す
 */
export type AppMailDomainsPort = Readonly<{
  list: (scope: AppScope) => Promise<AppPortResult<readonly AppMailDomain[]>>;
  claim: (scope: AppScope, domain: string) => Promise<AppPortResult<AppMailDomain>>;
  report: (scope: AppScope, domain: string, status: MailDomainStatus) => Promise<AppPortResult<AppMailDomain>>;
  release: (scope: AppScope, domain: string) => Promise<AppPortResult<void>>;
}>;

/**
 * メールの口（マニフェストの mail の宣言の範囲だけ。宣言がなければ app_mail_undeclared の UsageError）
 * - send: 送信（mail.send）。コアの関門を通し、例外にしない結果で返す。送信のモードを決められない実行は unavailable（送り直す）
 *   送信の部品のないアプリと、ドメインの記録のない配置は not_configured
 * - domains: プロジェクトのドメインの持ち主の記録（mail.send）
 */
export type AppMailPort = Readonly<{
  send: (scope: AppScope, request: AppMailSendRequest) => Promise<AppPortResult<Immutable<W.AppMailSendResult>>>;
  domains: AppMailDomainsPort;
}>;

/** 繰り返しフィールドの行（fields のフィールドは文字の配列、ほかは文字列。任意のフィールドは空なら除外） */
export type SettingRow<F extends readonly AppSettingRowField[] = readonly AppSettingRowField[]> = Readonly<
  { [P in Extract<F[number], { required: true }>['key']]: SettingRowValue<Extract<F[number], { key: P }>> } & { [P in Exclude<F[number], { required: true }>['key']]?: SettingRowValue<Extract<F[number], { key: P }>> }
>;

type SettingRowValue<K> = K extends { type: 'fields' } ? readonly string[] : string;

/** レコードを作成と詳細の画面として持つアプリのページ（app はアプリの短い名前、collection はコレクションの id） */
export type WorkspaceRecordPage = Readonly<{ app: string; page: string; collection: string }>;

/**
 * スキーマ、版、呼んだ主体がコレクションごとに行える操作の ID（record.list、record.create など）
 * - body: リッチテキストの項目の書き方（guide は既定の記法、guides はコレクションの ID と項目のキーごとの記法）
 */
