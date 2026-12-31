import richTextSchema from '@tunasand/spec/schemas/rich-text.schema.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { DeclaredComponentBlock, DeclaredPropValue } from '../gen/rich-text.ts';
import type { Body } from './richTextHtml.ts';

const validate = new Ajv2020({ strict: false, allErrors: true }).compile(richTextSchema);

describe('本文のスキーマ', () => {
  it('導入先が宣言した部品のブロックを受けること', () => {
    const block: DeclaredComponentBlock = { type: 'component', name: 'price-table', props: { plan: 'basic', count: 3, tax: true, tiers: [1, 2], rows: { head: ['a'], note: 'b' } } };
    expect(validate([{ type: 'paragraph', content: ['本文'] }, block])).toBe(true);
  });

  it('核のコンポーネントの名前は宣言した部品として受けず、props の値は JSON の値だけであること', () => {
    expect(validate([{ type: 'component', name: 'embed', props: { note: 'x' } }])).toBe(false);
    expect(validate([{ type: 'component', name: 'price-table', props: { plan: null } }])).toBe(false);
    expect(validate([{ type: 'component', name: 'price-table' }])).toBe(false);
  });

  it('宣言した部品のブロックを本文の型が受けること', () => {
    expectTypeOf<DeclaredComponentBlock>().toExtend<Body[number]>();
    expectTypeOf<DeclaredComponentBlock['props'][string]>().toEqualTypeOf<DeclaredPropValue>();
  });
});
