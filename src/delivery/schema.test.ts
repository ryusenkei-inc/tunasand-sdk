import type { CollectionSchema, DeliveredFile } from '../schema/index.ts';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { createDeliveryClock, fieldOf, limitOf, optionLabels, pagePath } from './schema.ts';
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

  it('ページのパス（ページのないコレクションは例外）', () => {
    expect(pagePath(SCHEMA, 'post', { _id: 'a', _slug: 'a', kind: 'essay' })).toBe('/essays/a');
    expect(pagePath(SCHEMA, 'post', { _id: 'b', _slug: 'b', kind: 'note' })).toBe('/posts/b');
    expect(() => pagePath(SCHEMA, 'tag', { _id: 'c' })).toThrow();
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
