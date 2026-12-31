import type { AppPortResult } from './server/declarations.ts';
import type { AppPortFailure, ErrorCode, ErrorParams, Issue, IssueInput } from './server/types.ts';
import { problemMessage, problemOf } from '../internal/messages.ts';
import { PROBLEM_CONTENT_TYPE } from '../internal/wire.ts';
import { ERROR_STATUS, newUuidV7 } from './server/values.ts';
import type { z } from 'zod';

/* 公開の SDK のエントリポイント app/server: アプリのサーバーのコード（同梱のアプリも第三者のアプリも同じ入口）
   定義: AppDefinition、AppServer（口と部品の型）。定義は defineApp が完全なマニフェスト（経路の宣言と、マニフェストから導く経路の行と集計の schedules を含む）を作る。ホスティングするアプリのコードには appServerCode で変換する
   コアを使う手段: 経路の処理に渡る WorkspaceClient（管理の API、呼んだ人の資格のまま。関数は入口 api）と egress（マニフェストの outbound の宣言に当たる要求だけ）だけ
   口の ID（requires と provides に書く名前）はここ、口の中身（要求と応答の型、上限）は入口 app/ports
   エラーの応答: appFailure が API と同じ problem+json のコードと引数（code・params・request_id、状態はコードから）
   - type、title、detail と、message のない問題の英語の文は基盤が経路の応答に付ける（対象の名前と問題の文はマニフェストの targets、en） */

export type { AggregateExtent, AggregateRange, AggregateValues, AppCheckCall, AppDispatched, AppEmailConfirmation, AppEmailConfirmationSource, AppEndUserIdentity, AppEndUserIssuer, AppEntryNote, AppEventEffect, AppEventPreview, AppFormAnswerLine, AppInboundAccepted, AppInboundEvent, AppInboundTransition, AppMailKind, AppManifest, AppNotifyRequest, AppOrganization, AppOutbound, AppOutboundRate, AppPortFailure, AppRecord, AppRecordAbsence, AppRecordCondition, AppRecordFilter, AppRecordIntake, AppRecordPage, AppRecordQuery, AppRecordSaved, AppRegion, AppRow, AppSecretDeclaration, AppSettingDef, AppSettingRowField, AppUi, AppUiIcon, AppWriteCondition, CalendarField, CalendarItem, CreateTaskInput, DailyViews, DeletionImpact, ErrorBody, ErrorCode, ErrorParams, IndicatorRange, IndicatorUnit, IndicatorValue, Issue, IssueInput, ListSpec, Problem, ResolvedSlugs, RouteEffect } from './server/types.ts';
export type { AggregateRebuild, AppCalendarPort, AppCalendarProvider, AppCallOptions, AppChannelsPort, AppContext, AppDeclaredSave, AppDefinition, AppDefinitionInput, AppDeliveryContext, AppDeliveryRouteDeclaration, AppDeliveryRouteHandler, AppDispatchRequest, AppEndUsersPort, AppEvent, AppEventsPort, AppFilesPort, AppHeldEvent, AppHmacCheck, AppIdentifyPort, AppInboundHandler, AppInboundOutcome, AppInboundRequest, AppIndicatorHandler, AppJob, AppMessagesPort, AppNotifyPort, AppPortResult, AppPublisherSecrets, AppRecordListValues, AppRecordOf, AppRecordSavedOf, AppRecordsPort, AppResolveNoticesPort, AppRouteDeclaration, AppRouteHandler, AppSavedValues, AppSchedulePort, AppScope, AppSearchPort, AppSearchProvider, AppServer, AppServerContext, AppServerParts, AppSettings, AppSitePageRoute, AppStatePort, AppStep, CollectionRule, IndicatorDeclaration, IndicatorSource, ReadableSchema, RecordRuleContext, Rule, SaveCheck, SaveCheckContext, SaveChecksOf, SaveCheckResult, StoredSettingsContext, WorkspaceRecordPage } from './server/declarations.ts';
export { newUuidV7 };
export { allRecordPages, APP_RECORD_QUERY_LIMITS, appProblems, appRecordList, appRoutePathOf, boundedList, CALENDAR_CARD_MAX, CALENDAR_PORT, calendarFieldSource, checkOfSaveChecks, conditionOf, declaredSaveOf, DELEGABLE, DISPLAY_NAMES_PORT, ERROR_STATUS, FORM_EVENTS, HOSTING_PORT, IDENTIFY_RETURN_PARAM, IMAGE_GENERATION_PORT, isPrerenderPath, LIST_FILTER_IDS_MAX, MAIL_TRANSPORT_PORT, MESSAGE_PORT, NO_INPUT, NO_SETTINGS, PAGE_METRIC_SCORE_SCALE, PAGE_METRICS_SETTING, PAYMENT_PORT, PERSON, recordPagesOf, SEARCH_PORT, settingBoolean, settingDistinctTexts, SettingProblem, settingRowsOf, settingText, settingTexts, SITE_PRERENDER_LIMITS, SITE_PRERENDER_SETTING, SITE_PWA_PATTERNS, SITE_PWA_SETTINGS, type SitePrerenderRule, sitePrerenderRulesOf, SPEECH_TO_TEXT_PORT, TEXT_TO_SPEECH_PORT, workspacePagePath, workspaceRecordPath } from './server/values.ts';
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

