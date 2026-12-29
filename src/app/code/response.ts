/* 応答の仕上げ: 保存を許す応答だけを終わりまで受けて長さを付ける（長さのない応答は、基盤が保存しない） */

/** 保存を許す状態（見つからない応答も、毎回同じなら保存する） */
const CACHE_STATUSES: readonly number[] = [200, 404, 410];

/** 終わりまで受ける本文の上限（これを超えるものは流したまま） */
export const BUFFERED_MAX = 10 * 1024 * 1024;

/** 保存を許す応答か（s-maxage の明示があり、保存を拒む指定と Set-Cookie がない、200、404、410の応答） */
export function isStorable(method: string, { status, headers }: Response): boolean {
  if (method !== 'GET' || !CACHE_STATUSES.includes(status) || headers.has('set-cookie')) return false;
  const directives = (headers.get('cache-control') ?? '').toLowerCase().split(',').map((d) => d.trim());
  if (directives.some((d) => /^(?:no-store|no-cache|private)(?:=|$)/.test(d))) return false;
  return directives.some((d) => /^s-maxage="?0*[1-9]\d*"?$/.test(d));
}

/** 長さを宣言した応答 */
export async function withLength(method: string, response: Response, max: number = BUFFERED_MAX): Promise<Response> {
  if (!response.body || response.headers.has('content-length') || !isStorable(method, response)) return response;
  const { status, statusText, headers } = response;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    length += value.byteLength;
    if (length <= max) continue;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const first = chunks.shift();
        if (first) return controller.enqueue(first);
        const next = await reader.read();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      },
      cancel: (reason) => reader.cancel(reason),
    }, { highWaterMark: 0 });
    return new Response(body, { status, statusText, headers });
  }
  const body = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    body.set(chunk, at);
    at += chunk.byteLength;
  }
  const declared = new Headers(headers);
  declared.set('content-length', String(length));
  return new Response(body, { status, statusText, headers: declared });
}
