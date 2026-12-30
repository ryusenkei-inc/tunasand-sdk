import { formatMessage, type ParamsArg, type ParamValue, problemFactory, problemText } from '../internal/messages.ts';
import { BODY_GUIDE_LABELS, RICH_TEXT_PROBLEM_MESSAGES, CORE_COMPONENT_LABELS } from './labels/ja.ts';

/* 本文の検査の問題（コードは labels/ja.ts のキー）と、表示の文言の取り出し */

type Messages = typeof RICH_TEXT_PROBLEM_MESSAGES;
export type RichTextProblemCode = keyof Messages;

/** 本文の検査の問題を作る */
export const richTextProblem = problemFactory(RICH_TEXT_PROBLEM_MESSAGES);

/** 問題の英語の既定の文（zod の message と検査の issues に入れ、problemOf で戻す） */
export const richTextProblemText = <K extends RichTextProblemCode>(code: K, ...params: ParamsArg<Messages[K]>): string => problemText(richTextProblem(code, ...params));

/** Markdown の説明の文言（文言が ' で囲んだ記号を持つので、差し込みの型は文言から導かない） */
export const guideText = (key: keyof typeof BODY_GUIDE_LABELS, params?: Readonly<Record<string, ParamValue>>): string => formatMessage(BODY_GUIDE_LABELS[key], params);

/** 部品の説明の文言（核の部品の説明と、宣言した部品の説明の組み立て） */
export const componentText = (key: keyof typeof CORE_COMPONENT_LABELS, params?: Readonly<Record<string, ParamValue>>): string => formatMessage(CORE_COMPONENT_LABELS[key], params);
