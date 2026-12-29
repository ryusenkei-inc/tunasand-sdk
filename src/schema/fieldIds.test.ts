import { describe, expect, it } from 'vitest';
import type { CollectionSchema, FieldDef } from './collection.ts';
import { fieldByRef } from './collection.ts';
import { FIELD_ID_PATTERN, fieldIdProblems, keyOfFieldRef, withFieldIds, withFieldKeys } from './fieldIds.ts';

const text = (key: string, id?: string): FieldDef => ({ key, label: key, type: 'text', ...(id && { id }) }) as FieldDef;
const schemaOf = (...fields: FieldDef[]): CollectionSchema => ({ collections: [{ id: 'article', slug: 'articles', label: 'a', fields }] }) as unknown as CollectionSchema;
const idsOf = (s: CollectionSchema) => s.collections[0]!.fields.map((f) => f.id);
const idAt = (n: number) => `01900000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const sequence = () => {
  let n = 0;
  return () => idAt(++n);
};

describe('フィールドの内部の id', () => {
  it('id のない宣言は払い出しの id を振る', () => {
    const next = withFieldIds({ collections: [] }, schemaOf(text('title'), text('body')), sequence());
    expect(idsOf(next)).toEqual([idAt(1), idAt(2)]);
    expect(idsOf(next).every((id) => FIELD_ID_PATTERN.test(id!))).toBe(true);
  });

  it('key を変えても id は変わらず、id のない入力は今の版の同じ key の id を引き継ぐ', () => {
    const prev = withFieldIds({ collections: [] }, schemaOf(text('title')), sequence());
    const [id] = idsOf(prev);
    expect(idsOf(withFieldIds(prev, schemaOf(text('name', id)), sequence()))).toEqual([id]);
    expect(idsOf(withFieldIds(prev, schemaOf(text('title')), sequence()))).toEqual([id]);
  });

  it('引き継ぐ id をほかのフィールドが持てば、払い出しの id', () => {
    const prev = withFieldIds({ collections: [] }, schemaOf(text('title')), sequence());
    const [id] = idsOf(prev);
    const next = withFieldIds(prev, schemaOf(text('name', id), text('title')), () => idAt(9));
    expect(idsOf(next)).toEqual([id, idAt(9)]);
    expect(fieldIdProblems(next)).toEqual([]);
  });

  it('形の違反（UUID v7 でない値）と重なりを返す', () => {
    expect(fieldIdProblems(schemaOf(text('a', 'abcd1234'), text('b', idAt(1)), text('c', idAt(1)), text('d', '01900000-0000-4000-8000-000000000001')))).toEqual([
      { path: 'articles.a', code: 'field_id_invalid' },
      { path: 'articles.c', code: 'field_id_duplicate' },
      { path: 'articles.d', code: 'field_id_invalid' },
    ]);
  });
});

describe('項目の参照（内部の id か key）', () => {
  const collection = schemaOf(text('title', idAt(1)), text('body', idAt(2))).collections[0]!;

  it('UUID の形は内部の id、ほかは key で同じ項目を引くこと', () => {
    expect(fieldByRef(collection, idAt(1))).toBe(fieldByRef(collection, 'title'));
    expect(fieldByRef(collection, idAt(9))).toBeUndefined();
    expect([keyOfFieldRef(collection, idAt(2)), keyOfFieldRef(collection, 'body'), keyOfFieldRef(collection, idAt(9))]).toEqual(['body', 'body', idAt(9)]);
  });

  it('本文の項目の名前を key にし、同じ項目を両方で書いた key を返すこと', () => {
    expect(withFieldKeys(collection, { [idAt(1)]: 'a', body: 'b', _slug: 's' })).toEqual({ values: { title: 'a', body: 'b', _slug: 's' }, duplicates: [] });
    expect(withFieldKeys(collection, { title: 'a', [idAt(1)]: 'b' }).duplicates).toEqual(['title']);
  });
});
