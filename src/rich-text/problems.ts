import { formatMessage, type ParamsArg, type ParamValue, problemFactory, problemText } from '@tunasand/foundation/i18n';
import { BODY_GUIDE_LABELS, RICH_TEXT_PROBLEM_MESSAGES, CORE_COMPONENT_LABELS } from './labels/ja.ts';

/* 本文の検査の問題（コードは labels/ja.ts のキー）と、表示の文言の取り出し */

type Messages = typeof RICH_TEXT_PROBLEM_MESSAGES;
export type RichTextProblemCode = keyof Messages;

/** 本文の検査の問題を作る */
export const richTextProblem = problemFactory(RICH_TEXT_PROBLEM_MESSAGES);

/** 問題の英語の既定の文（zod の message と検査の issues に入れ、problemOf で戻す） */
export const richTextProblemText = <K extends RichTextProblemCode>(code: K, ...params: ParamsArg<Messages[K]>): string => problemText(richTextProblem(code, ...params));

type Guide = typeof BODY_GUIDE_LABELS;

/** Markdown の説明の文言 */
export const guideText = <K extends keyof Guide>(key: K, ...params: ParamsArg<Guide[K]>): string => formatMessage(BODY_GUIDE_LABELS[key], params[0] as Readonly<Record<string, ParamValue>> | undefined);

type Components = typeof CORE_COMPONENT_LABELS;

/** 部品の説明の文言（核の部品の説明と、宣言した部品の説明の組み立て） */
export const componentText = <K extends keyof Components>(key: K, ...params: ParamsArg<Components[K]>): string => formatMessage(CORE_COMPONENT_LABELS[key], params[0] as Readonly<Record<string, ParamValue>> | undefined);
