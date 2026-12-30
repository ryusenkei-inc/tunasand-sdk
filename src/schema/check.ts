import { valueText } from './problems.ts';
import type { z } from 'zod';
import { fieldZod } from './input.ts';
import { isMoney } from '@tunasand/foundation/money';
import { isRecord } from './guards.ts';
import type { Collection, Counts, FieldDef, FieldProblem, SchemaDeclarations } from './collection.ts';

/* 項目の値の検査: コレクションの定義（必須・条件 when・未定の期限・参照の重なり）で値の組を検査
   値の形（文字数・形式・数値・件数・日時・本文・ファイルの参照など）: input.ts の fieldZod に委譲し、すべての格納先で同じ検査
   - メッセージ: 項目ごとに最初の1件、path は項目の key（まとまりの中は key・行の番号で連結） */

/** 項目が値の組に当てはまるか（条件なしは常に当てはまる、values は同じ階層の値） */
export const appliesTo = (field: FieldDef, values: Readonly<Record<string, unknown>>): boolean => !field.when || field.when.in.includes(String(values[field.when.key]));

/** 値の組に当てはまる項目だけ */
export const fieldsFor = <F extends FieldDef>(fields: readonly F[], values: Readonly<Record<string, unknown>>): F[] => fields.filter((f) => appliesTo(f, values));

// まとまりは中の項目がすべて空なら空（省略したまとまりは pickValues が項目ごとの空の値に展開するため、項目のない {} は形の検査の対象）
const isEmpty = (v: unknown): boolean =>
  v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0 && Object.values(v).every(isEmpty));

/** まとまりの件数の問題（なしは null、まとまり以外の件数は fieldZod が検査） */
function countProblem(f: FieldDef, v: unknown): string | null {
  if (!('multiple' in f) || !f.multiple || !Array.isArray(v) || !('max_items' in f || 'min_items' in f)) return null;
  const { min_items: minItems, max_items: maxItems } = f as Counts;
  if (maxItems !== undefined && v.length > maxItems) return valueText('value_max_items', f, { max: maxItems });
  if (minItems !== undefined && v.length < minItems) return valueText('value_min_items', f, { min: minItems });
  return null;
}

// コレクションの定義は保存のたびに同じオブジェクトのため、項目ごとに作成した検査を再利用（宣言した部品の一覧に変更があれば再作成）
const shapes = new WeakMap<FieldDef, Readonly<{ declared: SchemaDeclarations; schema: z.ZodType }>>();

/** 値の形の問題（なしは null、まとまり以外の項目、declared はスキーマで宣言した本文の部品と装飾） */
function shapeProblem(f: FieldDef, v: unknown, declared: SchemaDeclarations): string | null {
  let schema = shapes.get(f)?.declared === declared ? shapes.get(f)!.schema : undefined;
  if (!schema) shapes.set(f, { declared, schema: (schema = fieldZod({ ...f, required: false }, 'save', { declared })) });
  // 項目の定義にないメッセージ（zod の既定）は、項目の表示名を付けた汎用のメッセージに
  const parsed = schema.safeParse(v, { error: () => valueText('value_shape', f) });
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? valueText('value_shape', f));
}

/** 値をコレクションの定義で検査（stage は保存か提出、提出は保存の必須も含む、まとまりの中は path を key・行の番号で連結、declared はスキーマで宣言した本文の部品と装飾） */
export const checkFields = (collection: Collection, values: Readonly<Record<string, unknown>>, stage: 'save' | 'submit', declared: SchemaDeclarations = NONE): FieldProblem[] => checkList(collection.fields, values, stage, '', values, declared);

const NONE: SchemaDeclarations = {};

/** 未定の期限を過ぎた未定か（複数の値は空の配列を値とみなし、null だけが未定） */
const overdue = (f: FieldDef, v: unknown, root: Readonly<Record<string, unknown>>): boolean =>
  f.pending_until !== undefined && !isEmpty(root[f.pending_until]) && ('multiple' in f && f.multiple ? v === null || v === undefined : isEmpty(v));

