import richTextSchema from '@tunasand/spec/schemas/rich-text.schema.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { BODY_SCHEMAS, isBody } from './bodyShape.ts';

describe('本文の値の検査', () => {
  it('段落と宣言した部品のブロックの並びを本文とみなすこと', () => {
    expect(isBody([])).toBe(true);
    expect(isBody([{ type: 'paragraph', content: ['本文', { text: '強調', marks: ['strong'] }] }, { type: 'component', name: 'price-table', props: { plan: 'basic' } }])).toBe(true);
  });

  it('並びでない値と、形の違うブロックを本文とみなさないこと', () => {
    expect(isBody(null)).toBe(false);
    expect(isBody({ type: 'paragraph', content: [] })).toBe(false);
    expect(isBody([{ type: 'paragraph', content: [1] }])).toBe(false);
    expect(isBody([{ type: 'unknown' }])).toBe(false);
  });

  it('本文の検査の部品が本文の文書の部品と同じ数で、参照がその中で閉じること', () => {
    const refs = [...JSON.stringify(BODY_SCHEMAS).matchAll(/"#\/components\/schemas\/([^"]+)"/g)].map(([, name]) => name!);
    expect(Object.keys(BODY_SCHEMAS)).toHaveLength(Object.keys(richTextSchema.$defs).length + 1);
    expect(refs.filter((name) => !Object.hasOwn(BODY_SCHEMAS, name))).toEqual([]);
  });
});
