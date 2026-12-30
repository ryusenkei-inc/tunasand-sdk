import type { ErrorCode } from '../gen/app/types.gen.ts';
import type * as Gen from '../gen/app/types.gen.ts';
import { FILE_SIZE_MAX, JSON_BODY_MAX } from '../api/values.ts';
import { formatMessage, type Locale, type ParamValue } from '@tunasand/foundation/i18n';
import { problemMessage, problemText } from '@tunasand/foundation/i18n';
import type { Immutable } from '../internal/immutable.ts';
import ja from '@tunasand/openapi/catalog/ja.json' with { type: 'json' };
import type { TunasandCatalog } from '../catalog.ts';

/* API のエラーと検査の問題の画面の文（本体の errorLabel、errorTitle、issueLabel と同じ文。照合は本体の試験）
   - 表はカタログの errors（対象の表示名、コードの文、状態の理由の文、対象ごとの文、見出し）と problems（検査の問題の文）
   - アプリの対象の表示名と対象ごとの文の追加（マニフェストの targets と messages）は引数で足す */

/** エラーの文言の表（カタログの errors の形） */
export type ErrorCatalog = TunasandCatalog['errors'];

/** 対象ごとの文の追加（own は自分のものだけを操作できるときの文、no_link は結び付くレコードがないアカウントの文） */
export type TargetMessages = Immutable<Gen.TargetMessages>;

/** やり直せば通りうるエラー（画面はこれだけに再試行のボタンを出す） */
export const RETRYABLE_ERRORS = ['rate_limited', 'upstream_failed', 'unavailable', 'writes_paused', 'job_failed', 'internal_error', 'network_error'] as const satisfies readonly ErrorCode[];

export type { ErrorCode };

type Table = Readonly<Record<string, string>>;

/** 文に差し込むエラーの補足の値（応答の params。target はコアの対象の種類か、アプリの対象かコレクションの id） */
export type ErrorLabelParams = Readonly<{ target?: string; name?: string; count?: number; by?: string; reason?: string; resource?: string; feature?: string }>;

const NONE = 'none';
const has = (table: Table, key: string | undefined): key is string => key !== undefined && Object.hasOwn(table, key);

function argsOf(code: ErrorCode, p: ErrorLabelParams, targets: Table, problems: Table, locale?: Locale): Record<string, ParamValue> {
  const label = has(targets, p.target) ? targets[p.target] : code === 'api_key_forbidden' ? p.target : undefined;
  return {
    target: label ?? NONE,
    name: p.name === undefined ? NONE : problemMessage(p.name, problems, locale),
    count: p.count ?? 0,
    by: p.by ?? NONE,
    reason: p.reason ?? NONE,
    resource: p.resource ?? NONE,
    feature: p.feature ?? NONE,
    fileMaxMB: FILE_SIZE_MAX / 1024 / 1024,
    bodyMaxMB: JSON_BODY_MAX / 1024 / 1024,
  };
}

function messageOf(code: ErrorCode, p: ErrorLabelParams, messages: TargetMessages, catalog: ErrorCatalog): string {
  const own: Table = catalog.own;
  const noLink: Table = catalog.no_link;
  const states: Table = catalog.states;
  if (code === 'own_only') return (p.target && messages.own?.[p.target]) || (has(own, p.target) ? own[p.target]! : catalog.codes.own_only);
  if (code === 'no_linked_record') return (p.target && messages.no_link?.[p.target]) || (has(noLink, p.target) ? noLink[p.target]! : catalog.codes.no_linked_record);
  if (code === 'invalid_state' && has(states, p.reason)) return states[p.reason]!;
  return catalog.codes[code];
}

/** エラーの画面の文（targets は対象の表示名、messages は対象ごとの文の追加、problems は name に入る問題の文） */
export function errorLabel(code: ErrorCode, params: ErrorLabelParams = {}, targets: Table = ja.errors.targets, messages: TargetMessages = {}, catalog: ErrorCatalog = ja.errors, problems: Table = ja.problems, locale?: Locale): string {
  const args = argsOf(code, params, targets, problems, locale);
  if (code === 'no_linked_record' && params.name === undefined) args.name = catalog.linkedRecord;
  return formatMessage(messageOf(code, params, messages, catalog), args, locale);
}

/** エラーのトーストの見出し（項目ごとの理由がすべて未入力なら必須項目のエラー） */
export const errorTitle = (code: ErrorCode, issues: readonly { message: string }[] = [], catalog: ErrorCatalog = ja.errors): string =>
  code === 'invalid_input' && issues.length > 0 && issues.every((i) => i.message.endsWith('未入力')) ? catalog.requiredTitle : catalog.titles[code];

/** アプリの対象ごとの文をまとめる（同じ対象はあとのアプリの文） */
export const mergeMessages = (list: readonly (TargetMessages | undefined)[]): TargetMessages => ({
  own: Object.assign({}, ...list.map((m) => m?.own ?? {})) as Record<string, string>,
  no_link: Object.assign({}, ...list.map((m) => m?.no_link ?? {})) as Record<string, string>,
});

/** 既定の形の問題の文を画面の文に（問題でない文はそのまま。extra はアプリの表） */
export const problemLabel = (text: string, extra: Table = {}, problems: Table = ja.problems): string => problemMessage(text, { ...extra, ...problems });

const ARGUMENT = /\{\s*([A-Za-z_]\w*)\s*[,}]/g;
const hasParams = (message: string, params: Readonly<Record<string, ParamValue>> = {}): boolean => [...message.matchAll(ARGUMENT)].every((m) => Object.hasOwn(params, m[1]!));

/** コードと差し込みを持つ結果の画面の文（issues、取り込みの問題。extra はアプリの表） */
export function issueLabel(issue: Readonly<{ message: string; code?: string; params?: Readonly<Record<string, ParamValue>> }>, extra: Table = {}, problems: Table = ja.problems): string {
  const messages = { ...extra, ...problems };
  return issue.code !== undefined && Object.hasOwn(messages, issue.code) && hasParams(messages[issue.code]!, issue.params)
    ? problemLabel(problemText({ code: issue.code, params: issue.params ?? {} }), extra, problems)
    : problemLabel(issue.message, extra, problems);
}
