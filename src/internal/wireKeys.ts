/* 項目の名前の、コードの形（camelCase）と線の上の形（snake_case）の変換（配列とオブジェクトの中も。値は変えない） */

const snakeKeyOf = (key: string): string => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camelKeyOf = (key: string): string => key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

const renamedKeys = (value: unknown, rename: (key: string) => string): unknown => {
  if (Array.isArray(value)) return value.map((v) => renamedKeys(v, rename));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [rename(k), renamedKeys(v, rename)]));
};

/** 値の項目の名前を線の上の形に */
export const wireKeysOf = (value: unknown): unknown => renamedKeys(value, snakeKeyOf);

/** 線の上の形の値の項目の名前をコードの形に */
export const codeKeysOf = (value: unknown): unknown => renamedKeys(value, camelKeyOf);
