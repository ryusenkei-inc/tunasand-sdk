/* 十進数のフィールドの値の計算
   - 値は10進の文字列（"-1234.50"）で受け取り、10進の文字列で返す。倍精度の数に変換しない
   - 加算、減算、乗算は桁を失わない（結果の小数の桁数は、加算と減算は大きいほう、乗算は和）
   - 丸めは、方式を必ず指定する（既定の方式を置かない。端数処理は業務と法令で決まるため） */

/** 端数処理の方式（down は0の方向への切り捨て、up は0から離れる方向への切り上げ、half_up は四捨五入、half_even は偶数への丸め） */
export const DECIMAL_ROUNDING = ['down', 'up', 'half_up', 'half_even'] as const;
export type DecimalRounding = (typeof DECIMAL_ROUNDING)[number];

/** 10進の文字列でない値（code は invalid_decimal） */
export class DecimalError extends Error {
  readonly code = 'invalid_decimal';
  constructor() {
    super('invalid_decimal');
  }
}

type Parts = Readonly<{ units: bigint; scale: number }>;

const DECIMAL_TEXT = /^(-?)(\d+)(?:\.(\d+))?$/;

function partsOf(value: string): Parts {
  const m = DECIMAL_TEXT.exec(value);
  if (!m) throw new DecimalError();
  const [, sign, whole, fraction = ''] = m;
  const units = BigInt(whole! + fraction);
  return { units: sign ? -units : units, scale: fraction.length };
}

const TEN = 10n;
const pow10 = (n: number): bigint => TEN ** BigInt(n);
const abs = (n: bigint): bigint => (n < 0n ? -n : n);

function decimalText({ units, scale }: Parts): string {
  const digits = abs(units).toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const text = scale === 0 ? whole : `${whole}.${digits.slice(-scale)}`;
  return units < 0n ? `-${text}` : text;
}

const rescaled = (p: Parts, scale: number): bigint => p.units * pow10(scale - p.scale);

/** 値が10進の文字列か */
export function isDecimal(value: string): boolean {
  return DECIMAL_TEXT.test(value);
}

/** 和（小数の桁数は大きいほう） */
export function addDecimal(a: string, b: string): string {
  const [x, y] = [partsOf(a), partsOf(b)];
  const scale = Math.max(x.scale, y.scale);
  return decimalText({ units: rescaled(x, scale) + rescaled(y, scale), scale });
}

/** 差（小数の桁数は大きいほう） */
export function subtractDecimal(a: string, b: string): string {
  const [x, y] = [partsOf(a), partsOf(b)];
  const scale = Math.max(x.scale, y.scale);
  return decimalText({ units: rescaled(x, scale) - rescaled(y, scale), scale });
}

/** 積（小数の桁数は和。丸めない） */
export function multiplyDecimal(a: string, b: string): string {
  const [x, y] = [partsOf(a), partsOf(b)];
  return decimalText({ units: x.units * y.units, scale: x.scale + y.scale });
}

/** 合計（空は "0"） */
export function sumDecimal(values: readonly string[]): string {
  return values.reduce((total, v) => addDecimal(total, v), '0');
}

/** 大小（a が小さければ-1、等しければ0、大きければ1） */
export function compareDecimal(a: string, b: string): -1 | 0 | 1 {
  const [x, y] = [partsOf(a), partsOf(b)];
  const scale = Math.max(x.scale, y.scale);
  const d = rescaled(x, scale) - rescaled(y, scale);
  return d < 0n ? -1 : d > 0n ? 1 : 0;
}

/** units / divisor を方式で整数に丸める（divisor は正） */
function roundedQuotient(units: bigint, divisor: bigint, mode: DecimalRounding): bigint {
  const q = units / divisor;
  const r = abs(units % divisor);
  if (r === 0n) return q;
  const away = units < 0n ? q - 1n : q + 1n;
  const twice = r * 2n;
  switch (mode) {
    case 'down':
      return q;
    case 'up':
      return away;
    case 'half_up':
      return twice >= divisor ? away : q;
    case 'half_even':
      return twice > divisor || (twice === divisor && q % 2n !== 0n) ? away : q;
  }
}

/** 小数の桁数 scale に丸める（scale より少ない桁の値は0で埋める） */
export function roundDecimal(value: string, scale: number, mode: DecimalRounding): string {
  if (!Number.isInteger(scale) || scale < 0) throw new DecimalError();
  const p = partsOf(value);
  if (p.scale <= scale) return decimalText({ units: rescaled(p, scale), scale });
  return decimalText({ units: roundedQuotient(p.units, pow10(p.scale - scale), mode), scale });
}

/** 商を小数の桁数 scale に丸める（0での除算は DecimalError） */
export function divideDecimal(a: string, b: string, scale: number, mode: DecimalRounding): string {
  if (!Number.isInteger(scale) || scale < 0) throw new DecimalError();
  const [x, y] = [partsOf(a), partsOf(b)];
  if (y.units === 0n) throw new DecimalError();
  // 商を scale の桁の整数にするため、分子に10の scale 乗を掛ける（小数の桁数の差は分子と分母で打ち消す）
  const numerator = x.units * pow10(scale + y.scale);
  const denominator = y.units * pow10(x.scale);
  const sign = denominator < 0n ? -1n : 1n;
  return decimalText({ units: roundedQuotient(numerator * sign, denominator * sign, mode), scale });
}
