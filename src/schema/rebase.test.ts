import { describe, expect, it } from 'vitest';
import type { CollectionSchema } from './collection.ts';
import { rebasedSchema } from './rebase.ts';

const c = (id: string, label = id, more: Record<string, unknown> = {}) => ({ id, slug: id, label, fields: [], ...more });
const schema = (...collections: ReturnType<typeof c>[]) => ({ collections }) as unknown as CollectionSchema;

describe('rebasedSchema', () => {
  it('申請が変えたコレクションだけを当て、申請の後のほかのコレクションの変更を残す', () => {
    const base = schema(c('a'), c('b'));
    const proposed = schema(c('a', 'A2'), c('b'));
    const current = schema(c('a'), c('b', 'B3'), c('n'));
    expect(rebasedSchema(base, proposed, current)).toEqual({ ok: true, schema: { collections: [c('a', 'A2'), c('b', 'B3'), c('n')] } });
  });

  it('申請が変えたコレクションが申請の後に変わっていれば、当てずに conflict とそのコレクション', () => {
    expect(rebasedSchema(schema(c('a')), schema(c('a', 'A2')), schema(c('a', 'A3')))).toEqual({ ok: false, target: 'a' });
    expect(rebasedSchema(schema(c('a'), c('b')), schema(c('b')), schema(c('a', 'A3'), c('b')))).toEqual({ ok: false, target: 'a' });
  });

  it('申請の追加と削除を当て、key の順の違いは変更とみなさない', () => {
    const base = schema(c('a'), c('b'));
    const proposed = { collections: [{ label: 'a', fields: [], slug: 'a', id: 'a' }, c('x')] };
    expect(rebasedSchema(base, proposed, schema(c('a'), c('b'), c('n')))).toEqual({ ok: true, schema: { collections: [c('a'), c('n'), c('x')] } });
  });

  it('並びの変更は、申請の後に並びが変わっていなければ当て、変わっていれば conflict の order', () => {
    const base = schema(c('a'), c('b'));
    expect(rebasedSchema(base, schema(c('b'), c('a')), schema(c('a'), c('b'), c('n')))).toEqual({ ok: true, schema: { collections: [c('b'), c('a'), c('n')] } });
    expect(rebasedSchema(base, schema(c('b'), c('a')), schema(c('b'), c('n'), c('a')))).toEqual({ ok: true, schema: { collections: [c('b'), c('a'), c('n')] } });
    expect(rebasedSchema(schema(c('a'), c('b'), c('c')), schema(c('c'), c('a'), c('b')), schema(c('b'), c('a'), c('c')))).toEqual({ ok: false, target: 'order' });
  });

  it('コレクションのほかの最上位の値は key ごとに当て、申請の後に変わっていれば conflict', () => {
    const base = { ...schema(c('a')), components: [] } as CollectionSchema;
    expect(rebasedSchema(base, { ...base, components: [{ id: 'x' }] }, base)).toMatchObject({ ok: true, schema: { components: [{ id: 'x' }] } });
    expect(rebasedSchema(base, { ...base, components: [{ id: 'x' }] }, { ...base, components: [{ id: 'y' }] } as unknown as CollectionSchema)).toEqual({ ok: false, target: 'components' });
  });

  it('今の版で適用する（proposed）は、申請の後に変わった単位も申請の値で置き換え、ほかの後の変更は残す', () => {
    const base = schema(c('a'), c('b'));
    expect(rebasedSchema(base, schema(c('a', 'A2'), c('b')), schema(c('a', 'A3'), c('b', 'B3')), 'proposed')).toEqual({ ok: true, schema: { collections: [c('a', 'A2'), c('b', 'B3')] } });
    // 申請が変えた後に消されたコレクションは申請の値で戻す
    expect(rebasedSchema(base, schema(c('a', 'A2'), c('b')), schema(c('b')), 'proposed')).toEqual({ ok: true, schema: { collections: [c('b'), c('a', 'A2')] } });
    const top = { ...schema(c('a')), components: [] } as CollectionSchema;
    expect(rebasedSchema(top, { ...top, components: [{ id: 'x' }] }, { ...top, components: [{ id: 'y' }] } as unknown as CollectionSchema, 'proposed')).toMatchObject({ ok: true, schema: { components: [{ id: 'x' }] } });
    expect(rebasedSchema(schema(c('a'), c('b'), c('c')), schema(c('c'), c('a'), c('b')), schema(c('b'), c('a'), c('c')), 'proposed')).toEqual({ ok: true, schema: { collections: [c('c'), c('a'), c('b')] } });
  });
});
