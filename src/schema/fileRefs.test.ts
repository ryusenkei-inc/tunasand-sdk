import { describe, expect, it } from 'vitest';
import type { Collection } from './collection.ts';
import { FILES_COLLECTION } from './filesCollection.ts';
import { deliveredFileIds, mapFileRefs } from './fileRefs.ts';

const PAGE: Collection = { id: '01900000-0000-7000-8000-000000000058', slug: 'page', label: 'ページ', fields: [{ key: 'title', label: '題', type: 'text' }, { key: 'image', label: '画像', type: 'file', audience: 'public' }] };
const VALUES = { image: { id: 'f1' } };

describe('deliveredFileIds', () => {
  it('配信するコレクションの、配信する項目の参照だけ', () => {
    expect(deliveredFileIds(PAGE, { ...VALUES, title: { id: 'f2' }, unknown: { id: 'f3' } })).toEqual(['f1']);
  });

  it.each([
    ['非公開', { ...PAGE, private: true }],
    ['時系列', { ...PAGE, kind: 'timeseries' }],
    ['集計', { ...PAGE, kind: 'aggregate' }],
    ['組み込みの files', { ...FILES_COLLECTION, fields: PAGE.fields }],
  ] as [string, Collection][])('%sのコレクションは、項目の提供の範囲によらず空', (_, collection) => {
    expect(deliveredFileIds(collection, VALUES)).toEqual([]);
  });
});

describe('mapFileRefs', () => {
  it('参照に添えた値を渡し、定義にない key はそのまま残す', () => {
    expect(mapFileRefs(PAGE, { image: { id: 'f1', alt: '代' }, unknown: { id: 'f2' } }, (ref) => ({ id: ref.id, alt: ref.alt }))).toEqual({ image: { id: 'f1', alt: '代' }, unknown: { id: 'f2' } });
  });
});
