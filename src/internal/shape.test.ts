import { describe, expect, it } from 'vitest';
import { type Shape, shapedOf, shapeOf } from './shape.ts';

const Item: Shape<{ id: string; at: string }> = shapeOf('Item', { type: 'object', properties: { id: { type: 'string' }, at: { type: 'string', format: 'date-time' } }, required: ['id', 'at'], additionalProperties: false }, () => []);
const Tree: Shape<unknown> = shapeOf('Tree', { type: 'object', properties: { item: { $ref: '#/components/schemas/Item' }, children: { type: 'array', items: { $ref: '#/components/schemas/Tree' } } }, required: ['item', 'children'] }, () => [Item, Tree]);
const Page = shapeOf(null, { type: 'object', properties: { data: { type: 'array', items: { $ref: '#/components/schemas/Item' } } }, required: ['data'] }, () => [Item]);

describe('文書の形の検査', () => {
  it('参照する部品の形と、循環の参照をたどって検査すること', () => {
    const leaf = { item: { id: 'a', at: 't' }, children: [] };
    expect(Tree.is({ item: { id: 'r', at: 't' }, children: [leaf] })).toBe(true);
    expect(Tree.is({ item: { id: 'r', at: 't' }, children: [{ item: { id: 1, at: 't' }, children: [] }] })).toBe(false);
  });

  it('名前のない応答の形は、参照する部品の形で検査すること', () => {
    expect(Page.is({ data: [{ id: 'a', at: 't' }] })).toBe(true);
    expect(Page.is({ data: [{ id: 'a' }] })).toBe(false);
  });

  it('format は注記として扱い、検査しないこと', () => {
    expect(Item.is({ id: 'a', at: 'not a date' })).toBe(true);
  });

  it('shapedOf は形に合う値を返し、合わなければ error の例外にすること', () => {
    const value: { id: string; at: string } = shapedOf(Item, { id: 'a', at: 't' }, () => new Error('unexpected'));
    expect(value).toEqual({ id: 'a', at: 't' });
    expect(() => shapedOf(Item, { id: 'a' }, () => new Error('unexpected'))).toThrow('unexpected');
    expect(() => shapedOf((v: unknown): v is string => typeof v === 'string', 1, () => new Error('not_text'))).toThrow('not_text');
  });
});
