import { afterEach, describe, expect, it, vi } from 'vitest';
import { cachedDelivery, memoryDeliveryCache } from './cache.ts';
import { createDeliveryClient, DeliveryError } from './client.ts';

/* 取得の失敗の構造化ログ（設計は監視と障害の告知の「導入先のサイトの取得の失敗」） */

const linesOf = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>);

afterEach(() => vi.restoreAllMocks());

describe('取得の失敗のログ', () => {
  it('例外にする前に、経路・状態・エラーのコード・要求の ID だけを1行書く（本文の値は書かない）', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const client = createDeliveryClient(async () => Response.json({ code: 'invalid_order', request_id: 'req-1', params: { field: 'secret-value' } }, { status: 400 }));
    await expect(client.page('/collections/column/records', { limit: 10 })).rejects.toBeInstanceOf(DeliveryError);
    expect(linesOf(error)).toEqual([expect.objectContaining({ level: 'error', event: 'tunasand_delivery_failed', call: '/collections/column/records', status: 400, code: 'invalid_order', requestId: 'req-1' })]);
    expect(JSON.stringify(error.mock.calls)).not.toContain('secret-value');
  });

  it('get の見つからないは警告', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(createDeliveryClient(async () => new Response(null, { status: 404 })).get('/collections/post/records/x')).rejects.toMatchObject({ status: 404 });
    expect(linesOf(warn)).toEqual([expect.objectContaining({ level: 'warn', event: 'tunasand_delivery_failed', status: 404 })]);
  });

  it('保持した値で返したときは、隠さずに stale のログを書く（状態0は接続の例外）', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let next: () => Promise<Response> = async () => Response.json({ data: [] });
    const delivery = cachedDelivery((async () => next()) as never, { cache: memoryDeliveryCache(), origin: 'https://p.example', freshSec: 0 });
    await delivery('/collections/post/records?limit=1');
    next = async () => new Response('x', { status: 503 });
    expect((await delivery('/collections/post/records?limit=1')).status).toBe(200);
    next = () => Promise.reject(new TypeError('fetch failed'));
    expect((await delivery('/collections/post/records?limit=1')).status).toBe(200);
    expect(linesOf(warn).map((l) => [l.event, l.call, l.status])).toEqual([
      ['tunasand_delivery_stale', '/collections/post/records', 503],
      ['tunasand_delivery_stale', '/collections/post/records', 0],
    ]);
  });
});
