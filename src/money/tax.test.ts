import { describe, expect, it } from 'vitest';
import { bundledTaxRates, consumerPriceOf, countryName, documentTax, formatMoney, purchaseDeductionPct, taxCategoryName, taxInside, taxOn, taxRateText, withholdingTax } from './index.ts';

const jpy = (amount: number) => ({ amount, currency: 'jpy' }) as const;

describe('率の表', () => {
  it('日本の率は取引の日で引き、過去の率と軽減の始まりを返すこと', () => {
    expect(bundledTaxRates('JP', '2026-12-23')).toEqual({ standard: '10', reduced: '8', zero_rated: '0' });
    expect(bundledTaxRates('JP', '2019-09-30')).toEqual({ standard: '8', zero_rated: '0' });
    expect(bundledTaxRates('JP', '2000-01-01')).toEqual({ standard: '5', zero_rated: '0' });
    expect(bundledTaxRates('JP', '2019-10-01')?.standard).toBe('10');
  });

  it('規則の行のない国は null であること', () => {
    expect(bundledTaxRates('US', '2026-12-23')).toBeNull();
  });
});

describe('税額', () => {
  it('税込の額のうちの税額と税抜の額に掛かる税額を方式で丸めること', () => {
    expect(taxInside(jpy(3300), '10', 'down')).toEqual(jpy(300));
    expect(taxInside(jpy(1000), '10', 'down')).toEqual(jpy(90));
    expect(taxInside(jpy(1000), '10', 'half_up')).toEqual(jpy(91));
    expect(taxOn(jpy(1005), '10', 'down')).toEqual(jpy(100));
    expect(taxOn(jpy(1005), '10', 'half_up')).toEqual(jpy(101));
    expect(taxOn(jpy(-1005), '10', 'half_up')).toEqual(jpy(-101));
  });

  it('安全な整数の上限に近い額でも誤差なく計算すること', () => {
    expect(taxOn(jpy(Number.MAX_SAFE_INTEGER - 1), '10', 'down')).toEqual(jpy(900719925474099));
  });
});

describe('書類の税', () => {
  const rates = { standard: '10', reduced: '8' };

  it('税込の書類は税率ごとに1回だけ端数処理し、非課税は率なしの行になること', () => {
    const lines = [{ amount: jpy(1100), category: 'standard' }, { amount: jpy(1100), category: 'standard' }, { amount: jpy(540), category: 'reduced' }, { amount: jpy(500), category: 'exempt' }] as const;
    expect(documentTax(lines, { currency: 'jpy', behavior: 'inclusive', rates, rounding: 'down' })).toEqual({
      buckets: [
        { category: 'standard', rate: '10', net: jpy(2000), tax: jpy(200), gross: jpy(2200) },
        { category: 'reduced', rate: '8', net: jpy(500), tax: jpy(40), gross: jpy(540) },
        { category: 'exempt', rate: null, net: jpy(500), tax: jpy(0), gross: jpy(500) },
      ],
      net: jpy(3000),
      tax: jpy(240),
      gross: jpy(3240),
    });
  });

  it('税抜の書類は税率ごとの合計に税額を足し、行ごとに丸めた和と違ってよいこと', () => {
    const lines = [{ amount: jpy(105), category: 'standard' }, { amount: jpy(105), category: 'standard' }] as const;
    const result = documentTax(lines, { currency: 'jpy', behavior: 'exclusive', rates, rounding: 'down' });
    expect(result).toMatchObject({ net: jpy(210), tax: jpy(21), gross: jpy(231) });
  });

  it('率のない課税の区分と、通貨の違う明細は計算しないこと', () => {
    expect(documentTax([{ amount: jpy(100), category: 'reduced' }], { currency: 'jpy', behavior: 'inclusive', rates: { standard: '10' }, rounding: 'down' })).toEqual({ problem: 'rate_missing', category: 'reduced' });
    expect(documentTax([{ amount: { amount: 100, currency: 'usd' }, category: 'standard' }], { currency: 'jpy', behavior: 'inclusive', rates, rounding: 'down' })).toEqual({ problem: 'currency_mismatch' });
  });
});

