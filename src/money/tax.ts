import type * as Gen from '../gen/app/types.gen.ts';
import { allOf } from '../internal/allOf.ts';
import type { Immutable } from '../internal/immutable.ts';
import type { Rounding } from './arithmetic.ts';
import type { Country } from './countries.ts';
import type { Currency, Money } from './currencies.ts';

/* 税
   - 区分は商品と価格と書類の明細が持ち、率は持たない。率は国と取引の日（提供の日）で国ごとの規則の表から引く
   - 書類（成約、請求書、経費、決済の記録）は、作った時点の区分と率と税額をコピーで持ち、率の表が変わっても計算し直さない
   - 端数処理は書類ごと税率ごとに1回（消費税法施行令70条の10）。方式は呼ぶ側が渡す（既定の方式を置かない）
   - 表は同梱の国ごとの規則（最初は日本の行だけ）。海外の外部の提供者（Stripe Tax）は TaxRateSource と同じ形で後から足す */

/** 税の区分（標準、軽減、免税（輸出などの0%の課税）、非課税、不課税）。並びは書類の税率ごとの合計の順 */
export type TaxCategory = Immutable<Gen.TaxCategory>;
export const TAX_CATEGORIES = allOf<TaxCategory>()(['standard', 'reduced', 'zero_rated', 'exempt', 'out_of_scope']);

/** 率を持つ区分（非課税と不課税は税額が0で、率を持たない） */
export const TAXABLE_CATEGORIES = ['standard', 'reduced', 'zero_rated'] as const satisfies readonly TaxCategory[];
export type TaxableCategory = (typeof TAXABLE_CATEGORIES)[number];

/** 価格と書類の額が税込か税抜か（Stripe の価格の tax_behavior と同じ値） */
export type TaxBehavior = Immutable<Gen.TaxBehavior>;
export const TAX_BEHAVIORS = allOf<TaxBehavior>()(['inclusive', 'exclusive']);

/** 価格の作成の既定（税込、標準。既定として書くのはここだけ） */
export const DEFAULT_TAX_BEHAVIOR = 'inclusive' as const satisfies TaxBehavior;
export const DEFAULT_TAX_CATEGORY = 'standard' as const satisfies TaxCategory;

/** 税の端数処理の方式（書類で選べる方式） */
export const TAX_ROUNDINGS = ['down', 'up', 'half_up'] as const satisfies readonly Rounding[];
export type TaxRounding = (typeof TAX_ROUNDINGS)[number];

export const isTaxCategory = (value: unknown): value is TaxCategory => typeof value === 'string' && (TAX_CATEGORIES as readonly string[]).includes(value);
export const isTaxBehavior = (value: unknown): value is TaxBehavior => typeof value === 'string' && (TAX_BEHAVIORS as readonly string[]).includes(value);
export const isTaxRounding = (value: unknown): value is TaxRounding => typeof value === 'string' && (TAX_ROUNDINGS as readonly string[]).includes(value);
export const isTaxable = (category: TaxCategory): category is TaxableCategory => (TAXABLE_CATEGORIES as readonly string[]).includes(category);

/** 期間（from は適用の開始日、until は終わりの翌日で null は終わりなし。どちらも YYYY-MM-DD） */
type Period = Readonly<{ from: string | null; until: string | null }>;

/** 率の表の1行（rate は百分率の10進の文字で、小数の桁は2まで） */
export type TaxRateRow = Period & Readonly<{ category: TaxableCategory; rate: string }>;

/** 報酬の源泉徴収の1行（threshold は区切りの額、low と high は区切りまでとそれを超える部分の百分率） */
type WithholdingRow = Period & Readonly<{ threshold: Money; low: string; high: string }>;

/** 登録番号のない仕入れの控除の割合（経過措置）の1行（pct は百分率の整数） */
type DeductionRow = Period & Readonly<{ pct: number }>;

/** 国の税の規則（consumer は消費者に見せる価格の形: inclusive は総額表示、exclusive は税抜で示し支払いで足す） */
export type CountryTaxRules = Readonly<{
  rates: readonly TaxRateRow[];
  consumer: TaxBehavior;
  /** 税抜の価格を総額表示にするときの端数処理 */
  consumerRounding: TaxRounding;
  withholding: readonly WithholdingRow[];
  purchaseDeduction: readonly DeductionRow[];
}>;

const jpyAmount = (amount: number): Money => ({ amount, currency: 'jpy' });

/* 日本の行
   - 率: 消費税法29条（1989-04-01 3%、1997-04-01 5%、2014-04-01 8%、2019-10-01 10%）
   - 軽減税率: 平成28年改正法附則34条（2019-10-01 8%）。免税（輸出、同法7条）は0%
   - 源泉徴収: 所得税法204条1項、205条1号の100万円の区切りで10%と20%
     2013-01-01から2037-12-31は、復興特別所得税（復興財源確保法28条）の2.1%を加えた10.21%と20.42%
   - 経過措置: 平成28年改正法附則52条、53条と令和8年度税制改正
     2023-10-01から80%、2026-10-01から70%、2028-10-01から50%、2030-10-01から30%、2031-10-01から0% */
