import { describe, expect, it } from 'vitest';
import { pendingIds, pendingValue } from './pending.ts';

describe('pendingIds', () => {
  it('記事の値から、承認待ちの依頼の ID だけを取り出す', () => {
    expect(pendingIds(['web', pendingValue('r1'), 'ai', pendingValue('r2')])).toEqual(['r1', 'r2']);
    expect(pendingIds(['web'])).toEqual([]);
  });
});
