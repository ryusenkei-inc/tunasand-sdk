import { IntlMessageFormat } from 'intl-messageformat';
import type { ICUArgs, Locale } from 'use-intl/core';
import type * as Gen from '../gen/app/types.gen.ts';

/* 文言（ICU MessageFormat）の書式と検査の問題
   - 書式は intl-messageformat、差し込みの型は use-intl の ICUArgs（型だけを読む。use-intl の実行の部分は react を読み込むので、api の入口から辿る所で読まない）。読めない文言は例外にならず文言の本体が返る
   - 問題の既定の文は `code {"name":"value"}` の形（API の issues の message と同じ）で、problemOf で問題に戻せる */

/** 差し込みの値 */
export type ParamValue = Gen.ParamValue;
type Params = Readonly<Record<string, ParamValue>>;

/** 文言の差し込みの値の形（数の種類は number） */
type MessageParams<S extends string> = ICUArgs<S, { ICUArgument: ParamValue; ICUNumberArgument: number }>;
/** 取り出しの引数（差し込みがなければ省く） */
export type ParamsArg<S extends string> = keyof MessageParams<S> extends never ? [] : [params: MessageParams<S>];

/** 取り出しの引数の差し込みの値（差し込みの値は ParamValue の表） */
export function paramsOf<S extends string>(params: ParamsArg<S>): Params;
export function paramsOf(params: readonly Params[]): Params {
  return params[0] ?? {};
}

/** 文言を1つ書式にする */
export function formatMessage(message: string, params: Params = {}, locale: Locale = 'ja'): string {
  try {
    const formatted = new IntlMessageFormat(message, locale).format(params);
    return typeof formatted === 'string' ? formatted : message;
  } catch {
    return message;
  }
}

/** 検査の問題（code は文言の表のキー、params は差し込みの値） */
export type Problem = Readonly<{ code: string; params: Params }>;

/** 文言の表 messages のキーと差し込みで問題を作る関数（差し込みの不足は型の誤り） */
export const problemFactory =
  <M extends Readonly<Record<string, string>>>(_messages: M) =>
  <K extends keyof M & string>(code: K, ...params: ParamsArg<M[K]>): Problem => ({ code, params: paramsOf(params) });

/** 問題の英語の既定の文 */
export const problemText = (p: Problem): string => (Object.keys(p.params).length ? `${p.code} ${JSON.stringify(p.params)}` : p.code);

const PROBLEM_TEXT = /^([a-z][a-z0-9_]*)(?: (\{.*\}))?$/s;

/** 既定の文から問題（形が違えば undefined） */
export function problemOf(text: string): Problem | undefined {
  const m = PROBLEM_TEXT.exec(text);
  if (!m) return undefined;
  if (!m[2]) return { code: m[1]!, params: {} };
  try {
    const params: unknown = JSON.parse(m[2]);
    return typeof params === 'object' && params !== null && !Array.isArray(params) ? { code: m[1]!, params: params as Params } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 既定の文を文言の表 messages の文に（表に無いコードと、既定の文の形でない文はそのまま）
 * - 差し込みの値が表のコードの既定の文なら、その値も表の文に（問題を包む問題）
 */
export function problemMessage(text: string, messages: Readonly<Record<string, string>>, locale?: Locale): string {
  const p = problemOf(text);
  if (!p || !Object.hasOwn(messages, p.code)) return text;
  const params = Object.fromEntries(Object.entries(p.params).map(([k, v]) => [k, typeof v === 'string' ? problemMessage(v, messages, locale) : v]));
  return formatMessage(messages[p.code]!, params, locale);
}
