import type { AppPortFailure, ErrorCode, ErrorParams, Issue, IssueInput } from './types.ts';
import { problemOf } from '../../internal/messages.ts';
import { PROBLEM_CONTENT_TYPE } from '../../internal/wire.ts';
import { errorStatusOf, newUuidV7 } from './values.ts';
import type { z } from 'zod';

/* エラーの応答: API と同じ problem+json のコードと引数（code・params・request_id、状態はコードから）
   - type、title、detail と、message のない問題の英語の文は基盤が経路の応答に付ける（対象の名前と問題の文はマニフェストの targets、en） */

/** 相関の ID のヘッダー（サーバーの応答とログと同じ名前） */
const REQUEST_ID_HEADER = 'x-request-id';

/** 受け取る相関の ID の形（ほかは新しい UUID） */
const REQUEST_ID_FORM = /^[A-Za-z0-9._:-]{1,128}$/;

/** アプリが返す検査の問題（message を省くと基盤が問題のコードと引数から英語の文を付ける） */
export type AppIssue = Omit<Issue, 'message'> & Readonly<{ message?: string }>;
/** 検査の問題の入力 */
export type AppIssueInput = Omit<IssueInput, 'message'> & Readonly<{ message?: string }>;

/** 検査の結果の形にそろえる（code の既定は invalid、severity の既定は error。message のない問題は基盤が英語の文を付ける） */
export const appIssue = (i: AppIssueInput): AppIssue => ({ path: i.path, code: i.code ?? 'invalid', ...(i.message !== undefined && { message: i.message }), ...(i.params && { params: i.params }), severity: i.severity ?? 'error' });

/** エラーの応答（API と同じ形、相関の ID は要求の x-request-id。extra は issues などの足し） */
export function appFailure(request: Request, code: Exclude<ErrorCode, 'network_error'>, params?: ErrorParams, extra: Readonly<{ issues?: readonly AppIssue[] }> & Readonly<Record<string, unknown>> = {}): Response {
  const given = request.headers.get(REQUEST_ID_HEADER);
  const requestId = given && REQUEST_ID_FORM.test(given) ? given : newUuidV7();
  const { issues, ...rest } = extra;
  const body = { status: errorStatusOf(code), code, request_id: requestId, ...(params && { params }), ...rest, ...(issues && { issues: [...issues] }) };
  return new Response(JSON.stringify(body), { status: body.status, headers: { 'content-type': PROBLEM_CONTENT_TYPE, [REQUEST_ID_HEADER]: requestId } });
}

/** アプリの口の拒否の応答（API と同じ problem+json。状態はコードから） */
export const appPortResponse = (request: Request, failure: AppPortFailure): Response => appFailure(request, failure.error, failure.params, failure.issues?.length ? { issues: failure.issues.map(appIssue) } : {});

/** 入力の誤りの応答（zod の問題を API と同じ issues の形に。at は問題の道の頭（query か body）。表にない問題の文は基盤が付ける） */
export function appInvalid(request: Request, error: z.ZodError, at: 'query' | 'body'): Response {
  const issues = error.issues.map((i): AppIssue => {
    const path = [at, ...i.path].join('.');
    const p = problemOf(i.message);
    if (!p) return appIssue({ path, code: i.code, message: i.message });
    return appIssue({ path, code: p.code, ...(Object.keys(p.params).length > 0 && { params: p.params }) });
  });
  return appFailure(request, 'invalid_input', undefined, { issues });
}
