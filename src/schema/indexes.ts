import { type Collection, type FieldDef, fieldPiiOf, isListCollection } from './collection.ts';
import { schemaProblemText as text } from './problems.ts';

/* コレクションの索引の宣言
   - 宣言できるのは、一覧のコレクションの最上位の単数の値で、テキスト、選択、ステータス、チェックボックス、数値、日付、日時だけ
   - 宣言のないフィールドの既定: ステータス、単数の選択、日付、日時が true。既定の索引は、宣言の true の後にフィールドの並びの先頭から上限まで
   - 要配慮個人情報（pii の sensitive）は宣言できず、既定も false */

/** 1つのコレクションの索引の上限（仕組みの列と外部キーの列を除く） */
export const COLLECTION_INDEX_LIMITS = { indexesMax: 8 } as const satisfies Readonly<Record<string, number>>;

const INDEXABLE_TYPES: ReadonlySet<string> = new Set(['text', 'select', 'status', 'boolean', 'number', 'decimal', 'money', 'date', 'datetime']);
const DEFAULT_TYPES: ReadonlySet<string> = new Set(['status', 'select', 'date', 'datetime']);

/** 索引を宣言できるフィールドか */
export const isIndexableField = (collection: Collection, f: FieldDef): boolean =>
  isListCollection(collection) && INDEXABLE_TYPES.has(f.type) && !('multiple' in f && f.multiple) && fieldPiiOf(collection, f) !== 'sensitive';

/** 索引を持つフィールド（宣言の true、続いて既定。上限まで） */
export function indexedFieldsOf(collection: Collection): FieldDef[] {
  const indexable = collection.fields.filter((f) => isIndexableField(collection, f));
  const declared = indexable.filter((f) => f.index === true);
  const defaults = indexable.filter((f) => f.index === undefined && DEFAULT_TYPES.has(f.type));
  const room = Math.max(0, COLLECTION_INDEX_LIMITS.indexesMax - declared.length);
  const picked = new Set([...declared, ...defaults.slice(0, room)]);
  return collection.fields.filter((f) => picked.has(f));
}

/** 索引の宣言の誤り（宣言できないフィールドの true と、宣言の true の上限の超過。スキーマの保存で拒む） */
export function indexProblems(collection: Collection): string[] {
  const declared = collection.fields.filter((f) => f.index === true);
  return [
    ...declared.filter((f) => !isIndexableField(collection, f)).map((f) => text('index_field_invalid', { collection: collection.slug, field: f.key })),
    ...(declared.length > COLLECTION_INDEX_LIMITS.indexesMax ? [text('indexes_too_many', { collection: collection.slug, max: COLLECTION_INDEX_LIMITS.indexesMax })] : []),
  ];
}
