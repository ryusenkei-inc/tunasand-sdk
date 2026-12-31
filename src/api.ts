/* 公開の SDK のエントリポイント api: 公開の API（/v0）の関数と型（本体の文書 openapi/workspace.json の /v0 の操作から生成）
   呼ぶ人: アプリのサーバー（ctx.workspace）、アプリの画面（ワークスペースが渡すクライアント）、アカウントの資格のトークンの Node の道具
   - 関数の名前は操作 ID。呼ぶときは options.client に createApiClient のクライアントを渡す
   - 呼んだ人の資格のまま呼ぶ。失敗は DataApiError（応答の code、params、issues、request_id）
   人の代理のアプリ: 代理の委任の主張をアカウントの資格のトークンに替える exchangeDelegation と、そのトークンで呼ぶ bearerClient */

export * from './gen/workspace/sdk.gen.ts';
export type * from './gen/workspace/types.gen.ts';
export type { Client } from './gen/workspace/client/index.ts';
export { createApiClient } from './api/client.ts';
export { LIST_START, listCursorOf, type ListPage, type ListPaging, listPagingOf, type ListPosition } from './api/pages.ts';
export { uploadFile, UploadError, type UploadResumeStore } from './api/uploadFile.ts';
export { type ApiClient, DataApiError } from './internal/apiClient.ts';
export { API_BASE } from './internal/apiBase.ts';
export { apiFailureResponse, callAppOperation } from './api/caller.ts';
export { ACTION_LEVELS, ACTIVITY_EVENTS, ANY_TARGET, API_KEY_ALL_COLLECTIONS, type ApiKeyDestination, apiKeyDestinationOf, APP_ROUTE_TARGET_PREFIX, APP_SETTINGS_SECTION_AREA, CREATED_AT, DECLARED_FORM, DEPLOY_SITE_CAPABILITY, DISPLAY_NAME_IDS_MAX, EMAIL_CONFIRMATION, EMAIL_IDENTITY, END_USER_CREATED, END_USER_EMAIL_CONFIRMATION_REQUESTED, END_USER_VIEW_AS_PANEL, END_USERS_KEY_TARGET, ENTITLEMENT_SAVED, EVENT_EFFECT_LIMITS, EVENT_UNDO, EXPORT_ARTIFACT_DAYS, FILE_IMAGE_TYPES, FILE_SIZE_MAX, JSON_BODY_MAX, LABEL_COLORS, LABEL_EVENTS, LABEL_LIMITS, PAYMENT_CUSTOMER_IDENTITY, PROJECT_ACTIVITIES, PROJECT_INDICATORS, RUN_LOG_KINDS, SITE_CAPABILITY_PREFIXES, UPLOAD_PURPOSE_LIMITS, uploadSizeMaxOf, VIEW_AS_HEADER } from './api/values.ts';
export { predicatesOf, SEGMENT_LIMITS, type SegmentCondition, segmentConditionProblem, segmentConditionWithIds, type SegmentPredicate, type SegmentPredicateGroup } from './api/segments.ts';
