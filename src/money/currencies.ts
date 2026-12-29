import type * as Gen from '../gen/app/types.gen.ts';
import { allOf } from '../internal/allOf.ts';
import type { Immutable } from '../internal/immutable.ts';

/* 使える通貨の一覧と金額の値
   通貨を足すのは CURRENCIES に1行を足すリリースだけ。ISO 4217の小数の桁と Stripe の最小の単位が一致する通貨に限る */

/** 使える通貨（ISO 4217の英字の符号の小文字） */
export type Currency = Immutable<Gen.Currency>;
export const CURRENCY_CODES = allOf<Currency>()(['jpy', 'usd']);

/** 通貨ごとの最小の単位の桁 */
export const CURRENCIES = { jpy: { fractionDigits: 0 }, usd: { fractionDigits: 2 } } as const satisfies Record<Currency, Readonly<{ fractionDigits: number }>>;

/** プロジェクトの既定の通貨の作成の既定（円を既定として書くのはここだけ） */
export const DEFAULT_CURRENCY = 'jpy' as const satisfies Currency;

/** 金額（amount は通貨の最小の単位の整数。絶対値は Number.MAX_SAFE_INTEGER まで） */
export type Money = Immutable<Gen.Money>;

export const isCurrency = (value: unknown): value is Currency => typeof value === 'string' && (CURRENCY_CODES as readonly string[]).includes(value);

/** 最小の単位の整数か（絶対値は安全な整数の範囲） */
export const isMinorAmount = (value: unknown): value is number => Number.isSafeInteger(value);

export const isMoney = (value: unknown): value is Money => {
  if (typeof value !== 'object' || value === null) return false;
  const { amount, currency } = value as Record<string, unknown>;
  return isMinorAmount(amount) && isCurrency(currency);
};

/** 通貨の最小の単位の桁（jpy は0、usd は2） */
/** 金額の値（金額の形でなければ null） */
export const moneyOrNull = (value: unknown): Money | null => (isMoney(value) ? value : null);

export const fractionDigitsOf = (currency: Currency): number => CURRENCIES[currency].fractionDigits;
