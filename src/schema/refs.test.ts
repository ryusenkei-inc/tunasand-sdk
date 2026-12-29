import { describe, expect, it } from 'vitest';
import type { FieldDef } from './collection.ts';
import { mapReferences, counterpartNameOf, referencedIdsOf, referenceIdsOf, referenceInputsOf, referenceLabelsOf } from './refs.ts';

describe('本文の注の出典（mapReferences・referencedIdsOf）', () => {
  const SOURCE = '01900000-0000-7000-8000-000000000006';
  const ARTICLE: FieldDef[] = [
    { key: 'body', label: '本文', type: 'rich_text', profile: { headings: [2], marks: [], components: ['cite'] } },
    { key: 'sources', label: '出典', type: 'object', multiple: true, fields: [{ key: 'source', label: '出典', type: 'reference', to: SOURCE }] },
  ];
  const cite = (id: string) => ({ component: 'cite', props: { id } });
  const body = [{ type: 'paragraph', content: ['本文', cite('s1')] }, { type: 'list', items: [{ content: [cite('s2')] }] }];

  it('出典の項目があれば、本文の注の id は出典のコレクションへの参照の値', () => {
    expect(referencedIdsOf(ARTICLE, { body, sources: [{ source: 's3' }] })).toEqual(new Map([[SOURCE, ['s1', 's2', 's3']]]));
    expect(mapReferences(ARTICLE, { body }, (_, v) => ({ _id: `u-${String(v)}`, _slug: v }))).toEqual({ body: [{ type: 'paragraph', content: ['本文', { component: 'cite', props: { id: 'u-s1', slug: 's1' } }] }, { type: 'list', items: [{ content: [{ component: 'cite', props: { id: 'u-s2', slug: 's2' } }] }] }] });
    expect(mapReferences(ARTICLE, { body }, () => undefined)).toEqual({ body });
  });

  it('出典の項目がなければ本文の注は対象外', () => {
    expect(referencedIdsOf([ARTICLE[0]!], { body })).toEqual(new Map());
  });
});

describe('参照の値の読み取り（referenceIdsOf・referenceLabelsOf・referenceInputsOf）', () => {
  const ref = (id: string, label: string) => ({ _id: id, _slug: id, _label: label });

  it('応答の値 { _id, _label } と id の文字のどちらからも参照先の id を読むこと', () => {
    expect(referenceIdsOf([ref('t1', '入門'), 't2', '', null])).toEqual(['t1', 't2']);
    expect(referenceIdsOf(ref('t1', '入門'))).toEqual(['t1']);
    expect(referenceIdsOf(null)).toEqual([]);
  });

  it('表示名は応答の値の _label だけから読むこと', () => {
    expect(referenceLabelsOf([ref('t1', '入門'), 't2'])).toEqual(new Map([['t1', '入門']]));
  });

  it('入力の値はまとまりの中の参照も id にすること', () => {
    const fields: FieldDef[] = [
      { key: 'topic', label: '話題', type: 'reference', to: 't' },
      { key: 'rows', label: '行', type: 'object', multiple: true, fields: [{ key: 'item', label: '項目', type: 'reference', to: 't' }] },
    ];
    expect(referenceInputsOf(fields, { topic: ref('t1', '入門'), rows: [{ item: ref('t2', '応用') }], note: 'x' })).toEqual({ topic: 't1', rows: [{ item: 't2' }], note: 'x' });
  });
});

describe('人を指せるレコードの相手の名前（counterpartNameOf）', () => {
  it('人に結び付いていれば人の表示名だけを出し、写した名前とメールアドレスは出さないこと', () => {
    expect(counterpartNameOf('eu1', { eu1: 'たけはら' }, ['', 'example@example.com'])).toBe('たけはら');
    expect(counterpartNameOf('eu2', { eu1: 'たけはら' }, ['太郎', 'a@example.com'])).toBe('');
  });

  it('結び付いていなければ写した値の最初の空でない値で、どれもなければ空であること', () => {
    expect(counterpartNameOf(null, {}, [' 太郎 ', 'a@example.com'])).toBe('太郎');
    expect(counterpartNameOf(null, {}, ['  ', 'a@example.com'])).toBe('a@example.com');
    expect(counterpartNameOf(null, {}, ['', ''])).toBe('');
  });
});
