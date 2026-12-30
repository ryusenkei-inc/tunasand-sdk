import { describe, expect, it } from 'vitest';
import { decimalOf, isDecimalText, scaledOf } from './decimal.ts';

describe('十進数の値', () => {
  it('10進の文字列を、10の scale 乗を掛けた整数にする', () => {
    expect(scaledOf('1234.5', 2)).toBe(123450);
    expect(scaledOf('-0.01', 2)).toBe(-1);
    expect(scaledOf('7', 0)).toBe(7);
    expect(scaledOf('-0', 2)).toBe(0);
  });

  it('scale を超える桁、指数の表記、先頭の +、空を拒否する（丸めない）', () => {
    for (const text of ['1.234', '1e3', '+1', '', '.5', '1.', ' 1', '1,000']) expect(scaledOf(text, 2)).toBeNull();
  });

  it('保存の整数の絶対値が2の53乗以上になる値を拒否する', () => {
    expect(scaledOf('90071992547409.91', 2)).toBe(Number.MAX_SAFE_INTEGER);
    expect(scaledOf('90071992547409.92', 2)).toBeNull();
    expect(scaledOf('-90071992547409.92', 2)).toBeNull();
  });

  it('保存の整数を、scale の桁まで0で埋めた文字列にする', () => {
    expect(decimalOf(123450, 2)).toBe('1234.50');
    expect(decimalOf(-1, 2)).toBe('-0.01');
    expect(decimalOf(5, 0)).toBe('5');
    expect(decimalOf(0, 3)).toBe('0.000');
  });

  it('文字列と整数を往復しても値が変わらない', () => {
    for (const text of ['0.10', '-12.34', '999999.99']) expect(decimalOf(scaledOf(text, 2)!, 2)).toBe(text);
    expect(isDecimalText('0.1', 1)).toBe(true);
  });
});
