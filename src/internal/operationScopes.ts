import type { CodeOperations } from '../app/code.ts';

/* 処理している呼び出しの操作の入れ物: operations.ts が作って globalThis に置き、delivery/hosted.ts が引く
   hosted.ts が node:async_hooks を読まないよう、入れ物は AsyncLocalStorage が持つ部分だけの型で受ける */

/** 呼び出しの操作（呼び出しの終わりの後は null） */
export type OperationScope = { operations: CodeOperations | null };

/** 呼び出しごとの入れ物（AsyncLocalStorage の使う部分） */
export type OperationScopes = Readonly<{ getStore: () => OperationScope | undefined; run: <R>(store: OperationScope, fn: () => R) => R }>;

const KEY = Symbol.for('tunasand.operations');

/** globalThis に置いてある入れ物（なければ undefined） */
export const sharedScopes = (): OperationScopes | undefined => Reflect.get(globalThis, KEY);

/** 入れ物を globalThis に置く（同じモジュールが2つの写しで読まれても、先に置いた1つを使う） */
export const shareScopes = (scopes: OperationScopes): OperationScopes => {
  Reflect.set(globalThis, KEY, scopes);
  return scopes;
};