/** 相関の ID のヘッダー（サーバーの応答とログと同じ名前） */
const REQUEST_ID_HEADER = 'x-request-id';

/** 受け取る相関の ID の形（ほかは新しい UUID） */
const REQUEST_ID_FORM = /^[A-Za-z0-9._:-]{1,128}$/;

/** 検査の結果の形にそろえる（code の既定は invalid、severity の既定は error。message のない問題は基盤が英語の文を付ける） */
export const appIssue = (i: AppIssueInput): AppIssue => ({ path: i.path, code: i.code ?? 'invalid', ...(i.message !== undefined && { message: i.message }), ...(i.params && { params: i.params }), severity: i.severity ?? 'error' });

/** アプリが返す検査の問題（message を省くと基盤が問題のコードと引数から英語の文を付ける） */
export type AppIssue = Omit<Issue, 'message'> & Readonly<{ message?: string }>;
/** 検査の問題の入力 */
export type AppIssueInput = Omit<IssueInput, 'message'> & Readonly<{ message?: string }>;

/** エラーの応答（API と同じ形、相関の ID は要求の x-request-id。extra は issues などの足し） */
export function appFailure(request: Request, code: Exclude<ErrorCode, 'network_error'>, params?: ErrorParams, extra: Readonly<{ issues?: readonly AppIssue[] }> & Readonly<Record<string, unknown>> = {}): Response {
  const given = request.headers.get(REQUEST_ID_HEADER);
  const requestId = given && REQUEST_ID_FORM.test(given) ? given : newUuidV7();
  const { issues, ...rest } = extra;
  const body = { status: ERROR_STATUS[code], code, request_id: requestId, ...(params && { params }), ...rest, ...(issues && { issues: [...issues] }) };
  return new Response(JSON.stringify(body), { status: body.status, headers: { 'content-type': PROBLEM_CONTENT_TYPE, [REQUEST_ID_HEADER]: requestId } });
}

/** アプリの口の拒否の応答（API と同じ problem+json。状態はコードから） */
export const appPortResponse = (request: Request, failure: AppPortFailure): Response => appFailure(request, failure.error, failure.params, failure.issues?.length ? { issues: failure.issues.map(appIssue) } : {});

/** 値のない成功の結果 */
const PORT_DONE: AppPortResult<void> = { ok: true, value: undefined };

/** 本文の JSON（空の本文は empty、壊れた JSON は400の応答） */
export async function appJson(request: Request, empty: unknown = null): Promise<unknown> {
  const text = await request.text();
  if (!text.trim()) return empty;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return appFailure(request, 'invalid_input', undefined, { issues: [appIssue({ path: '', message: 'body_not_json' })] });
  }
}

/** 入力の誤りの応答（zod の問題を API と同じ issues の形に。problems はアプリの英語の問題の文、キーは問題のコード。表にない問題の文は基盤が付ける） */
function appInvalid(request: Request, error: z.ZodError, problems: Readonly<Record<string, string>> = {}): Response {
  const issues = error.issues.map((i): AppIssue => {
    const path = i.path.join('.');
    const p = problemOf(i.message);
    if (!p) return appIssue({ path, code: i.code, message: i.message });
    return appIssue({ path, code: p.code, ...(Object.hasOwn(problems, p.code) && { message: problemMessage(i.message, problems, 'en') }), ...(Object.keys(p.params).length > 0 && { params: p.params }) });
  });
  return appFailure(request, 'invalid_input', undefined, { issues });
}
