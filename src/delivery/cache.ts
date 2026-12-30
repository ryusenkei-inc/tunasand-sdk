import { log, logId } from '@ryusenkei/core';
import type { Delivery } from './client.ts';
import { DELIVERY_MARK_HEADERS, namesCaller, PERSPECTIVE_QUERY, publicCacheFor } from '../internal/wire.ts';

/* 配信 API の接続のキャッシュ: 同じパスとクエリの取得を保持し、配信 API への呼び出しを減らす
   新しさ: 保持から freshSec 秒は呼び出さずに返し、過ぎたら前回の ETag で再検証（304は回数の制限に数えない）
   失敗: 429・5xx・接続の例外は、保持した値を tunasand-stale つきで返す（なければそのまま）
   - 保持した値で返したときは、構造化ログ tunasand_delivery_stale を1行書く（失敗を黙って隠さない。状態0は接続の例外）
   対象外: GET 以外・公開中以外の版（クエリ perspective・revision・at）・主体を名指す取得
   - 主体を名指す取得: エンドユーザーの代理のヘッダー、Authorization、Cookie（キーは経路だけで、ほかの人の応答が混ざるため）
   - 呼び出し元が If-None-Match を付けた取得（prefetch の ifNoneMatch）も対象外
   保持しない応答: 200以外・一部の経路が失敗した一式（tunasand-partial）・サーバーが古い値で返した応答（tunasand-stale）
   保持の場所: Cache API と同じ形の DeliveryCache（Workers は caches.default でデータセンターごとに共有、ほかは memoryDeliveryCache） */

/** Cache API と同じ形の保持の場所（key は URL） */
export type DeliveryCache = Readonly<{
  match(key: string): Promise<Response | null | undefined>;
  put(key: string, response: Response): Promise<void>;
}>;

/** 公開中以外の版のクエリか */
const asksUnpublished = (params: URLSearchParams): boolean => (params.has(PERSPECTIVE_QUERY.perspective) && params.get(PERSPECTIVE_QUERY.perspective) !== 'published') || params.has(PERSPECTIVE_QUERY.revision) || params.has(PERSPECTIVE_QUERY.at);

/** 保持した日時（ミリ秒）を置く内部のヘッダー */
const CACHED_AT = 'x-tunasand-cached-at';
/** 失敗のときに返せるように保持する期間（秒） */
const KEEP_SEC = 86_400;

const withHeaders = (res: Response, body: BodyInit | null, set: Record<string, string>, drop: readonly string[] = []) => {
  const headers = new Headers(res.headers);
  for (const k of drop) headers.delete(k);
  for (const [k, v] of Object.entries(set)) headers.set(k, v);
  return new Response(body, { status: res.status, statusText: res.statusText, headers });
};

/**
 * 保持つきの配信 API の接続（createDeliveryClient に渡す）
 * - origin: キーの前半（プロジェクトごとに別の値、例: https://<プロジェクト>.tunasand.app）。同じ保持の場所を複数のプロジェクトで使っても混ざらない
 * - freshSec: 呼び出さずに返す秒数（既定は30、サーバーのキャッシュの区切りと同じ）
 */
export function cachedDelivery(delivery: Delivery, { cache, origin, freshSec = 30 }: { cache: DeliveryCache; origin: string; freshSec?: number }): Delivery {
  const store = async (key: string, res: Response, body: string) => {
    try {
      await cache.put(key, withHeaders(res, body, { [CACHED_AT]: String(Date.now()), 'cache-control': publicCacheFor(KEEP_SEC) }));
    } catch {
      // 保持の失敗は取得の結果に影響させない
    }
  };
  const fromCache = (res: Response, body: BodyInit | null, extra: Record<string, string> = {}) => withHeaders(res, body, extra, [CACHED_AT, 'cache-control']);
  const stale = (path: string, status: number, cached: Response) => {
    log('warn', 'tunasand_delivery_stale', { call: logId(path.split('?')[0] ?? path), status });
    return fromCache(cached, cached.body, { [DELIVERY_MARK_HEADERS.stale]: '1' });
  };

  return async (path, init = {}) => {
    const headers = new Headers(init.headers);
    const key = `${origin}${path}`;
    if ((init.method ?? 'GET').toUpperCase() !== 'GET' || headers.has('if-none-match') || asksUnpublished(new URL(key).searchParams) || namesCaller(headers)) return delivery(path, init);
    const cached = (await cache.match(key).catch(() => null)) ?? null;
    if (cached && Date.now() - Number(cached.headers.get(CACHED_AT)) < freshSec * 1000) return fromCache(cached, cached.body);
    const etag = cached?.headers.get('etag');
    if (etag) headers.set('if-none-match', etag);
    let res: Response;
    try {
      res = await delivery(path, { ...init, headers });
    } catch (e) {
      if (cached) return stale(path, 0, cached);
      throw e;
    }
    if (res.status === 304 && cached) {
      const body = await cached.text();
      await store(key, cached, body);
      return fromCache(cached, body);
    }
    if (res.status === 200 && !res.headers.has(DELIVERY_MARK_HEADERS.partial) && !res.headers.has(DELIVERY_MARK_HEADERS.stale)) {
      const body = await res.text();
      await store(key, res, body);
      return fromCache(res, body);
    }
    if (cached && (res.status === 429 || res.status >= 500)) {
      await res.body?.cancel();
      return stale(path, res.status, cached);
    }
    return res;
  };
}

/** メモリの保持の場所（Workers 以外の実行環境向け、maxEntries を超えたら最も古く使用したものから破棄） */
export function memoryDeliveryCache(maxEntries = 500): DeliveryCache {
  const entries = new Map<string, { status: number; headers: [string, string][]; body: string }>();
  return {
    match: async (key) => {
      const v = entries.get(key);
      if (!v) return null;
      entries.delete(key);
      entries.set(key, v);
      return new Response(v.body, { status: v.status, headers: v.headers });
    },
    put: async (key, res) => {
      entries.delete(key);
      const headers: [string, string][] = [];
      res.headers.forEach((v, k) => headers.push([k, v]));
      entries.set(key, { status: res.status, headers, body: await res.text() });
      if (entries.size > maxEntries) entries.delete(entries.keys().next().value!);
    },
  };
}