describe('源泉徴収と経過措置', () => {
  it('100万円までは10.21%、超える部分は20.42%で、端数は切り捨てること', () => {
    expect(withholdingTax('JP', jpy(100_000), '2026-12-23')).toEqual(jpy(10_210));
    expect(withholdingTax('JP', jpy(1_500_000), '2026-12-23')).toEqual(jpy(204_200));
    expect(withholdingTax('JP', jpy(99), '2026-12-23')).toEqual(jpy(10));
    expect(withholdingTax('JP', jpy(0), '2026-12-23')).toEqual(jpy(0));
  });

  it('規則のない国と通貨は null であること', () => {
    expect(withholdingTax('US', jpy(100_000), '2026-12-23')).toBeNull();
    expect(withholdingTax('JP', { amount: 100, currency: 'usd' }, '2026-12-23')).toBeNull();
  });

  it('登録番号のない仕入れの控除の割合は取引の日の行であること', () => {
    expect(['2023-09-30', '2023-10-01', '2026-10-01', '2028-10-01', '2030-10-01', '2031-10-01'].map((d) => purchaseDeductionPct('JP', d))).toEqual([100, 80, 70, 50, 30, 0]);
    expect(purchaseDeductionPct('US', '2026-12-23')).toBeNull();
  });
});

describe('消費者に見せる価格', () => {
  it('日本は税抜の価格も税込の額にして「税込」を付けること', () => {
    expect(consumerPriceOf({ amount: jpy(3300), behavior: 'inclusive', category: 'standard' }, 'JP', '2026-12-23')).toEqual({ amount: jpy(3300), note: 'included' });
    expect(consumerPriceOf({ amount: jpy(3000), behavior: 'exclusive', category: 'standard' }, 'JP', '2026-12-23')).toEqual({ amount: jpy(3300), note: 'included' });
    expect(consumerPriceOf({ amount: jpy(3000), behavior: 'exclusive', category: 'reduced' }, 'JP', '2026-12-23')).toEqual({ amount: jpy(3240), note: 'included' });
  });

  it('非課税と不課税と免税はその表記で、規則のない国は価格の税の扱いの表記であること', () => {
    expect(consumerPriceOf({ amount: jpy(3000), behavior: 'exclusive', category: 'exempt' }, 'JP', '2026-12-23').note).toBe('exempt');
    expect(consumerPriceOf({ amount: jpy(3000), behavior: 'exclusive', category: 'zero_rated' }, 'JP', '2026-12-23')).toEqual({ amount: jpy(3000), note: 'zero_rated' });
    expect(consumerPriceOf({ amount: { amount: 9850, currency: 'usd' }, behavior: 'exclusive', category: 'standard' }, 'US', '2026-12-23')).toEqual({ amount: { amount: 9850, currency: 'usd' }, note: 'excluded' });
  });

  it('書式は記号の額に税の表記を添えること', () => {
    expect(formatMoney(jpy(3300), { tax: 'included' })).toBe('¥3,300（税込）');
    expect(formatMoney({ amount: 9850, currency: 'usd' }, { locale: 'en', tax: 'excluded' })).toBe('$98.50 (excl. tax)');
    expect(formatMoney(jpy(3300), { tax: null })).toBe('¥3,300');
  });

  it('区分の名前と率の表示と国の名前を言語ごとに返すこと', () => {
    expect([taxCategoryName('reduced'), taxCategoryName('exempt', 'en')]).toEqual(['軽減税率', 'Exempt']);
    expect([taxRateText('10'), taxRateText('10.00'), taxRateText('10.50'), taxRateText('8')]).toEqual(['10%', '10%', '10.5%', '8%']);
    expect([countryName('JP'), countryName('US', 'en')]).toEqual(['日本', 'United States']);
  });
});