const JP: CountryTaxRules = {
  rates: [
    { category: 'standard', rate: '3', from: '1989-04-01', until: '1997-04-01' },
    { category: 'standard', rate: '5', from: '1997-04-01', until: '2014-04-01' },
    { category: 'standard', rate: '8', from: '2014-04-01', until: '2019-10-01' },
    { category: 'standard', rate: '10', from: '2019-10-01', until: null },
    { category: 'reduced', rate: '8', from: '2019-10-01', until: null },
    { category: 'zero_rated', rate: '0', from: '1989-04-01', until: null },
  ],
  consumer: 'inclusive',
  consumerRounding: 'down',
  withholding: [
    { threshold: jpyAmount(1_000_000), low: '10', high: '20', from: null, until: '2013-01-01' },
    { threshold: jpyAmount(1_000_000), low: '10.21', high: '20.42', from: '2013-01-01', until: '2038-01-01' },
    { threshold: jpyAmount(1_000_000), low: '10', high: '20', from: '2038-01-01', until: null },
  ],
  purchaseDeduction: [
    { pct: 100, from: null, until: '2023-10-01' },
    { pct: 80, from: '2023-10-01', until: '2026-10-01' },
    { pct: 70, from: '2026-10-01', until: '2028-10-01' },
    { pct: 50, from: '2028-10-01', until: '2030-10-01' },
    { pct: 30, from: '2030-10-01', until: '2031-10-01' },
    { pct: 0, from: '2031-10-01', until: null },
  ],
};

/** 国ごとの税の規則（行のない国は税の部分が未対応） */
export const TAX_RULES: Readonly<Partial<Record<Country, CountryTaxRules>>> = { JP };

/** 国の税の規則（行がなければ null。画面は税の部分を「この国は未対応」と示す） */
export const taxRulesOf = (country: Country): CountryTaxRules | null => TAX_RULES[country] ?? null;

const within = (p: Period, on: string): boolean => (p.from === null || p.from <= on) && (p.until === null || on < p.until);

/** 区分ごとの率（百分率の10進の文字。表に行のない区分は含めない） */
export type TaxRates = Readonly<Partial<Record<TaxableCategory, string>>>;

/** 率の出どころ（国と取引の日から区分ごとの率。国の規則がなければ null） */
export type TaxRateSource = (country: Country, on: string) => TaxRates | null;

/** 同梱の国ごとの規則の表の率 */
export const bundledTaxRates: TaxRateSource = (country, on) => {
  const rules = taxRulesOf(country);
  if (!rules) return null;
  return Object.fromEntries(rules.rates.filter((r) => within(r, on)).map((r) => [r.category, r.rate]));
};

const RATE = /^(\d{1,3})(?:\.(\d{1,2}))?$/;

/** 率の文字を百分率の100分の1の整数に（「10.21」は1021）。読めなければ null */
const rateUnits = (rate: string): bigint | null => {
  const m = RATE.exec(rate);
  return m ? BigInt(`${m[1]}${(m[2] ?? '').padEnd(2, '0')}`) : null;
};

const isRate = (rate: string): boolean => rateUnits(rate) !== null;
export { isRate as isTaxRate };

const HUNDRED_PERCENT = 10_000n;

/** amount × num ÷ den を方式で丸めた整数（0を中心に対称） */
function scaled(amount: number, num: bigint, den: bigint, rounding: Rounding): number {
  const a = BigInt(amount);
  const abs = a < 0n ? -a : a;
  const product = abs * num;
  const q = product / den;
  const twice = (product % den) * 2n;
  const away = rounding === 'up' ? twice > 0n : rounding === 'down' ? false : twice > den || (twice === den && (rounding === 'half_up' || q % 2n === 1n));
  const value = Number(away ? q + 1n : q);
  return (a < 0n ? -value : value) || 0;
}

const unitsOf = (rate: string): bigint => {
  const units = rateUnits(rate);
  if (units === null) throw new Error('invalid_tax_rate');
  return units;
};

/** 税込の額のうちの税額（gross × 率 ÷（100 + 率）） */
export const taxInside = (gross: Money, rate: string, rounding: Rounding): Money => ({ currency: gross.currency, amount: scaled(gross.amount, unitsOf(rate), HUNDRED_PERCENT + unitsOf(rate), rounding) });

/** 税抜の額に掛かる税額（net × 率 ÷ 100） */
export const taxOn = (net: Money, rate: string, rounding: Rounding): Money => ({ currency: net.currency, amount: scaled(net.amount, unitsOf(rate), HUNDRED_PERCENT, rounding) });

/** 税込の額から税額を引いた税抜の額 */
export const netOfInclusive = (gross: Money, rate: string, rounding: Rounding): Money => ({ currency: gross.currency, amount: gross.amount - taxInside(gross, rate, rounding).amount });

/** 税の計算の明細（amount は書類の税の扱いの額） */
export type TaxLine = Readonly<{ amount: Money; category: TaxCategory }>;

