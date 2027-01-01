import type { CollectionSchema } from '../internal/schemaDocument.ts';
import type { DeliveredFile } from './media.ts';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { createDeliveryClock, fieldOf, limitOf, optionLabels, pagePath, publicRecordPathOf } from './schema.ts';
import type { ItemOf, RecordRef } from './values.ts';

const SCHEMA = {
  collections: [
    {
      id: '01900000-0000-7000-8000-000000000057', slug: 'post',
      label: '投稿',
      fields: [
        { key: 'title', label: 'タイトル', type: 'text', max_length: 40 },
        { key: 'kind', label: '種類', type: 'select', options: [{ value: 'note', label: 'メモ' }, { value: 'essay', label: 'エッセイ' }] },
        { key: 'links', label: 'リンク', type: 'object', multiple: true, fields: [{ key: 'kind', label: '種類', type: 'select', options: [{ value: 'x', label: 'X' }] }] },
        { key: 'image', label: '画像', type: 'file' },
        { key: 'tags', label: 'タグ', type: 'reference', to: '01900000-0000-7000-8000-000000000074', multiple: true },
      ],
      pages: [{ when: { key: 'kind', in: ['essay'] }, path: '/essays/{_slug}' }, { path: '/posts/{_slug}' }],
    },
    { id: '01900000-0000-7000-8000-000000000074', slug: 'tag', label: 'タグ', fields: [] },
  ],
} as const satisfies CollectionSchema;

describe('スキーマの読み取り', () => {
  it('選択肢の表示名（まとまりの中も）', () => {
    expect(optionLabels(SCHEMA, 'post', 'kind')).toEqual({ note: 'メモ', essay: 'エッセイ' });
    expect(optionLabels(SCHEMA, 'post', 'links.kind')).toEqual({ x: 'X' });
    expect(optionLabels(SCHEMA, 'post', 'title')).toEqual({});
  });

  it('項目の宣言の上限（項目・宣言がなければ例外）', () => {
    expect(limitOf(fieldOf(SCHEMA, 'post', 'title'), 'max_length')).toBe(40);
    expect(() => fieldOf(SCHEMA, 'post', 'none')).toThrow();
    expect(() => limitOf(fieldOf(SCHEMA, 'post', 'kind'), 'max_items')).toThrow();
  });

  it('タイムゾーンの日付と日時', () => {
    const clock = createDeliveryClock('Asia/Tokyo');
    expect(clock.dated('2026-01-01T15:30:00.000Z')).toEqual({ date: '2026-01-02', at: '2026-01-01T15:30:00.000Z' });
    expect(clock.dated('2026-01-02')).toEqual({ date: '2026-01-02', at: '2026-01-01T15:00:00.000Z' });
  });

  it('コレクションの宣言から導く値の型', () => {
    type Post = ItemOf<(typeof SCHEMA)['collections'][0]>;
    expectTypeOf<Post['title']>().toEqualTypeOf<string | null>();
    expectTypeOf<Post['kind']>().toEqualTypeOf<'note' | 'essay' | null>();
    expectTypeOf<Post['image']>().toEqualTypeOf<DeliveredFile | null>();
    expectTypeOf<Post['tags']>().toEqualTypeOf<readonly RecordRef[] | null>();
    expectTypeOf<NonNullable<Post['links']>[number]['kind']>().toEqualTypeOf<'x' | null>();
  });
});

const PAGES = {
  collections: [
    {
      id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [],
      pages: [
        { path: '/posts' },
        { when: { key: 'kind', in: ['essay'] }, path: '/essays/{_slug}', public: [{ key: 'listed', truthy: true }] },
        { path: '/posts/{year}/{_slug}', public: [{ key: 'kind', not_in: ['draft'] }, { key: 'release_at', not_future: true }] },
      ],
    },
    { id: '01900000-0000-7000-8000-000000000074', slug: 'tag', label: 'タグ', fields: [] },
  ],
} as const satisfies CollectionSchema;

describe('ページのパス', () => {
  it('宣言の順に when に合う変数つきのパスを選び、値を URI の区間に符号化すること', () => {
    expect(pagePath(PAGES, 'post', { _slug: 'a b', kind: 'essay' })).toBe('/essays/a%20b');
    expect(pagePath(PAGES, 'post', { _slug: 'x', kind: 'note', year: 2026 })).toBe('/posts/2026/x');
    expect(pagePath(PAGES, '01900000-0000-7000-8000-000000000057', { _slug: 'x', year: '2026' })).toBe('/posts/2026/x');
  });

  it('変数の値がないか、ページの宣言がなければ undefined で、コレクションがなければ例外であること', () => {
    expect(pagePath(PAGES, 'post', { _slug: 'x', kind: 'note' })).toBeUndefined();
    expect(pagePath(PAGES, 'post', { _slug: '', kind: 'note', year: 2026 })).toBeUndefined();
    expect(pagePath(PAGES, 'tag', { _slug: 'x' })).toBeUndefined();
    expect(() => pagePath(PAGES, 'none', { _slug: 'x' })).toThrow();
  });

  it('公開中のパスは選んだ宣言の public の条件にすべて合うときだけであること', () => {
    const now = new Date('2026-06-01T00:00:00Z');
    expect(publicRecordPathOf(PAGES, 'post', { _slug: 'x', kind: 'essay', listed: true }, now)).toBe('/essays/x');
    expect(publicRecordPathOf(PAGES, 'post', { _slug: 'x', kind: 'essay', listed: false }, now)).toBeUndefined();
    expect(publicRecordPathOf(PAGES, 'post', { _slug: 'x', year: 2026, release_at: null }, now)).toBe('/posts/2026/x');
    expect(publicRecordPathOf(PAGES, 'post', { _slug: 'x', year: 2026, release_at: '2026-05-31T23:59:59Z' }, now)).toBe('/posts/2026/x');
    expect(publicRecordPathOf(PAGES, 'post', { _slug: 'x', year: 2026, release_at: '2026-06-01T00:00:01Z' }, now)).toBeUndefined();
    expect(publicRecordPathOf(PAGES, 'post', { _slug: 'x', year: 2026, release_at: 'someday' }, now)).toBeUndefined();
    expect(publicRecordPathOf(PAGES, 'post', { _slug: 'x', year: 2026, kind: 'draft' }, now)).toBeUndefined();
    expect(publicRecordPathOf(PAGES, 'post', { _slug: 'x', kind: 'note' }, now)).toBeUndefined();
  });
});
