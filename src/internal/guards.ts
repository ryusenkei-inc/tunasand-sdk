/** JSON のオブジェクトの値か（配列と null を除く） */
export const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === 'object' && v !== null && !Array.isArray(v);

export const isText = (v: unknown): v is string => typeof v === 'string';

export const isTextOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string';

export const isTexts = (v: unknown): v is readonly string[] => Array.isArray(v) && v.every(isText);

/** values のどれかか */
export const oneOf =
  <const T>(values: readonly T[]) =>
  (v: unknown): v is T =>
    values.some((x) => x === v);
