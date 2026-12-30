import { describe, expect, it } from 'vitest';
import { numberOf, textOf, textsOf, timeOf } from './values.ts';

describe('レコードの値の読み取り', () => {
  it('文字は空と文字でない値を null にし、複数は空と文字でない要素を除くこと', () => {
    expect([textOf('a'), textOf(''), textOf(1), textOf(null), textOf(undefined)]).toEqual(['a', null, null, null, null]);
    expect(textsOf(['a', '', 1, null, 'b'])).toEqual(['a', 'b']);
    expect(textsOf('a')).toEqual([]);
  });

  it('数は有限の数だけを読み、数の文字と NaN を null にすること', () => {
    expect([numberOf(0), numberOf(1.5), numberOf('1'), numberOf(Number.NaN), numberOf(Number.POSITIVE_INFINITY)]).toEqual([0, 1.5, null, null, null]);
  });

  it('日時はエポックからのミリ秒にし、読めない値を null にすること', () => {
    expect([timeOf('2026-12-15T00:00:00.000Z'), timeOf('x'), timeOf(0)]).toEqual([Date.parse('2026-12-15T00:00:00.000Z'), null, null]);
  });
});
