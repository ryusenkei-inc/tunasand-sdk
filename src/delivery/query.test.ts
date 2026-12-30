import { describe, expect, expectTypeOf, it } from 'vitest';
import { createDeliveryClient, subPath, type Delivery } from './client.ts';
import { listParams, type ListQuery, searchParamsOf } from './query.ts';

const POST = {
  id: '01900000-0000-7000-8000-000000000057',
  slug: 'post',
  label: '投稿',
  fields: [
    { key: 'title', label: '題', type: 'text' },
    { key: 'kind', label: '種類', type: 'select', options: [{ value: 'news', label: 'ニュース' }, { value: 'essay', label: '随筆' }] },
    { key: 'tags', label: 'タグ', type: 'reference', to: 'tag', multiple: true },
    { key: 'score', label: '点', type: 'number' },
    { key: 'at', label: '日時', type: 'datetime' },
    { key: 'memo', label: 'メモ', type: 'text', audience: 'none' },
  ],
} as const;

describe('listParams', () => {
  it('絞り込み・並べ替え・ページ送りをクエリの組に', () => {
    const query: ListQuery<typeof POST> = { filter: { kind: 'news', tags: { in: ['t1', 't2'] }, score: { gte: 1, lte: 5 }, at: { gte: '2026-01-01' } }, order: ['-score', 'title'], limit: 20, cursor: 'abc' };
    expect(listParams(query)).toEqual({ 'filter[kind]': 'news', 'filter[tags][in]': ['t1', 't2'], 'filter[score][gte]': '1', 'filter[score][lte]': '5', 'filter[at][gte]': '2026-01-01', order: '-score,title', limit: '20', cursor: 'abc' });
    expect(listParams({})).toEqual({});
    expect(searchParamsOf(listParams({ filter: { kind: { in: ['a,b', 'c'] } } })).getAll('filter[kind][in]')).toEqual(['a,b', 'c']);
  });

  it('文字の一致・前方一致、不一致・値あり・なし、ids', () => {
    const query: ListQuery<typeof POST> = { filter: { title: { begins: 'GPU' }, kind: { ne: 'news' }, score: { exists: false }, at: { exists: true } }, ids: ['p1', 'p2'] };
    expect(listParams(query)).toEqual({ 'filter[title][begins]': 'GPU', 'filter[kind][ne]': 'news', 'filter[score][exists]': 'false', 'filter[at][exists]': 'true', ids: ['p1', 'p2'] });
    expect(listParams({ filter: { title: 'A' } })).toEqual({ 'filter[title]': 'A' });
    expect(subPath('/post', listParams({ ids: ['p1', 'p2'] }))).toBe('/post?ids=p1&ids=p2');
    expect(() => listParams({ fields: ['a,b'] })).toThrow();
  });

  it('コレクションの宣言から key と値を絞り込み', () => {
    expectTypeOf<{ kind: 'other' }>().not.toMatchTypeOf<NonNullable<ListQuery<typeof POST>['filter']>>();
    expectTypeOf<{ memo: 'x' }>().not.toMatchTypeOf<NonNullable<ListQuery<typeof POST>['filter']>>();
    expectTypeOf<{ tags: { ne: 't1' } }>().not.toMatchTypeOf<NonNullable<ListQuery<typeof POST>['filter']>>();
    expectTypeOf<{ title: { gte: 'a' } }>().not.toMatchTypeOf<NonNullable<ListQuery<typeof POST>['filter']>>();
    expectTypeOf<{ kind: { in: ['news'] }; title: { eq: 'A' } }>().toMatchTypeOf<NonNullable<ListQuery<typeof POST>['filter']>>();
    expectTypeOf<['-tags']>().not.toMatchTypeOf<NonNullable<ListQuery<typeof POST>['order']>>();
    expectTypeOf<['-_published_at', 'kind']>().toMatchTypeOf<NonNullable<ListQuery<typeof POST>['order']>>();
  });

  it('page: クエリつきで取得し、一式の結果を同じパスとクエリで使用', async () => {
    const calls: string[] = [];
    const body = { data: [{ id: 'p1' }], next_cursor: 'n1' };
    const key = subPath('/post', listParams({ limit: 1, order: ['title'] }));
    const delivery: Delivery = async (path) => {
      calls.push(path);
      return path.startsWith('/bundle') ? Response.json({ results: { [key]: { status: 200, body } } }) : Response.json({ data: [], next_cursor: null });
    };
    const client = createDeliveryClient(delivery);
    expect(await client.page('/post', { limit: 2, filter: { kind: 'news' } })).toEqual({ data: [], next_cursor: null });
    expect(calls[0]).toBe('/post?filter%5Bkind%5D=news&limit=2');
    await client.prefetch([key]);
    expect(await client.page('/post', { limit: 1, order: ['title'] })).toEqual(body);
    expect(calls).toHaveLength(2);
  });
});
