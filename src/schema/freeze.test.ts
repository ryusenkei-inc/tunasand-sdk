import { describe, expect, it } from 'vitest';
import type { Collection } from './collection.ts';
import { freezeProblems } from './freeze.ts';

const BASE: Collection = { id: '01900000-0000-7000-8000-000000000090', slug: 'doc', label: '書類', fields: [{ key: 'title', label: '件名', type: 'text' }] };
const status = (after_freeze?: 'mutable') => ({ key: 'state', label: '状態', type: 'select', ...(after_freeze && { after_freeze }), options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], transitions: [{ from: ['a'], to: 'b', after_freeze: true }] }) as const;

describe('凍結の宣言の検査', () => {
  it('能力は公開の管理のない一覧のコレクションだけが持ち、after_freeze は能力のあるコレクションの最上位の項目だけ', () => {
    expect(freezeProblems({ ...BASE, freeze: { retention_years: 7 }, fields: [...BASE.fields, status('mutable')] })).toEqual([]);
    expect(freezeProblems({ ...BASE, freeze: { retention_years: 7 }, publication: true })).toHaveLength(1);
    expect(freezeProblems({ ...BASE, fields: [{ key: 'memo', label: 'メモ', type: 'text', after_freeze: 'mutable' }] })).toHaveLength(1);
    expect(freezeProblems({ ...BASE, freeze: { retention_years: 7 }, fields: [{ key: 'o', label: 'O', type: 'object', fields: [{ key: 'x', label: 'X', type: 'text', after_freeze: 'locked' }] }] })).toHaveLength(1);
  });

  it('遷移の after_freeze は、凍結の後の書き込みが mutable の項目だけ', () => {
    expect(freezeProblems({ ...BASE, freeze: { retention_years: 7 }, fields: [status()] })).toHaveLength(1);
  });
});
