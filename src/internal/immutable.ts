/** 生成の型の深い読み取り専用（文書の型は readonly を持たない。配列、組、入れ子のオブジェクトまで readonly にする） */
export type Immutable<T> = T extends (...args: never[]) => unknown ? T : T extends object ? { readonly [K in keyof T]: Immutable<T[K]> } : T;
