import { newUuidV7 } from './server/values.ts';

/* 公開の SDK のエントリポイント app/server: アプリのサーバーのコード（同梱のアプリも第三者のアプリも同じ入口）
   定義: AppDefinition、AppServer（口と部品の型）。定義は defineApp が完全なマニフェスト（経路の宣言と、マニフェストから導く経路の行と集計の schedules を含む）を作る。ホスティングするアプリのコードには appServerCode で変換する
   コアを使う手段: 経路の処理に渡る WorkspaceClient（管理の API、呼んだ人の資格のまま。関数は入口 api）と egress（マニフェストの outbound の宣言に当たる要求だけ）だけ
   口の ID（requires と provides に書く名前）はここ、口の中身（要求と応答の型、上限）は入口 app/ports
   エラーの応答: appFailure が API と同じ problem+json のコードと引数（code・params・request_id、状態はコードから）
   - type、title、detail と、message のない問題の英語の文は基盤が経路の応答に付ける（対象の名前と問題の文はマニフェストの targets、en） */

export type { AggregateExtent, AggregateRange, AggregateValues, AppDispatched, AppEmailConfirmation, AppEmailConfirmationSource, AppEndUserIdentity, AppEndUserIssuer, AppEntryNote, AppEventEffect, AppEventPreview, AppFormAnswerLine, AppInboundAccepted, AppInboundEvent, AppInboundTransition, AppMailKind, AppManifest, AppNotifyRequest, AppOrganization, AppOutbound, AppOutboundRate, AppPortFailure, AppRecord, AppRecordAbsence, AppRecordCondition, AppRecordFilter, AppRecordIntake, AppRecordPage, AppRecordQuery, AppRecordSaved, AppRegion, AppRow, AppSecretDeclaration, AppSettingDef, AppSettingRowField, AppUi, AppUiIcon, AppWriteCondition, CalendarField, CalendarItem, CreateTaskInput, DailyViews, DeletionImpact, ErrorBody, ErrorCode, ErrorParams, IndicatorRange, IndicatorUnit, IndicatorValue, Issue, IssueInput, ListSpec, Problem, ResolvedSlugs, RouteEffect } from './server/types.ts';
export type { AggregateRebuild, AppCalendarPort, AppCalendarProvider, AppCallOptions, AppChannelsPort, AppContext, AppDeclaredSave, AppDefinition, AppDefinitionInput, AppDeliveryContext, AppDeliveryRouteContext, AppDeliveryRouteDeclaration, AppDeliveryRouteHandler, AppDispatchRequest, AppEndUsersPort, AppEvent, AppEventsPort, AppFilesPort, AppHeldEvent, AppHmacCheck, AppIdentifyPort, AppInboundHandler, AppInboundOutcome, AppInboundRequest, AppIndicatorHandler, AppJob, AppMessagesPort, AppNotifyPort, AppPartOf, AppPortResult, AppPublishCheck, AppPublisherSecrets, AppRecordListValues, AppRecordOf, AppRecordSavedOf, AppRecordsPort, AppResolveNoticesPort, AppRouteContext, AppRouteDeclaration, AppRouteHandler, AppSavedValues, AppSchedulePort, AppScope, AppSearchPort, AppSearchProvider, AppServer, AppServerContext, AppServerParts, AppSettings, AppSitePage, AppStatePort, AppStep, IndicatorDeclaration, IndicatorSource, ReadableSchema, RecordRuleContext, Rule, SaveCheck, SaveCheckContext, SaveCheckResult, StoredSettingsContext, WorkspaceRecordPage } from './server/declarations.ts';
export { newUuidV7 };
export { appFailure, type AppIssue, appIssue, type AppIssueInput, appPortResponse } from './server/failure.ts';
export { allRecordPages, APP_RECORD_QUERY_LIMITS, appProblems, appRecordList, appRoutePathOf, boundedList, CALENDAR_CARD_MAX, CALENDAR_PORT, calendarFieldSource, conditionOf, declaredSaveOf, DELEGABLE, DISPLAY_NAMES_PORT, ERROR_STATUS, FORM_EVENTS, HOSTING_PORT, IDENTIFY_RETURN_PARAM, IMAGE_GENERATION_PORT, isPrerenderPath, LIST_FILTER_IDS_MAX, MAIL_TRANSPORT_PORT, MESSAGE_PORT, NO_INPUT, NO_SETTINGS, PAGE_METRIC_SCORE_SCALE, PAGE_METRICS_SETTING, PAYMENT_PORT, PERSON, recordPagesOf, SEARCH_PORT, settingBoolean, settingDistinctTexts, SettingProblem, settingRowsOf, settingText, settingTexts, SITE_PRERENDER_LIMITS, SITE_PRERENDER_SETTING, SITE_PWA_PATTERNS, SITE_PWA_SETTINGS, type SitePrerenderRule, sitePrerenderRulesOf, SPEECH_TO_TEXT_PORT, TEXT_TO_SPEECH_PORT, workspacePagePath, workspaceRecordPath } from './server/values.ts';
export type { ApiClient } from '../internal/apiClient.ts';
export { sitePathOf } from '../cli/artifact/format/siteIndex.ts';
export { type Body, type BodyFile, type RenderedImage, type RenderOptions, richTextToHtml } from '../delivery/richTextHtml.ts';
export { citesOf, excerptOf, linksOf, plainOf, type RichText } from '../delivery/richTextValues.ts';
export type { Collection, CollectionSchema, FieldDef, FormDef, FormFieldDef, FormSubmitter, ResolvedCollection, ResolvedField, SelectOption } from '../internal/schemaDocument.ts';
export { portValue } from './server/code.ts';
export { appCollectionCan, type AppUser, getAppPermissions } from './server/routes.ts';
export { appServerCode, idempotencyKeyOf } from './server/code.ts';
export { defineApp } from './server/define.ts';
export { PORT_OPERATIONS } from './server/portOperations.ts';
export { PUBLISHER_OPERATIONS } from './server/appCalls.ts';

/** タスクにするダイアログ（タスクのアプリの公開のダイアログ。受信箱の会話などの出どころの画面が短い名前とキーで開く。開く値は CreateTaskInput） */
export const CREATE_TASK_DIALOG = { app: 'tasks', key: 'create-task' } as const satisfies Readonly<{ app: string; key: string }>;
