/** JSON の文字列にしたときに消える値（オブジェクトの中ではキーごと消え、配列の中では null になる） */
const omitted = (v: unknown): boolean => v === undefined || typeof v === 'function' || typeof v === 'symbol';

/**
 * 2つの JSON の値が同じか（キーの順と undefined のキーを問わない）
 * - 保存と読み込みでキーの順が変わるため。判定はキーを並べ替えて JSON の文字列で比べた結果と同じ（スキーマの保存の検査で何度も呼ぶため、写しを作らずに比べる）
 * - 配列でないオブジェクトは列挙できる自身のキーだけで比べる（toJSON は使わない）
 */
export function sameJson(a: unknown, b: unknown): boolean {
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    return a.every((x, i) => sameJson(omitted(x) ? null : x, omitted(b[i]) ? null : b[i]));
  }
  if (a !== null && typeof a === 'object') {
    if (b === null || typeof b !== 'object' || Array.isArray(b)) return false;
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    const keys = Object.keys(left).filter((k) => !omitted(left[k]));
    if (keys.length !== Object.keys(right).filter((k) => !omitted(right[k])).length) return false;
    return keys.every((k) => Object.hasOwn(right, k) && !omitted(right[k]) && sameJson(left[k], right[k]));
  }
  if (b !== null && typeof b === 'object') return false;
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
