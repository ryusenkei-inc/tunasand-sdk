import { AsyncLocalStorage } from 'node:async_hooks';
import type { CodeHandlers, CodeOperations } from '../app/code.ts';
import type * as Gen from '../gen/app/types.gen.ts';
import { SiteOperationResultShape } from '../gen/app/shapes.gen.ts';
import type { Immutable } from '../internal/immutable.ts';
import { type OperationScope, shareScopes, sharedScopes } from '../internal/operationScopes.ts';

/* 公開の SDK のエントリポイント site/operations: 処理している呼び出しの操作を、引数で渡さずに使う
   操作は呼び出しごとに分かれ、モジュールの変数に残らない。処理の外と、応答の本文の終わりの後では使えない */

type Scope = OperationScope;

// 同じモジュールが2つの写しで読まれても（フレームワークの開発サーバー）、1つを使う
const scopes = sharedScopes() ?? shareScopes(new AsyncLocalStorage<Scope>());

const closed = () => Object.assign(new Error('closed'), { name: 'OperationError', code: 'closed' });

/** 終わった呼び出しの操作を拒む（先に取り出した値でも使えない） */
const openOf = (scope: Scope): CodeOperations => {
  if (!scope.operations) throw closed();
  return scope.operations;
};

const guarded = (scope: Scope): CodeOperations => Object.freeze({
  call: async (name: string, input?: unknown) => openOf(scope).call(name, input),
  open: async (name: string, input?: unknown) => openOf(scope).open(name, input),
  fetch: async (input: string | URL | Request, init?: RequestInit) => openOf(scope).fetch(input, init),
  log: async (level: 'info' | 'warn' | 'error', message: string) => openOf(scope).log(level, message),
});

/** JSON の結果を返すサイトの操作の名前（文書の SiteOperationResult） */
export type SiteCallName = Gen.SiteOperationResult['name'];
/** サイトの操作の入力（文書の SiteOperationCall） */
export type SiteOperationInput<N extends Gen.SiteOperationCall['name']> = Immutable<Extract<Gen.SiteOperationCall, { name: N }>['input']>;
/** サイトの操作の結果（文書の SiteOperationResult） */
export type SiteOperationOutput<N extends SiteCallName> = Immutable<Extract<Gen.SiteOperationResult, { name: N }>['result']>;

/** 処理している呼び出しの操作（call は操作の名前から、文書の入力と結果の型） */
export type SiteOperations = Omit<CodeOperations, 'call'> & Readonly<{ call: <N extends SiteCallName>(name: N, input: SiteOperationInput<N>) => Promise<SiteOperationOutput<N>> }>;

const isResultOf = <N extends SiteCallName>(name: N, value: unknown): value is Readonly<{ name: N; result: SiteOperationOutput<N> }> => SiteOperationResultShape.is(value) && value.name === name;

const currentOperations = (): CodeOperations => {
  const scope = scopes.getStore();
  if (!scope) throw new Error('operations_outside_call');
  openOf(scope);
  return guarded(scope);
};

/**
 * 処理している呼び出しの操作
 * @throws Error `operations_outside_call`（処理の外）、OperationError `closed`（呼び出しの終わりの後）、
 *   Error `operation_result_unexpected`（call の結果が文書の SiteOperationResult の形でない）
 */
export function operations(): SiteOperations {
  const given = currentOperations();
  return Object.freeze({
    ...given,
    call: async <N extends SiteCallName>(name: N, input: SiteOperationInput<N>): Promise<SiteOperationOutput<N>> => {
      const answer = { name, result: await given.call(name, input) };
      if (!isResultOf(name, answer)) throw new Error('operation_result_unexpected');
      return answer.result;
    },
  });
}

/** 本文の終わり、打ち切り、失敗のどれかで1回だけ end を呼ぶ応答（本文のない応答はすぐに呼ぶ） */
function endingResponse(response: Response, end: () => void): Response {
  if (!response.body) {
    end();
    return response;
  }
  const reader = response.body.getReader();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (!done) return controller.enqueue(value);
        end();
        controller.close();
      } catch (e) {
        end();
        controller.error(e);
      }
    },
    async cancel(reason) {
      end();
      await reader.cancel(reason);
    },
  }, { highWaterMark: 0 });
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

/** given を、work とその中の非同期の処理の `operations()` にする（応答の本文の終わりに閉じる） */
export async function provideOperations<T>(given: CodeOperations, work: () => T | Promise<T>): Promise<T> {
  const scope: Scope = { operations: given };
  const end = () => { scope.operations = null; };
  try {
    const answer = await scopes.run(scope, async () => work());
    if (answer instanceof Response) return endingResponse(answer, end) as T;
    end();
    return answer;
  } catch (e) {
    end();
    throw e;
  }
}

/** 種類ごとの処理の中で `operations()` を使えるようにする（defineCode に渡す） */
export function withOperations(handlers: CodeHandlers): CodeHandlers {
  const { request, event, check, schedule } = handlers;
  return {
    request: request && ((call, given) => provideOperations(given, () => request(call, currentOperations()))),
    event: event && ((call, given) => provideOperations(given, () => event(call, currentOperations()))),
    check: check && ((call, given) => provideOperations(given, () => check(call, currentOperations()))),
    schedule: schedule && ((call, given) => provideOperations(given, () => schedule(call, currentOperations()))),
  };
}

/** 呼び出しの処理の中だけで使う、サイトの値。同時の呼び出しで混ざらず、モジュールの変数に残らない */
export type ScopedValue<T> = Readonly<{ run: <R>(value: T, work: () => R) => R; get: () => T | undefined }>;

/** 値の入れ物を作る（work とその中の非同期の処理だけが、その値を読む） */
export function scopedValue<T>(): ScopedValue<T> {
  const storage = new AsyncLocalStorage<T>();
  return Object.freeze({ run: <R>(value: T, work: () => R) => storage.run(value, work), get: () => storage.getStore() });
}
