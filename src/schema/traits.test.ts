import { describe, expect, it } from 'vitest';
import { primaryCollectionOf, requiredPrimaryCollectionOf, sourceIdsOf, sourcesFieldOf, sourceCollectionOf } from './traits.ts';
import type { CollectionSchema, Collection } from './collection.ts';

const BODY = { key: 'body', label: '本文', type: 'rich_text', profile: { headings: [2], marks: [], components: [] } } as const;
const SOURCES = { key: 'sources', label: '出典', type: 'object', multiple: true, fields: [{ key: 'source', label: '出典', type: 'reference', to: '01900000-0000-7000-8000-000000000063' }, { key: 'note', label: '注記', type: 'long_text' }] } as const;
const END_USER: Collection = { id: '01900000-0000-7000-8000-000000000029', slug: 'end_user', label: '人', fields: [{ key: 'name', label: '名前', type: 'text' }] };
const POST: Collection = { id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', publication: true, fields: [{ key: 'title', label: '題', type: 'text' }, BODY, SOURCES] };
const REF: Collection = { id: '01900000-0000-7000-8000-000000000063', slug: 'ref', label: '参考', fields: [{ key: 'title', label: '題', type: 'text' }] };
const MODEL: CollectionSchema = { collections: [END_USER, { ...POST, id: '01900000-0000-7000-8000-000000000044', slug: 'note', publication: false }, POST, REF] };

describe('コレクションの性質', () => {
  it('主のコレクション: 公開の管理と本文の項目を持つ一覧のコレクションでスキーマの先頭、なければ null', () => {
    expect(primaryCollectionOf(MODEL)?.id).toBe('01900000-0000-7000-8000-000000000057');
    expect(primaryCollectionOf({ collections: [END_USER, { ...POST, format: 'object' }] })).toBeNull();
    expect(requiredPrimaryCollectionOf(MODEL).id).toBe('01900000-0000-7000-8000-000000000057');
    expect(() => requiredPrimaryCollectionOf({ collections: [END_USER] })).toThrow('body field');
  });

  it('出典の項目: 複数のまとまり sources で参照の項目 source を持つもの、出典のコレクションはその参照先', () => {
    expect(sourcesFieldOf(POST)).toMatchObject({ key: 'sources', to: '01900000-0000-7000-8000-000000000063' });
    expect(sourcesFieldOf({ ...POST, fields: [{ ...SOURCES, multiple: false }] })).toBeNull();
    expect(sourcesFieldOf(END_USER)).toBeNull();
    expect(sourceCollectionOf(MODEL)?.id).toBe('01900000-0000-7000-8000-000000000063');
    expect(sourceCollectionOf({ collections: [END_USER] })).toBeNull();
  });

  it('出典の値: 参照の ID を注の順で、空と形の誤りは除外', () => {
    expect(sourceIdsOf([{ source: 'a', '01900000-0000-7000-8000-000000000044': null }, { source: '' }, 'x', { source: 'b' }])).toEqual(['a', 'b']);
    expect(sourceIdsOf(null)).toEqual([]);
  });
});
