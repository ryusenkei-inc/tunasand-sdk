import { problemMessage } from '../../internal/messages.ts';
import { RICH_TEXT_PROBLEM_MESSAGES } from '../labels/ja.ts';

/** 問題の既定の文を画面の文に（試験で文を確かめる） */
export const ja = (text: string): string => problemMessage(text, RICH_TEXT_PROBLEM_MESSAGES);

/** 本文の検査の結果の文を画面の文に */
export const jaProblems = <P extends { message: string }>(problems: readonly P[]): P[] => problems.map((p) => ({ ...p, message: ja(p.message) }));
