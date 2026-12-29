import { describe, expect, it } from 'vitest';
import type { CollectionSchema } from './collection.ts';
import { applyFieldRules, autoFieldsOf, hiddenFieldsOf, restrictedChoicesOf, restrictedProblemsOf, schemaRulesOf, type SchemaRule } from './rules.ts';
import { strictSchema } from './test/strict.ts';

const MODEL: CollectionSchema = strictSchema({
  collections: [
    {
      id: '01900000-0000-7000-8000-000000000057',
      slug: 'post',
      label: '投稿',
      fields: [
        { key: 'authors', label: '著者', type: 'reference', to: '01900000-0000-7000-8000-000000000018', multiple: true, when: { key: 'credit', in: ['standard'] }, empty_label: '編集部' },
        { key: 'category', label: '種類', type: 'select', options: [{ value: 'essay', label: 'エッセイ' }, { value: 'notice', label: 'お知らせ', restricted: true }] },
        { key: 'credit', label: '名義', type: 'select', options: [{ value: 'standard', label: '著者' }, { value: 'editorial', label: '編集部' }], derive: { from: 'category', map: { notice: 'editorial' }, otherwise: 'standard' } },
        { key: 'memo', label: 'メモ', type: 'text' },
        { key: 'published', label: '公開中の定義', type: 'long_text', app_written: true },
      ],
    },
    { id: '01900000-0000-7000-8000-000000000018', slug: 'author', label: '著者', fields: [{ key: 'name', label: '名前', type: 'text' }] },
  ],
});

describe('スキーマの宣言からフィールドの宣言（schemaRulesOf）', () => {
  it('決まる値・条件・限定の選択肢を、宣言のある項目だけ変換', () => {
    expect(schemaRulesOf(MODEL)).toEqual([
      { collection: '01900000-0000-7000-8000-000000000057', key: 'authors', when: { key: 'credit', in: ['standard'] } },
      { collection: '01900000-0000-7000-8000-000000000057', key: 'category', restricted: { values: ['notice'], message: 'option_restricted {"field":"種類"}' } },
      { collection: '01900000-0000-7000-8000-000000000057', key: 'credit', auto: true, derive: { from: 'category', map: { notice: 'editorial' }, otherwise: 'standard' } },
      { collection: '01900000-0000-7000-8000-000000000057', key: 'published', auto: true },
    ]);
  });

  it('検査: 決まる値が選択肢にない・元の項目が選択肢でないスキーマは不正', () => {
    const credit = (derive: unknown) => ({ collections: [{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [{ key: 'category', label: '種類', type: 'select', options: [{ value: 'a', label: 'A' }] }, { key: 'memo', label: 'メモ', type: 'text' }, { key: 'credit', label: '名義', type: 'select', options: [{ value: 'x', label: 'X' }], derive }] }] });
    expect(() => strictSchema(credit({ from: 'category', map: { a: 'y' }, otherwise: 'x' }))).toThrow();
    expect(() => strictSchema(credit({ from: 'memo', map: {}, otherwise: 'x' }))).toThrow();
    expect(() => strictSchema(credit({ from: 'category', map: { a: 'x' }, otherwise: 'x' }))).not.toThrow();
  });
});

const RULES: readonly SchemaRule[] = [
  { collection: '01900000-0000-7000-8000-000000000001', key: 'format', auto: true, derive: { from: 'kind', map: { news: 'editorial' }, otherwise: 'standard' } },
  { collection: '01900000-0000-7000-8000-000000000001', key: 'writers', when: { key: 'format', in: ['standard'] } },
  { collection: '01900000-0000-7000-8000-000000000001', key: 'kind', restricted: { values: ['news'], message: '編集部だけ' } },
  { collection: '01900000-0000-7000-8000-000000000049', key: 'note', auto: true },
];

describe('フィールドの宣言', () => {
  it('決まる値と表示の条件: 種類から名義を決め、条件に合わない項目は空に', () => {
    expect(applyFieldRules(RULES, '01900000-0000-7000-8000-000000000001', { kind: 'news', writers: ['w1'] })).toEqual({ kind: 'news', format: 'editorial', writers: [] });
    expect(applyFieldRules(RULES, '01900000-0000-7000-8000-000000000001', { kind: 'essay', writers: ['w1'] })).toEqual({ kind: 'essay', format: 'standard', writers: ['w1'] });
    expect([...hiddenFieldsOf(RULES, '01900000-0000-7000-8000-000000000001', { format: 'editorial' })]).toEqual(['writers']);
  });

  it('値を決める項目と選択できない選択肢: コレクションごと、公開が可のアカウントは制限なし', () => {
    expect([...autoFieldsOf(RULES, '01900000-0000-7000-8000-000000000001')]).toEqual(['format']);
    expect(restrictedChoicesOf(RULES, '01900000-0000-7000-8000-000000000001', false)).toEqual({ kind: ['news'] });
    expect(restrictedChoicesOf(RULES, '01900000-0000-7000-8000-000000000001', true)).toEqual({});
    expect(restrictedProblemsOf(RULES, '01900000-0000-7000-8000-000000000001', { kind: 'news' }, false)).toEqual([{ path: 'kind', message: '編集部だけ' }]);
    expect(restrictedProblemsOf(RULES, '01900000-0000-7000-8000-000000000001', { kind: 'news' }, true)).toEqual([]);
  });
});
