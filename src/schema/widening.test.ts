import { describe, expect, it } from 'vitest';
import { diffSchema } from './changes.ts';
import type { Collection, CollectionSchema, FieldDef } from './collection.ts';
import { isWidening } from './widening.ts';

const field = (extra: object = {}): FieldDef => ({ id: 'f1', key: 'title', label: '題', type: 'text', audience: 'none', ...extra }) as FieldDef;
const collection = (extra: Partial<Collection> = {}): Collection => ({ id: 'c1', slug: 'a', label: 'A', fields: [field()], ...extra }) as Collection;
const of = (...collections: Collection[]): CollectionSchema => ({ collections }) as CollectionSchema;
const widens = (prev: CollectionSchema, next: CollectionSchema, history: CollectionSchema[] = []) => diffSchema(prev, next, { history }).some(isWidening);
const change = (prev: Partial<Collection>, next: Partial<Collection>) => widens(of(collection(prev)), of(collection(next)));

describe('スキーマの範囲を広げる変更', () => {
  it.each<readonly [string, Partial<Collection>, Partial<Collection>]>([
    ['機密の印を外す', { private: true }, {}],
    ['提供の範囲を広げる', {}, { fields: [field({ audience: 'public' })] }],
    ['まとまりの中の提供の範囲を広げる', { fields: [field({ type: 'object', audience: 'public', fields: [field({ id: 'f2', key: 'in', audience: 'none' })] })] }, { fields: [field({ type: 'object', audience: 'public', fields: [field({ id: 'f2', key: 'in', audience: 'public' })] })] }],
    ['公開の能力を加える', {}, { publication: true }],
    ['分類を弱める', { fields: [field({ pii: 'identifier' })] }, { fields: [field({ pii: 'none' })] }],
    ['権利の印を変える', { entitlement: 'plan' } as never, {}],
    ['集計の元を変える', { kind: 'aggregate', source: 'x' } as never, { kind: 'aggregate', source: 'y' } as never],
    ['集計の軸を変える', { kind: 'aggregate', dimensions: ['a'] } as never, { kind: 'aggregate', dimensions: ['a', 'b'] } as never],
    ['集計の値を変える', { kind: 'aggregate', measures: [] } as never, { kind: 'aggregate', measures: [{ key: 'n' }] } as never],
  ])('%s', (_, prev, next) => {
    expect(change(prev, next)).toBe(true);
  });

  it.each<readonly [string, Partial<Collection>, Partial<Collection>]>([
    ['機密の印を付ける', {}, { private: true }],
    ['提供の範囲を狭める', { fields: [field({ audience: 'public' })] }, {}],
    ['公開の能力を除く', { publication: true }, {}],
    ['項目を追加する', {}, { fields: [field(), field({ id: 'f2', key: 'body' })] }],
    ['項目を削除する', { fields: [field(), field({ id: 'f2', key: 'body' })] }, {}],
    ['表示名を変える', {}, { label: 'B' }],
    ['分類を強める', { fields: [field({ pii: 'none' })] }, { fields: [field({ pii: 'identifier' })] }],
  ])('%sのは、広げる変更でない', (_, prev, next) => {
    expect(change(prev, next)).toBe(false);
  });

  it('機密のフラグを外す変更は、提供の範囲の変更がなくても広げる', () => {
    const [off] = diffSchema(of(collection({ private: true })), of(collection())).filter((ch) => ch.path === 'private' && ch.kind === 'collection-changed');
    expect([off && isWidening(off)]).toEqual([true]);
  });

  it('過去の版にある id のコレクションを足し直すのは広げる変更で、新しいコレクションは広げない', () => {
    expect(widens(of(), of(collection()), [of(collection({ private: true }))])).toBe(true);
    expect(widens(of(), of(collection()), [of(collection({ id: 'c2' }))])).toBe(false);
  });
});
