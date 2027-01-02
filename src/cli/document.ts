import { readFileSync } from 'node:fs';
import type { ErrorObject, ValidateFunction } from 'ajv/dist/2020.js';

/* 文書のディレクトリ（template.ts と port.ts）が共有する、JSON の文書の読み込みと形の検査 */

/** 形に合わない箇所（path は JSON Pointer） */
export type DocumentProblem = Readonly<{ path: string; message: string }>;

/** 箇所（余分なキーは、そのキーの箇所） */
const pathOf = (e: ErrorObject): string => (e.keyword === 'additionalProperties' ? `${e.instancePath}/${e.params.additionalProperty}` : e.instancePath || '/');

/** ファイルの文書（読めない JSON は unreadable、形に合わなければ problems） */
export function documentOf<T>(file: string, validate: ValidateFunction<T>): Readonly<{ document: T } | { unreadable: true } | { problems: readonly DocumentProblem[] }> {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return { unreadable: true };
  }
  if (validate(value)) return { document: value };
  return { problems: (validate.errors ?? []).map((e) => ({ path: pathOf(e), message: `${e.keyword}: ${e.message ?? ''}`.trim() })) };
}
