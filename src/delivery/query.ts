import type { ListPage } from '../api/pages.ts';
import type { Collection, FieldDef } from '../internal/schemaDocument.ts';
import { isRecord } from '../internal/guards.ts';
import type { FilterOp } from '../gen/app/types.gen.ts';
import { FilterOpSchema } from '../gen/app/schemas.gen.ts';
import type { FieldPath } from './fields.ts';
import type { EntitledField, FieldsOf, Item, SingleValue, UndeliveredField } from './values.ts';

/* 配信 API の一覧の指定: コレクションの一覧の絞り込み・並べ替え・ページ送りのクエリ
   文法: サーバーの配信の query と同じ
   - limit・cursor: ページ送り、応答は { data, next_cursor }
   - order: 並べ替えの key の配列（先頭にマイナスで降順）
   - ids: レコードの _id のいずれか
   - fields: 返す項目の選択と参照の展開（応答の型は fields.ts の Selected）
   - filter: 項目の key ごとの演算（一致・不一致・in・範囲・前方一致・値あり・なし）
   型: スキーマを TypeScript の定数（as const）で持つときだけ、項目の key と値の型まで絞り込み */

/** 範囲の指定（両端を含む） */
type Range<V> = Readonly<{ gte?: V; lte?: V }>;

type Scalar<F extends FieldDef> = F extends { type: 'reference' } ? string : NonNullable<SingleValue<F>>;

/** 演算ごとの値（in は値の配列、exists は値あり・なしの真偽） */
type Ops<V, O extends FilterOp> = Readonly<{ [K in O]?: K extends 'in' ? readonly V[] : K extends 'exists' ? boolean : V }>;

/** 項目の種類ごとの絞り込みの値（値だけの指定は一致） */
type FilterValue<F extends FieldDef> = F extends UndeliveredField | EntitledField
  ? never
  : F extends { type: 'select' | 'reference'; multiple: true }
    ? Scalar<F> | Ops<Scalar<F>, 'eq' | 'in'>
    : F extends { multiple: true }
      ? never
      : F extends { type: 'text' }
        ? string | Ops<string, 'eq' | 'ne' | 'in' | 'begins' | 'exists'>
        : F extends { type: 'select' | 'status' | 'reference' }
          ? Scalar<F> | Ops<Scalar<F>, 'eq' | 'ne' | 'in' | 'exists'>
          : F extends { type: 'boolean' }
            ? boolean
            : F extends { type: 'number' | 'decimal' | 'date' }
              ? Scalar<F> | Ops<Scalar<F>, 'eq' | 'ne' | 'gte' | 'lte' | 'exists'>
              : F extends { type: 'datetime' }
                ? Ops<string, 'gte' | 'lte' | 'exists'>
                : F extends { type: 'money' }
                  ? Ops<never, 'exists'>
                  : never;

/** 並べ替えできる項目の key（単数の文字・数値・金額（額の順）・日付・日時・選択肢・チェックボックス） */
type SortableKey<T extends Collection> = FieldsOf<T> extends infer F ? (F extends UndeliveredField | EntitledField | { multiple: true } ? never : F extends { type: 'text' | 'number' | 'decimal' | 'money' | 'date' | 'datetime' | 'select' | 'status' | 'boolean'; key: infer K extends string } ? K : never) : never;

/** 並べ替えの key（項目・公開日時・作成日時・更新日時・_id） */
type OrderKey<T extends Collection> = SortableKey<T> | '_published_at' | '_created_at' | '_updated_at' | '_id';

/** 絞り込みの指定（項目の key ごと、公開日時・作成日時・更新日時は範囲） */
export type ListFilter<T extends Collection = Collection> = Readonly<{ [F in FieldsOf<T> as [FilterValue<F>] extends [never] ? never : F['key']]?: FilterValue<F> } & { _published_at?: Range<string>; _created_at?: Range<string>; _updated_at?: Range<string> }>;

/**
 * コレクションの一覧の指定
 * - limit: 1ページの件数（サーバーの上限は100）
 * - cursor: 前のページの next_cursor
 * - order: 並べ替えの key の配列（`-` の接頭辞で降順、最後に _id を自動で追加）
 * - ids: レコードの _id のいずれか（100個まで、順は order の順）
 * - fields: 返す項目と展開する参照（選択した key だけを返す、展開は深さ1）
 * - filter: 項目の key ごとの絞り込み（複数の値の項目は値を含むレコード、ne は値なしのレコードを含む）
 */
export type ListQuery<T extends Collection = Collection> = Readonly<{
  limit?: number;
  cursor?: string | null;
  order?: readonly (OrderKey<T> | `-${OrderKey<T>}`)[];
  ids?: readonly string[];
  fields?: readonly FieldPath<T>[];
  filter?: ListFilter<T>;
}>;

/** ページ送りの応答（next_cursor は次のページの cursor、最後のページは null） */
export type Page<I = Item> = ListPage<I>;

/** どのコレクションの一覧の指定も受け取る形（型の検査は ListQuery の側） */
type QueryShape = Readonly<{ limit?: number; cursor?: string | null; order?: readonly string[]; ids?: readonly string[]; fields?: readonly string[]; filter?: Readonly<Record<string, unknown>> }>;

const OPS: readonly FilterOp[] = FilterOpSchema.enum;

/** クエリの組（配列の値はパラメーターの繰り返し） */
export type QueryParams = Readonly<Record<string, string | readonly string[]>>;

/** クエリの組から URLSearchParams（配列の値は同じ名前で繰り返す） */
export const searchParamsOf = (params: QueryParams): URLSearchParams => {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) for (const v of typeof value === 'string' ? [value] : value) search.append(name, v);
  return search;
};

/** fields の値の検査（コンマを含む値はクエリで区切れない） */
const joined = (values: readonly unknown[]): string => {
  const parts = values.map(String);
  if (parts.some((p) => p.includes(','))) throw new Error('fields values must not contain a comma');
  return parts.join(',');
};

/** 一覧の指定をクエリの組に（find・get・subPath の params、一式の path に使用、1件の取得の fields にも使用。in と ids はパラメーターの繰り返し） */
export function listParams(query: QueryShape): QueryParams {
  const params: Record<string, string | readonly string[]> = {};
  for (const [key, value] of Object.entries(query.filter ?? {})) {
    if (value === undefined) continue;
    if (!isRecord(value)) {
      params[`filter[${key}]`] = String(value);
      continue;
    }
    for (const op of OPS) {
      const operand = value[op];
      if (operand !== undefined) params[`filter[${key}][${op}]`] = op === 'in' && Array.isArray(operand) ? operand.map(String) : String(operand);
    }
  }
  if (query.ids) params.ids = query.ids.map(String);
  if (query.fields?.length) params.fields = joined(query.fields);
  if (query.order?.length) params.order = query.order.join(',');
  if (query.limit !== undefined) params.limit = String(query.limit);
  if (query.cursor) params.cursor = query.cursor;
  return params;
}