/** 税率ごとの合計（net は税抜、tax は税額、gross は税込。非課税と不課税は rate が null） */
export type TaxBucket = Readonly<{ category: TaxCategory; rate: string | null; net: Money; tax: Money; gross: Money }>;

/** 書類の税（buckets は TAX_CATEGORIES の順） */
export type DocumentTax = Readonly<{ buckets: readonly TaxBucket[]; net: Money; tax: Money; gross: Money }>;

/** 計算できない書類（rate_missing は課税の区分の率がない、currency_mismatch は明細の通貨が書類の通貨と違う） */
export type DocumentTaxProblem = Readonly<{ problem: 'rate_missing'; category: TaxCategory }> | Readonly<{ problem: 'currency_mismatch' }>;

export type DocumentTaxOptions = Readonly<{ currency: Currency; behavior: TaxBehavior; rates: TaxRates; rounding: TaxRounding }>;

const moneyIn = (currency: Currency, amount: number): Money => ({ amount, currency });

/** 書類の税率ごとの税抜、税額、税込（端数処理は税率ごとに1回） */
export function documentTax(lines: readonly TaxLine[], { currency, behavior, rates, rounding }: DocumentTaxOptions): DocumentTax | DocumentTaxProblem {
  if (lines.some((l) => l.amount.currency !== currency)) return { problem: 'currency_mismatch' };
  const buckets: TaxBucket[] = [];
  for (const category of TAX_CATEGORIES) {
    const own = lines.filter((l) => l.category === category);
    if (!own.length) continue;
    const sum = moneyIn(currency, own.reduce((s, l) => s + l.amount.amount, 0));
    if (!isTaxable(category)) {
      buckets.push({ category, rate: null, net: sum, tax: moneyIn(currency, 0), gross: sum });
      continue;
    }
    const rate = rates[category];
    if (rate === undefined || !isRate(rate)) return { problem: 'rate_missing', category };
    const tax = behavior === 'exclusive' ? taxOn(sum, rate, rounding) : taxInside(sum, rate, rounding);
    buckets.push(behavior === 'exclusive' ? { category, rate, net: sum, tax, gross: moneyIn(currency, sum.amount + tax.amount) } : { category, rate, net: moneyIn(currency, sum.amount - tax.amount), tax, gross: sum });
  }
  const total = (pick: (b: TaxBucket) => Money) => moneyIn(currency, buckets.reduce((s, b) => s + pick(b).amount, 0));
  return { buckets, net: total((b) => b.net), tax: total((b) => b.tax), gross: total((b) => b.gross) };
}

export const isDocumentTaxProblem = (value: DocumentTax | DocumentTaxProblem): value is DocumentTaxProblem => 'problem' in value;

/** 報酬の源泉徴収税額（base は税抜の報酬の額。区切りまでとそれを超える部分の率、端数は切り捨て。規則のない国、日、通貨は null） */
export function withholdingTax(country: Country, base: Money, on: string): Money | null {
  const row = taxRulesOf(country)?.withholding.find((w) => within(w, on));
  if (!row || row.threshold.currency !== base.currency) return null;
  if (base.amount <= 0) return moneyIn(base.currency, 0);
  const low = Math.min(base.amount, row.threshold.amount);
  return moneyIn(base.currency, scaled(low, unitsOf(row.low), HUNDRED_PERCENT, 'down') + scaled(base.amount - low, unitsOf(row.high), HUNDRED_PERCENT, 'down'));
}

/** 登録番号のない課税仕入れの控除の割合（百分率の整数。規則のない国は null） */
export function purchaseDeductionPct(country: Country, on: string): number | null {
  return taxRulesOf(country)?.purchaseDeduction.find((d) => within(d, on))?.pct ?? null;
}

/** 価格の額に添える税の表記 */
export const TAX_NOTES = ['included', 'excluded', 'zero_rated', 'exempt', 'out_of_scope'] as const;
export type TaxNote = (typeof TAX_NOTES)[number];

/** 税の扱いと区分を持つ価格 */
export type TaxedPrice = Readonly<{ amount: Money; behavior: TaxBehavior; category: TaxCategory }>;

/**
 * 消費者に見せる価格（国の規則の consumer が inclusive なら、税抜の価格も税込の額にして「税込」を付ける）
 * - on は取引の日（申し込みの画面は今日）。国の規則か率がなければ、価格の額と税の扱いの表記をそのまま返す
 */
export function consumerPriceOf(price: TaxedPrice, country: Country, on: string, source: TaxRateSource = bundledTaxRates): Readonly<{ amount: Money; note: TaxNote }> {
  const { amount, behavior, category } = price;
  if (!isTaxable(category)) return { amount, note: category };
  if (category === 'zero_rated') return { amount, note: 'zero_rated' };
  const rules = taxRulesOf(country);
  const rate = source(country, on)?.[category];
  if (behavior === 'exclusive' && rules?.consumer === 'inclusive' && rate !== undefined) return { amount: moneyIn(amount.currency, amount.amount + taxOn(amount, rate, rules.consumerRounding).amount), note: 'included' };
  return { amount, note: behavior === 'inclusive' ? 'included' : 'excluded' };
}
