import type * as Gen from '../gen/app/types.gen.ts';
import type { Immutable } from '../internal/immutable.ts';
import { type Collection, type CollectionSchema, type FieldDef, fieldByRef, isUuidShape } from './collection.ts';
import { isFilesCollection } from './filesCollection.ts';

/* フィールドの内部の id: コレクションの表の列の名前（f_<id>）に使い、変えない。利用者が見るフィールド ID（key）は変えてよい
   - 対象は最上位のフィールドだけ（まとまりの中は JSON の列の中の key）
   - 採番: 今の版に同じ key のフィールドがあればその id、なければ保存するプロジェクトが UUID v7 を払い出す（宣言とマニフェストは id を持たない）
   - 環境の間で同じ id になるのは、環境のコピーとスキーマの反映が id ごと写すことによる */

/** 内部の id の形（UUID v7 の正規の文字列） */
export const FIELD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** 内部の id の払い出し（UUID v7。払い出しは contract の ids.ts の newUuidV7 で、呼び出し元が渡す） */
export type NewFieldId = () => string;

/** フィールドの内部の id（保存したスキーマの最上位のフィールドは必ず持つ） */
export function fieldIdOf(field: FieldDef): string {
  if (!field.id) throw Object.assign(new Error('field_id_missing'), { code: field.key });
  return field.id;
}

function withCollectionFieldIds(collection: Collection, previous: Collection | undefined, newId: NewFieldId): Collection {
  const fields = collection.fields.map((f) => {
    if (f.id) return f;
    const kept = previous?.fields.find((p) => p.key === f.key)?.id;
    return { ...f, id: kept && !collection.fields.some((x) => x.id === kept) ? kept : newId() };
  });
  return { ...collection, fields };
}

/** id のない最上位のフィールドに内部の id を振ったスキーマ（previous は今の版。files のコレクションは表 files の固定の列なので振らない） */
export const withFieldIds = (previous: CollectionSchema, next: CollectionSchema, newId: NewFieldId): CollectionSchema => ({
  ...next,
  collections: next.collections.map((c) => (isFilesCollection(c) ? c : withCollectionFieldIds(c, previous.collections.find((p) => p.id === c.id), newId))),
});

/** 内部の id を除いたスキーマ（id を振っただけの差を比べないため） */
export const withoutFieldIds = (schema: CollectionSchema): CollectionSchema => ({
  ...schema,
  collections: schema.collections.map((c) => ({ ...c, fields: c.fields.map(({ id: _, ...f }) => f as FieldDef) })),
});

/** 内部の id の誤り（形の違反と、コレクションの中の重なり。path はコレクションのスラッグとフィールドの key） */
type FieldIdProblem = Readonly<{ path: string; code: 'field_id_invalid' | 'field_id_duplicate' }>;

export function fieldIdProblems(schema: CollectionSchema): FieldIdProblem[] {
  return schema.collections.filter((c) => !isFilesCollection(c)).flatMap((c) => {
    const seen = new Set<string>();
    return c.fields.flatMap((f): FieldIdProblem[] => {
      const path = `${c.slug}.${f.key}`;
      if (!f.id || !FIELD_ID_PATTERN.test(f.id)) return [{ path, code: 'field_id_invalid' }];
      if (seen.has(f.id)) return [{ path, code: 'field_id_duplicate' }];
      seen.add(f.id);
      return [];
    });
  });
}

/** 入力の項目の参照の key（UUID の形なら内部の id から引く。見つからない id と key はそのまま） */
export const keyOfFieldRef = (collection: Collection, ref: string): string => (isUuidShape(ref) ? (collection.fields.find((f) => f.id === ref)?.key ?? ref) : ref);

/** 本文の項目の名前を key にした値（名前は内部の id か key。同じ項目を両方で書いた項目の key は duplicates） */
export function withFieldKeys(collection: Collection, values: Readonly<Record<string, unknown>>): Readonly<{ values: Record<string, unknown>; duplicates: readonly string[] }> {
  const out: Record<string, unknown> = {};
  const duplicates: string[] = [];
  for (const [ref, value] of Object.entries(values)) {
    const key = keyOfFieldRef(collection, ref);
    if (Object.hasOwn(out, key)) duplicates.push(key);
    out[key] = value;
  }
  return { values: out, duplicates };
}

/** 保存した参照の応答の項目（内部の id と key。入力はこの形も受ける） */
export type FieldRef = Immutable<Gen.FieldRef>;

/** 入力の参照（項目の内部の id か key）の保存の値（項目は内部の id、項目でない値と見つからない参照はそのまま） */
export const storedFieldRef = (collection: Collection, ref: string): string => fieldByRef(collection, ref)?.id ?? ref;

/** 保存した参照の応答の値（項目は FieldRef、項目でない値はそのまま） */
export function fieldRefView(collection: Collection | undefined, ref: string): FieldRef | string {
  const found = collection && fieldByRef(collection, ref);
  return found?.id ? { id: found.id, key: found.key } : ref;
}

/** 入力の参照の値（応答の FieldRef の形は内部の id に、ほかの値はそのまま） */
export const refOfInput = (value: unknown): unknown => (typeof value === 'object' && value !== null && typeof (value as FieldRef).id === 'string' && typeof (value as FieldRef).key === 'string' ? (value as FieldRef).id : value);

/** 応答の参照の key（画面が項目を key で扱うため。項目でない値はそのまま） */
export const keyOfRef = (ref: string | FieldRef): string => (typeof ref === 'string' ? ref : ref.key);

