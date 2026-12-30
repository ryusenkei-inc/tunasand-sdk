import { type Currency, fractionDigitsOf, isCurrency, isMinorAmount, type Money } from './currencies.ts';
import type { TaxCategory, TaxNote } from './tax.ts';

/* 金額の10進の文字（人の入力、エクスポート）と表示の書式
   表示は既定が記号（「¥9,800」「$98.50」）。日本語の Intl は円を全角の「￥」で出すので、半角の「¥」にそろえる
   書類のように名前の形（「9,800円」）が要る所は style の name を選ぶ */

/** 書式の言語 */
export const MONEY_LOCALES = ['ja', 'en'] as const;
export type MoneyLocale = (typeof MONEY_LOCALES)[number];

/** 表記の形（symbol は記号、name は通貨の名前） */
export const MONEY_STYLES = ['symbol', 'name'] as const;
export type MoneyStyle = (typeof MONEY_STYLES)[number];

/** tax は額に添える税の表記（「¥3,300（税込）」。消費者に見せる価格は consumerPriceOf の note を渡す） */
export type MoneyFormatOptions = Readonly<{ locale?: MoneyLocale | undefined; style?: MoneyStyle | undefined; tax?: TaxNote | null | undefined }>;

/** 税の表記の文字（言語ごと） */
const TAX_NOTE_TEXT = {
  ja: { included: '税込', excluded: '税別', zero_rated: '免税', exempt: '非課税', out_of_scope: '不課税' },
  en: { included: 'tax incl.', excluded: 'excl. tax', zero_rated: 'zero-rated', exempt: 'tax exempt', out_of_scope: 'not taxable' },
} as const satisfies Record<MoneyLocale, Record<TaxNote, string>>;

/** 税の区分の名前（区分の選択の欄と書類） */
const TAX_CATEGORY_TEXT = {
  ja: { standard: '標準税率', reduced: '軽減税率', zero_rated: '免税', exempt: '非課税', out_of_scope: '不課税' },
  en: { standard: 'Standard rate', reduced: 'Reduced rate', zero_rated: 'Zero-rated', exempt: 'Exempt', out_of_scope: 'Out of scope' },
} as const satisfies Record<MoneyLocale, Record<TaxCategory, string>>;

/** 税の表記の文字（「税込」「tax incl.」） */
export const taxNoteText = (note: TaxNote, locale: MoneyLocale = 'ja'): string => TAX_NOTE_TEXT[locale][note];

/** 税の区分の名前（「軽減税率」） */
export const taxCategoryName = (category: TaxCategory, locale: MoneyLocale = 'ja'): string => TAX_CATEGORY_TEXT[locale][category];

const RATE_FORMAT = new Intl.NumberFormat('ja-JP', { style: 'unit', unit: 'percent', maximumFractionDigits: 20 });

/** 率の表示（「10%」。率は百分率の10進の文字で、末尾の0を落とす） */
export const taxRateText = (rate: string): string => RATE_FORMAT.format(rate as Intl.StringNumericLiteral);

/** 空と解釈できない値の表示 */
export const NO_MONEY = '—';

const LOCALE_TAGS = { ja: 'ja-JP', en: 'en-US' } as const satisfies Record<MoneyLocale, string>;
const MINUS = '−';
const FULL_WIDTH_YEN = /￥/g;
const formats = new Map<string, Intl.NumberFormat>();

const currencyFormatOf = (currency: Currency, locale: MoneyLocale, style: MoneyStyle): Intl.NumberFormat => {
  const key = `${currency}:${locale}:${style}`;
  let format = formats.get(key);
  if (!format) {
    const digits = fractionDigitsOf(currency);
    format = new Intl.NumberFormat(LOCALE_TAGS[locale], { style: 'currency', currency: currency.toUpperCase(), currencyDisplay: style, minimumFractionDigits: digits, maximumFractionDigits: digits });
    formats.set(key, format);
  }
  return format;
};

/** 金額の表示（既定は日本語の記号。負の値は「−」を前に付ける。空と解釈できない値は「—」。tax があれば税の表記を添える） */
export function formatMoney(money: Money | null | undefined, options: MoneyFormatOptions = {}): string {
  if (!money || !isMinorAmount(money.amount)) return NO_MONEY;
  const locale = options.locale ?? 'ja';
  const text = currencyFormatOf(money.currency, locale, options.style ?? 'symbol').format(Math.abs(money.amount) / 10 ** fractionDigitsOf(money.currency));
  const value = `${money.amount < 0 ? MINUS : ''}${text.replace(FULL_WIDTH_YEN, '¥')}`;
  if (!options.tax) return value;
  return locale === 'ja' ? `${value}（${taxNoteText(options.tax, locale)}）` : `${value} (${taxNoteText(options.tax, locale)})`;
}

const compacts = new Map<string, Intl.NumberFormat>();

/** 金額の短い表示（グラフの目盛りと部品の数値。「¥12.5万」「$1.2K」。fractionDigits は短い形の小数の桁で、既定は1） */
export function formatMoneyCompact(money: Money, options: Readonly<{ locale?: MoneyLocale; fractionDigits?: 0 | 1 }> = {}): string {
  const locale = options.locale ?? 'ja';
  const digits = options.fractionDigits ?? 1;
  const key = `${money.currency}:${locale}:${digits}`;
  let format = compacts.get(key);
  if (!format) compacts.set(key, (format = new Intl.NumberFormat(LOCALE_TAGS[locale], { style: 'currency', currency: money.currency.toUpperCase(), currencyDisplay: 'symbol', notation: 'compact', maximumFractionDigits: digits })));
  const text = format.format(Math.abs(money.amount) / 10 ** fractionDigitsOf(money.currency)).replace(FULL_WIDTH_YEN, '¥');
  return `${money.amount < 0 ? MINUS : ''}${text}`;
}

