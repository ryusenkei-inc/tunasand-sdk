import { CURRENCY_CODES, type Currency, type Money } from './currencies.ts';

/** 丸めの方式（half_up は0から遠い側への四捨五入、down は0への切り捨て、up は0から遠い側への切り上げ、half_even は偶数への丸め） */
export const ROUNDINGS = ['half_up', 'down', 'up', 'half_even'] as const;
export type Rounding = (typeof ROUNDINGS)[number];

/** 最小の単位の小数を含む値を、方式で最小の単位の整数に丸める（既定の方式は置かない） */
export function roundMinor(value: number, rounding: Rounding): number {
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  const floor = Math.floor(abs);
  const rest = abs - floor;
  const away = rounding === 'up' ? rest > 0 : rounding === 'down' ? false : rest > 0.5 || (rest === 0.5 && (rounding === 'half_up' || floor % 2 === 1));
  return sign * (away ? floor + 1 : floor) || 0;
}

/** 1つの通貨の和（currency と違う通貨の値と null は足さない） */
export function sumInCurrency(currency: Currency, values: Iterable<Money | null>): Money {
  let amount = 0;
  for (const v of values) if (v?.currency === currency) amount += v.amount;
  return { amount, currency };
}

/** 同じ通貨の同じ額か（null は両方 null のときだけ同じ） */
export const sameMoney = (a: Money | null, b: Money | null): boolean => (a === null || b === null ? a === b : a.currency === b.currency && a.amount === b.amount);

/** 通貨ごとの和（通貨の一覧の順。値のない通貨は返さない） */
export function sumByCurrency(values: Iterable<Money>): Money[] {
  const sums = new Map<Currency, number>();
  for (const v of values) sums.set(v.currency, (sums.get(v.currency) ?? 0) + v.amount);
  return CURRENCY_CODES.flatMap((currency) => (sums.has(currency) ? [{ currency, amount: sums.get(currency)! }] : []));
}

/** 端数を寄せる回（first は初回、last は最終回） */
export type RemainderPlace = 'first' | 'last';

/** 合計を count 回の額に均等に分ける（1回の額は最小の単位で0の側に切り捨て、割り切れない端数は remainder の回に寄せる。和は合計に一致する） */
export function splitMoney(total: Money, count: number, remainder: RemainderPlace): Money[] {
  const n = Math.max(1, Math.trunc(count));
  const each = Math.trunc(total.amount / n);
  const carrier = remainder === 'last' ? n - 1 : 0;
  return Array.from({ length: n }, (_, i) => ({ amount: (i === carrier ? total.amount - each * (n - 1) : each) || 0, currency: total.currency }));
}
