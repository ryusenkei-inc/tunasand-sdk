import type { CodeOperations } from '../app/code.ts';
import { DELIVERY_OPERATION_NAME, DELIVERY_OPERATION_REQUEST_HEADERS, type DeliveryOperationInput } from '../internal/wire.ts';
import type { Delivery } from './client.ts';
import { sharedScopes } from '../internal/operationScopes.ts';
import { keyedHeaders } from '../internal/idempotency.ts';

/* ホスティングでの配信 API の接続: 処理している呼び出しの配信の操作（`operations().open` の delivery）で呼ぶ
   - 資格を持たない。プリンシパルは、実行の主体のインストール（Tunasand が付ける）
   - 接続は呼ぶたびに今の呼び出しの操作を引く（モジュールの変数に置いたクライアントも、呼び出しごとに正しい操作を使う）
   - node:async_hooks を読まない（operations.ts が globalThis に置いた入れ物を引く）
     delivery のエントリポイントを Node のない実行環境でも読める
   - 送るヘッダーは許可したものだけ（Authorization などは捨てる）。本文は文字列、URLSearchParams、文字列だけの FormData
   - GET でない呼び出しは冪等の鍵を付ける */

/** 処理している呼び出しの操作（処理の外は operations_outside_call、終わった呼び出しは closed） */
function currentOperations(): CodeOperations {
  const scope = sharedScopes()?.getStore();
  if (!scope) throw new Error('operations_outside_call');
  if (!scope.operations) throw Object.assign(new Error('closed'), { name: 'OperationError', code: 'closed' });
  return scope.operations;
}

const FORM_TYPE = 'application/x-www-form-urlencoded;charset=UTF-8';

/** 送る本文と、本文から決まる Content-Type（送れない本文は例外） */
function bodyOf(body: RequestInit['body']): Readonly<{ text: string | null; type?: string }> {
  if (body === undefined || body === null) return { text: null };
  if (typeof body === 'string') return { text: body };
  if (body instanceof URLSearchParams) return { text: body.toString(), type: FORM_TYPE };
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    const params = new URLSearchParams();
    body.forEach((value, name) => {
      if (typeof value !== 'string') throw new TypeError('delivery_body_file');
      params.append(name, value);
    });
    return { text: params.toString(), type: FORM_TYPE };
  }
  throw new TypeError('delivery_body');
}

/** ホスティングでの配信 API の接続（createDeliveryClient などの既定） */
export function hostedDelivery(): Delivery {
  return async (path, init = {}) => {
    const operations = currentOperations();
    const method = (init.method ?? 'GET').toUpperCase() as DeliveryOperationInput['method'];
    const given = keyedHeaders(method, init.headers);
    const { text, type } = bodyOf(init.body);
    if (type && !given.has('content-type')) given.set('content-type', type);
    const headers: [string, string][] = [];
    for (const name of DELIVERY_OPERATION_REQUEST_HEADERS) {
      const value = given.get(name);
      if (value !== null) headers.push([name, value]);
    }
    const input: DeliveryOperationInput = { method, path, headers, body: text };
    return operations.open(DELIVERY_OPERATION_NAME, input);
  };
}
