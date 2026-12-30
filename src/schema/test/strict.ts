import { RICH_TEXT_PROBLEM_MESSAGES } from '../../rich-text/index.ts';
import { problemMessage } from '../../internal/messages.ts';
import { resolvedSchema } from '../audience.ts';
import { SCHEMA_PROBLEM_MESSAGES } from '../labels/ja.ts';
import type { ResolvedSchema } from '../collection.ts';
import { parseSchema, ruleIssues } from '../schema.ts';

/** 問題の既定の文を画面の文に（試験で文を確かめる） */
export const ja = (text: string): string => problemMessage(text, { ...RICH_TEXT_PROBLEM_MESSAGES, ...SCHEMA_PROBLEM_MESSAGES });

/** 値の検査の結果の文を画面の文に */
export const jaProblems = <P extends { message: string }>(problems: readonly P[]): P[] => problems.map((p) => ({ ...p, message: ja(p.message) }));

/** 試験の読み込み: 全部の規則を当て、問題があれば画面の文をつないだ例外、なければ読み替えた定義 */
export function strictSchema(json: unknown): ResolvedSchema {
  const schema = parseSchema(json);
  const issues = ruleIssues(schema);
  if (issues.length) throw new Error(issues.map((i) => ja(i.message)).join('\n'));
  return resolvedSchema(schema);
}
