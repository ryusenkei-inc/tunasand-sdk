import { describe, expect, it } from 'vitest';
import { sameJson } from './json.ts';

/** キーを並べ替えて JSON の文字列で比べる判定（sameJson が同じ結果を返す基準） */
const canonical = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, canonical(x)])) : v;
const byString = (a: unknown, b: unknown): boolean => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

const VALUES: readonly unknown[] = [
  undefined, null, 0, -0, 1, Number.NaN, Number.POSITIVE_INFINITY, '', '0', 'a', true, false, () => 1,
  [], [undefined], [null], [() => 1], [1, 2], [2, 1],
  {}, { a: undefined }, { a: null }, { a: () => 1 }, { a: 1 }, { a: 1, b: 2 }, { b: 2, a: 1 }, { a: [1, { c: undefined }] }, { a: [1, {}] },
  new Date(0), new Map([[1, 2]]),
];

describe('sameJson', () => {
  it('どの組でも、キーを並べ替えた JSON の文字列の比較と同じ結果を返す', () => {
    const differences = VALUES.flatMap((a, i) => VALUES.flatMap((b, j) => (sameJson(a, b) === byString(a, b) ? [] : [[i, j]])));
    expect(differences).toEqual([]);
  });

  it('キーの順と undefined のキーを問わない', () => {
    expect(sameJson({ a: 1, b: { c: [1, 2], d: undefined } }, { b: { c: [1, 2] }, a: 1 })).toBe(true);
    expect(sameJson({ a: 1 }, { a: 2 })).toBe(false);
  });
});
