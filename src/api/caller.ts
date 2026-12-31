import { appRoutePathOf } from '../app/server/values.ts';
import type { AppRouteMethod } from '../gen/app/types.gen.ts';
import { type ApiClient, apiCall, DataApiError } from '../internal/apiClient.ts';
import { PROBLEM_CONTENT_TYPE } from '../internal/wire.ts';

/* アプリの経路の呼び出しと、公開の API の失敗のアプリの経路の応答
   - 失敗は DataApiError（応答の code、params、issues、request_id） */

/**
 * アプリの経路を呼ぶ（公開の API の /v0/apps/<名前空間> の下。資格と権限は呼んだ主体のまま）
 * - app: 操作を出すアプリの名前空間、path: 名前空間からの相対のパスとクエリ
 * - 操作を出すアプリがないか止めた環境は404の DataApiError
 */
export const callAppOperation = <T>(client: ApiClient, app: string, method: AppRouteMethod, path: `/${string}`, body?: unknown): Promise<T> => apiCall<T>(client, method, appRoutePathOf(app, path), body);

/** 公開の API の失敗を、アプリの経路の応答にする（同じ状態と problem+json の本文。届かなかった失敗とほかの例外は投げ直す） */
export function apiFailureResponse(error: unknown): Response {
  if (!(error instanceof DataApiError) || error.status === 0) throw error;
  return new Response(error.body, { status: error.status, headers: { 'content-type': PROBLEM_CONTENT_TYPE } });
}
