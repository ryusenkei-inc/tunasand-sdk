import { describe, expect, it } from 'vitest';
import { formatMoney, formatUnitPrice, parseMoneyText } from './index.ts';

/* 日本語の扱い（金額の部品の置き換えの前後で変えない振る舞い） */

describe('日本語の扱い', () => {
  it('円は小数を出さず、3桁ごとに桁を区切ること', () => {
    expect(formatMoney({ amount: 1000, currency: 'jpy' })).toBe('¥1,000');
    expect(formatMoney({ amount: 1_234_567, currency: 'jpy' })).toBe('¥1,234,567');
    expect(formatMoney({ amount: 999, currency: 'jpy' })).toBe('¥999');
  });

  it('記号の形は半角の「¥」を前に、名前の形は「円」を後に付けること', () => {
    expect(formatMoney({ amount: 1000, currency: 'jpy' })).toBe('¥1,000');
    expect(formatMoney({ amount: 1000, currency: 'jpy' }, { style: 'name' })).toBe('1,000円');
    expect(formatMoney({ amount: 1000, currency: 'jpy' }, { tax: 'included' })).toBe('¥1,000（税込）');
  });

  it('全角の「￥」と「円」の表示は同じ額に読み戻せること', () => {
    expect(['￥1,000', '¥1,000', '1,000円'].map((t) => parseMoneyText(t, 'usd'))).toEqual(Array(3).fill({ amount: 1000, currency: 'jpy' }));
  });

  it('単価は円の最小の単位より細かい桁を出し、桁を区切ること', () => {
    expect(formatUnitPrice(0.15, 'jpy')).toBe('¥0.15');
    expect(formatUnitPrice(0.15, 'jpy', { style: 'name' })).toBe('0.15円');
    expect(formatUnitPrice(1234.5, 'jpy', { style: 'name' })).toBe('1,234.5円');
  });
});
