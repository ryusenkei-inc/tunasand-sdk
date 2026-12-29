/* 十進数のフィールドの値
   - 受け渡しは10進の文字列（"-1234.50"）、保存は値に10の scale 乗を掛けた整数
   - 小数の桁数を scale まで受け付け、超える桁は丸めずに拒否する。指数の表記と先頭の + は受け付けない
   - 保存の整数の絶対値は2の53乗未満（Number.isSafeInteger） */

/** 小数の桁数の上限 */
export const DECIMAL_SCALE_MAX = 6;

const DECIMAL_TEXT = /^(-?)(\d+)(?:\.(\d+))?$/;

/** 10進の文字列の形（JSON Schema の pattern） */
export const DECIMAL_PATTERN = DECIMAL_TEXT.source;

/** 10進の文字列を保存の整数にする（形の誤り、桁の超過、範囲の超過は null） */
export function scaledOf(text: string, scale: number): number | null {
  const m = DECIMAL_TEXT.exec(text);
  if (!m) return null;
  const [, sign, whole, fraction = ''] = m;
  if (fraction.length > scale) return null;
  const digits = BigInt(whole! + fraction.padEnd(scale, '0'));
  const scaled = sign ? -digits : digits;
  if (scaled > BigInt(Number.MAX_SAFE_INTEGER) || scaled < BigInt(Number.MIN_SAFE_INTEGER)) return null;
  return Number(scaled) || 0;
}

/** 保存の整数を10進の文字列にする（小数の部分は scale の桁まで0で埋める。合計は2の53乗を超えうるので bigint も受ける） */
export function decimalOf(scaled: number | bigint, scale: number): string {
  const n = BigInt(scaled);
  const digits = (n < 0n ? -n : n).toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const text = scale === 0 ? whole : `${whole}.${digits.slice(-scale)}`;
  return n < 0n ? `-${text}` : text;
}

/** 値の文字列が scale で受け付けられるか */
export const isDecimalText = (text: string, scale: number): boolean => scaledOf(text, scale) !== null;
