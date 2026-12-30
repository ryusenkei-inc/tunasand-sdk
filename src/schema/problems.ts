import { formatMessage, type ParamsArg, type Problem, problemFactory, problemText } from '@tunasand/foundation/i18n';
import { SCHEMA_PROBLEM_MESSAGES_EN } from './labels/en.ts';
import { SCHEMA_PROBLEM_MESSAGES } from './labels/ja.ts';

/* コンテンツスキーマの検査の問題（コードは labels/ja.ts のキー） */

type Messages = typeof SCHEMA_PROBLEM_MESSAGES;
export type SchemaProblemCode = keyof Messages;

/** コンテンツスキーマの検査の問題を作る */
export const schemaProblem = problemFactory(SCHEMA_PROBLEM_MESSAGES);

/** 問題の英語の文（表の外のコードは既定の形） */
export const schemaProblemEnglish = (p: Problem): string => (Object.hasOwn(SCHEMA_PROBLEM_MESSAGES_EN, p.code) ? formatMessage(SCHEMA_PROBLEM_MESSAGES_EN[p.code as SchemaProblemCode], p.params, 'en') : problemText(p));

/** 問題の英語の既定の文（zod の message と検査の issues の message に入れ、problemOf で戻す） */
export const schemaProblemText = <K extends SchemaProblemCode>(code: K, ...params: ParamsArg<Messages[K]>): string => problemText(schemaProblem(code, ...params));

/** レコードの値の問題のコード */
type ValueCode = Extract<SchemaProblemCode, `value_${string}`>;

/** レコードの値の問題の英語の既定の文（field は項目の表示名、params は字数・件数・範囲） */
export const valueText = (code: ValueCode, field: Readonly<{ label: string }>, params: Readonly<Record<string, number>> = {}): string => problemText({ code, params: { field: field.label, ...params } });
