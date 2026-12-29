import { describe, expectTypeOf, it } from 'vitest';
import type { CollectionSchema, ResolvedSchema, FieldDef, ResolvedField } from './collection.ts';

describe('読み込みの結果と読み替えた定義のコレクション', () => {
  it('読み替えた定義は読み込みの結果として読め、逆は読めない', () => {
    expectTypeOf<ResolvedSchema>().toExtend<CollectionSchema>();
    expectTypeOf<CollectionSchema>().not.toExtend<ResolvedSchema>();
  });

  it('読み替えた定義の最上位の項目は見える範囲が必須', () => {
    expectTypeOf<ResolvedField>().toExtend<FieldDef>();
    expectTypeOf<{ key: 'a'; label: 'A'; type: 'text' }>().not.toExtend<ResolvedField>();
    expectTypeOf<{ key: 'a'; label: 'A'; type: 'text'; audience: 'none' }>().toExtend<ResolvedField>();
    expectTypeOf<{ key: 'p'; label: 'P'; type: 'end_user'; on_delete: 'cascade' }>().not.toExtend<ResolvedField>();
  });
});
