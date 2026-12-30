import { describe, expect, expectTypeOf, it } from 'vitest';
import type { DeliveredFile } from '../schema/index.ts';
import type { FieldPath, Selected } from './fields.ts';
import { listParams, type ListQuery } from './query.ts';
import type { RecordRef } from './values.ts';

const WRITER = {
  id: '01900000-0000-7000-8000-000000000005',
  slug: 'writer',
  label: '書き手',
  fields: [
    { key: 'name', label: '名前', type: 'text' },
    { key: 'photo', label: '写真', type: 'file' },
  ],
} as const;
const POST = {
  id: '01900000-0000-7000-8000-000000000057',
  slug: 'post',
  label: '投稿',
  fields: [
    { key: 'title', label: '題', type: 'text' },
    { key: 'score', label: '点', type: 'number' },
    { key: 'writers', label: '書き手', type: 'reference', to: '01900000-0000-7000-8000-000000000005', multiple: true },
    { key: 'editor', label: '編集', type: 'reference', to: '01900000-0000-7000-8000-000000000005' },
    { key: 'memo', label: 'メモ', type: 'text', audience: 'none' },
  ],
} as const;
const MODEL = { collections: [POST, WRITER] } as const;

describe('fields', () => {
  it('listParams: fields をコンマ区切りに', () => {
    const fields = ['title', 'writers.name', 'editor.*'] as const;
    const query: ListQuery<typeof POST> = { fields };
    expect(listParams(query)).toEqual({ fields: 'title,writers.name,editor.*' });
  });

  it('FieldPath: 公開の項目・参照の展開だけ', () => {
    expectTypeOf<'title' | 'writers.name' | '*' | '_created_at' | '_id'>().toMatchTypeOf<FieldPath<typeof POST>>();
    expectTypeOf<'memo'>().not.toMatchTypeOf<FieldPath<typeof POST>>();
    expectTypeOf<'_meta' | 'id'>().not.toMatchTypeOf<FieldPath<typeof POST>>();
    expectTypeOf<'title.x'>().not.toMatchTypeOf<FieldPath<typeof POST>>();
  });

  it('Selected: 選択した項目とシステムの値、参照は { _id, _slug }、展開した参照は参照先の項目', () => {
    type S = Selected<typeof POST, '_id' | 'title' | 'writers.name' | 'editor.*', typeof MODEL>;
    expectTypeOf<S['_id']>().toEqualTypeOf<string>();
    expectTypeOf<S>().not.toHaveProperty('_slug');
    expectTypeOf<S['title']>().toEqualTypeOf<string | null>();
    expectTypeOf<S['writers']>().toEqualTypeOf<readonly Readonly<{ _id: string; _slug: string } & { readonly name: string | null }>[]>();
    expectTypeOf<NonNullable<S['editor']>['photo']>().toEqualTypeOf<DeliveredFile | null>();
    expectTypeOf<S>().not.toHaveProperty('score');
    expectTypeOf<S>().not.toHaveProperty('_created_at');
    type All = Selected<typeof POST, '*'>;
    expectTypeOf<All['writers']>().toEqualTypeOf<readonly RecordRef[] | null>();
    expectTypeOf<All>().toHaveProperty('_created_at');
    expectTypeOf<All>().not.toHaveProperty('memo');
  });
});
