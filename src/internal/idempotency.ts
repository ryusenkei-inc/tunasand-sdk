/* 冪等の鍵
   - GET でない要求は Idempotency-Key を持つ。呼ぶたびに新しい鍵を作り、同じ呼び出しの再試行は同じ鍵で送る
   - 業務で決まる鍵（一斉配信、自動返信ほか）は呼ぶ側が渡す */

/** 冪等の鍵のヘッダー */
export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';

/** 鍵を持たない要求のメソッド */
const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

/** 新しい鍵（128ビットの乱数の16進） */
const newKey = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/** 要求のヘッダーに冪等の鍵を足す（GET でなく鍵のない要求だけ。key は呼ぶ側の鍵で、なしは新しい鍵） */
export function keyedHeaders(method: string, init?: HeadersInit, key?: string): Headers {
  const headers = new Headers(init);
  if (!SAFE_METHODS.has(method.toUpperCase()) && !headers.has(IDEMPOTENCY_KEY_HEADER)) headers.set(IDEMPOTENCY_KEY_HEADER, key ?? newKey());
  return headers;
}