const unitPrices = new Map<string, Intl.NumberFormat>();

/**
 * 単価の表示（通貨の最小の単位より細かい値。「0.15円」「¥0.15」）
 * - value は通貨の単位の大きさの数（円、ドル）。maxFractionDigits は小数の最大の桁で、末尾の0を出さない
 */
export function formatUnitPrice(value: number, currency: Currency, options: Readonly<{ locale?: MoneyLocale; style?: MoneyStyle; maxFractionDigits?: number }> = {}): string {
  if (!Number.isFinite(value)) return NO_MONEY;
  const locale = options.locale ?? 'ja';
  const style = options.style ?? 'symbol';
  const digits = options.maxFractionDigits ?? fractionDigitsOf(currency) + 2;
  const key = `${currency}:${locale}:${style}:${digits}`;
  let format = unitPrices.get(key);
  if (!format) unitPrices.set(key, (format = new Intl.NumberFormat(LOCALE_TAGS[locale], { style: 'currency', currency: currency.toUpperCase(), currencyDisplay: style, minimumFractionDigits: 0, maximumFractionDigits: digits })));
  return `${value < 0 ? MINUS : ''}${format.format(Math.abs(value)).replace(FULL_WIDTH_YEN, '¥')}`;
}

/** 通貨の単位の大きさの数（9800円は9800、98.50米ドルは98.5）を金額にする（最小の単位に四捨五入） */
export const moneyOfMajor = (value: number, currency: Currency): Money => ({ amount: Math.round(value * 10 ** fractionDigitsOf(currency)) || 0, currency });

const names = new Map<MoneyLocale, Intl.DisplayNames>();

/** 通貨の名前（「日本円」「US Dollar」。通貨の選択の欄） */
export function currencyName(currency: Currency, locale: MoneyLocale = 'ja'): string {
  let display = names.get(locale);
  if (!display) names.set(locale, (display = new Intl.DisplayNames(LOCALE_TAGS[locale], { type: 'currency' })));
  return display.of(currency.toUpperCase()) ?? currency.toUpperCase();
}

/** 最小の単位の整数の10進の文字（「98.50」。桁区切りを付けない。入力の欄の値とエクスポートの列） */
export function minorToDecimalText(amount: number, currency: Currency): string {
  const digits = fractionDigitsOf(currency);
  const abs = Math.abs(amount).toString().padStart(digits + 1, '0');
  const whole = digits === 0 ? abs : `${abs.slice(0, -digits)}.${abs.slice(-digits)}`;
  return `${amount < 0 ? '-' : ''}${whole}`;
}

const DECIMAL = /^(-)?(\d+)(?:\.(\d+))?$/;

/** 10進の文字（「98.50」「1,000」）を最小の単位の整数にする。通貨の小数の桁を超える値、負の値（signed でないとき）、範囲の外は null（丸めない） */
export function parseMoneyInput(text: string, currency: Currency, options: Readonly<{ signed?: boolean }> = {}): number | null {
  const match = DECIMAL.exec(text.trim().replace(/,/g, ''));
  if (!match) return null;
  const [, minus, whole, fraction = ''] = match;
  const digits = fractionDigitsOf(currency);
  if (fraction.length > digits || (minus && !options.signed)) return null;
  const amount = Number(`${whole}${fraction.padEnd(digits, '0')}`);
  if (!isMinorAmount(amount)) return null;
  return minus ? -amount || 0 : amount;
}

/** 通貨の記号（表の取り込みの読み替え。記号の重なる通貨は先の行） */
const CURRENCY_SYMBOLS: Readonly<Record<string, Currency>> = { '¥': 'jpy', '￥': 'jpy', $: 'usd' };
const MONEY_TEXT = /^([-−])?([¥￥$])?\s*([-−]?[\d,]+(?:\.\d+)?)\s*(?:([A-Za-z]{3})|(円))?$/;
const SIGN = /^[-−]/;

/**
 * 表のセルの金額の文字（「9800」「¥9,800」「98.50 USD」「9,800円」）を金額にする。通貨の記号か符号がなければ fallback の通貨
 * - 負の符号は記号の前と後のどちらか1つ（formatMoney の「−¥9,800」と「-9800」）
 * - 一覧にない通貨、記号と符号の食い違い、通貨の桁を超える値、負の値（signed でないとき）は null
 */
export function parseMoneyText(text: string, fallback: Currency, options: Readonly<{ signed?: boolean }> = {}): Money | null {
  const match = MONEY_TEXT.exec(text.trim());
  if (!match) return null;
  const [, lead, symbol, body, code, yen] = match;
  if (lead && SIGN.test(body!)) return null;
  const number = `${lead ? '-' : ''}${body!.replace(SIGN, '-')}`;
  const named = code === undefined ? (yen ? 'jpy' : undefined) : code.toLowerCase();
  const marked = symbol === undefined ? undefined : CURRENCY_SYMBOLS[symbol];
  if (named !== undefined && !isCurrency(named)) return null;
  if (named !== undefined && marked !== undefined && named !== marked) return null;
  const currency = (named as Currency | undefined) ?? marked ?? fallback;
  const amount = parseMoneyInput(number, currency, options);
  return amount === null ? null : { amount, currency };
}