function checkList(fields: readonly FieldDef[], values: Readonly<Record<string, unknown>>, stage: 'save' | 'submit', prefix: string, root: Readonly<Record<string, unknown>>, declared: SchemaDeclarations): FieldProblem[] {
  const problems: FieldProblem[] = [];
  for (const f of fieldsFor(fields, values)) {
    const v = values[f.key];
    const path = prefix + f.key;
    const needed = f.required === 'save' || (f.required === 'submit' && stage === 'submit');
    if (overdue(f, v, root)) {
      problems.push({ path, message: valueText('value_undetermined', f) });
      continue;
    }
    // まとまりの空の値は null（文字の空の値は空とみなさず、形の誤り）
    if (f.type === 'object' && typeof v === 'string') {
      problems.push({ path, message: valueText('value_shape', f) });
      continue;
    }
    if (isEmpty(v)) {
      if (needed) problems.push({ path, message: valueText('value_missing', f) });
      continue;
    }
    const problem = (message: string) => problems.push({ path, message });
    if (f.type === 'object') {
      const count = countProblem(f, v);
      if (count) problem(count);
      const rows = f.multiple ? v : [v];
      if (!Array.isArray(rows) || !rows.every(isRecord)) problem(valueText('value_shape', f));
      else rows.forEach((row, i) => problems.push(...checkList(f.fields, row, stage, f.multiple ? `${path}.${i}.` : `${path}.`, root, declared)));
      continue;
    }
    const shape = shapeProblem(f, v, declared);
    if (shape) problem(shape);
    if (f.type === 'reference' && f.unique && Array.isArray(v) && new Set(v).size < v.length) problem(valueText('value_duplicate', f));
  }
  return problems;
}

const isString = (v: unknown): boolean => typeof v === 'string';

/** 1つ分の値の JSON の形（まとまり以外、選択肢・形式・範囲は見ない） */
const SHAPE_OF: Readonly<Record<Exclude<FieldDef['type'], 'object'>, (v: unknown) => boolean>> = {
  text: isString,
  long_text: isString,
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  decimal: isString,
  money: isMoney,
  boolean: (v) => typeof v === 'boolean',
  email: isString,
  phone: isString,
  url: isString,
  date: isString,
  datetime: isString,
  select: isString,
  status: isString,
  reference: isString,
  end_user: isString,
  channel: isString,
  account: isString,
  label: isString,
  segment: isString,
  file: (v) => isRecord(v) && typeof v.id === 'string',
  rich_text: (v) => Array.isArray(v) && v.every(isRecord),
};

/** 1項目の形の問題（なしは null、値の JSON の形と長さの上限だけ） */
function shapeOnlyProblem(f: FieldDef, v: unknown, path: string, out: FieldProblem[]): void {
  if (v === undefined || v === null || (v === '' && f.type !== 'object')) return;
  const wrong = (): void => void out.push({ path, message: valueText('value_shape', f) });
  const multiple = 'multiple' in f && Boolean(f.multiple);
  const items = multiple ? v : [v];
  if (!Array.isArray(items)) return wrong();
  const { max_items: maxItems } = f as Counts;
  if (multiple && maxItems !== undefined && items.length > maxItems) out.push({ path, message: valueText('value_max_items', f, { max: maxItems }) });
  if (f.type === 'object') {
    if (!items.every(isRecord)) return wrong();
    items.forEach((row, i) => {
      for (const inner of f.fields) shapeOnlyProblem(inner, row[inner.key], multiple ? `${path}.${i}.${inner.key}` : `${path}.${inner.key}`, out);
    });
    return;
  }
  if (!items.every(SHAPE_OF[f.type])) return wrong();
  const maxLength = 'max_length' in f ? f.max_length : undefined;
  if (maxLength !== undefined && items.some((s) => (s as string).length > maxLength)) out.push({ path, message: valueText('value_max_length', f, { max: maxLength }) });
}

/**
 * 値の形だけの検査（項目の種類ごとの JSON の形と長さの上限、keys は対象の最上位の項目の key）
 * - 見ないもの: 必須、条件 when、選択肢、形式 pattern、下限、範囲（保存の差に当てる規則の側）
 */
export function shapeProblems(collection: Collection, values: Readonly<Record<string, unknown>>, keys: ReadonlySet<string>): FieldProblem[] {
  const out: FieldProblem[] = [];
  for (const f of collection.fields) if (keys.has(f.key)) shapeOnlyProblem(f, values[f.key], f.key, out);
  return out;
}
