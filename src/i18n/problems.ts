import { formatMessage, type Locale, type ParamsArg, type ParamValue } from './index.ts';

/* 検査の問題: コードと差し込みの値。画面はコードを文言の表のキーにして引き、API・MCP・ログは英語の既定の文 problemText
   既定の文は `code {"name":"value"}` の形で、problemOf で問題に戻せる（zod の message のように文字列しか運べない所もこの形で運ぶ） */

/** 検査の問題（code は文言の表のキー、params は差し込みの値） */
export type Problem = Readonly<{ code: string; params: Readonly<Record<string, ParamValue>> }>;

/** 文言の表に合わせた問題の作り方（code は表のキー、差し込みの不足は型の誤り） */
export type ProblemFactory<M> = <K extends keyof M & string>(code: K, ...params: ParamsArg<M[K]>) => Problem;

/** 文言の表 messages のキーと差し込みで問題を作る関数 */
export const problemFactory =
  <M extends Readonly<Record<string, string>>>(_messages: M): ProblemFactory<M> =>
  (code, ...params) => ({ code, params: (params[0] ?? {}) as Problem['params'] });

/** 問題の英語の既定の文 */
export const problemText = (p: Problem): string => (Object.keys(p.params).length ? `${p.code} ${JSON.stringify(p.params)}` : p.code);

/** 文言の表 messages のキーと差し込みで既定の文を作る関数（zod の message のように文字列で運ぶ所） */
const problemTextFactory = <M extends Readonly<Record<string, string>>>(messages: M): (<K extends keyof M & string>(code: K, ...params: ParamsArg<M[K]>) => string) => {
  const problem = problemFactory(messages);
  return (code, ...params) => problemText(problem(code, ...params));
};

const PROBLEM_TEXT = /^([a-z][a-z0-9_]*)(?: (\{.*\}))?$/s;

/** 既定の文から問題（形が違えば undefined） */
export function problemOf(text: string): Problem | undefined {
  const m = PROBLEM_TEXT.exec(text);
  if (!m) return undefined;
  if (!m[2]) return { code: m[1]!, params: {} };
  try {
    const params: unknown = JSON.parse(m[2]);
    return typeof params === 'object' && params !== null && !Array.isArray(params) ? { code: m[1]!, params: params as Problem['params'] } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 既定の文を文言の表 messages の文に（表に無いコードと、既定の文の形でない文はそのまま）
 * - 差し込みの値が表のコードの既定の文なら、その値も表の文に（ブロックの位置つきの問題など、問題を包む問題）
 */
export function problemMessage(text: string, messages: Readonly<Record<string, string>>, locale?: Locale): string {
  const p = problemOf(text);
  if (!p || !Object.hasOwn(messages, p.code)) return text;
  const params = Object.fromEntries(Object.entries(p.params).map(([k, v]) => [k, typeof v === 'string' ? problemMessage(v, messages, locale) : v]));
  return formatMessage(messages[p.code]!, params, locale);
}
