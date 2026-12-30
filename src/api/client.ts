import { type Client, createClient } from '../gen/workspace/client/index.ts';
import { type ApiClient, DataApiError } from '../internal/apiClient.ts';
import type { API_BASE } from '../internal/apiBase.ts';
import { keyedHeaders } from '../internal/idempotency.ts';

/* 生成の関数に渡すクライアント（client）の組み立て
   - 送り先と資格は ApiClient（アプリのサーバーは ctx.workspace、画面はワークスペースが渡すクライアント、Node の道具は bearerClient）
   - 失敗は DataApiError を投げる（生成の関数の throwOnError）
   - GET でない要求は冪等の鍵を付ける（呼ぶ側が headers に Idempotency-Key を渡せばその鍵） */

/** 生成のクライアントが要求の URL を組むための基点（文書のパスは全体のパス。送るのはパスだけ） */
const BASE = 'https://api.tunasand.invalid';

/** クエリの値（配列は繰り返し、オブジェクトは name[key] の入れ子。絞り込みの filter[key][gte] ほか） */
function queryPairs(name: string, value: unknown): [string, string][] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.flatMap((v) => queryPairs(name, v));
  if (typeof value === 'object') return Object.entries(value).flatMap(([key, v]) => queryPairs(`${name}[${key}]`, v));
  return [[name, String(value)]];
}

export const queryOf = (query: Readonly<Record<string, unknown>>): string => new URLSearchParams(Object.entries(query).flatMap(([name, value]) => queryPairs(name, value))).toString();

/** 要求の本文（JSON は文字列、ほかはバイト列。本文のない要求は undefined） */
async function bodyOf(request: Request): Promise<BodyInit | undefined> {
  if (request.body === null) return undefined;
  return request.headers.get('content-type')?.includes('json') ? request.text() : request.blob();
}

/** ApiClient で送る生成のクライアント（生成の関数の options.client に渡す） */
export function createApiClient(api: ApiClient): Client {
  return createClient({
    baseUrl: BASE,
    throwOnError: true,
    querySerializer: queryOf,
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      const res = await api.fetch(`${url.pathname}${url.search}` as `${typeof API_BASE}/${string}`, { method: request.method, headers: keyedHeaders(request.method, request.headers), body: await bodyOf(request), signal: request.signal });
      if (!res.ok) throw new DataApiError(request.method, res.status, await res.text());
      return res;
    },
  });
}
