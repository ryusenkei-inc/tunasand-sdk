import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cachedDelivery, memoryDeliveryCache } from './cache.ts';
import type { Delivery } from './client.ts';

const ORIGIN = 'https://a.example';

/** 順に応答を返す接続（呼び出しの If-None-Match を記録） */
const sequence = (...responses: (() => Response)[]) => {
  const seen: (string | null)[] = [];
  const delivery: Delivery = async (_path, init) => {
    seen.push(new Headers(init?.headers).get('if-none-match'));
    const next = responses.shift();
    if (!next) throw new Error('接続の失敗');
    return next();
  };
  return { delivery, seen };
};

describe('cachedDelivery', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.UTC(2026, 10, 12));
  });
  afterEach(() => vi.useRealTimers());

  it('新しい間は呼び出さず、過ぎたら ETag で再検証し、304は保持した値を返す', async () => {
    const { delivery, seen } = sequence(
      () => Response.json([{ id: 'a' }], { headers: { etag: 'W/"v1.1"' } }),
      () => new Response(null, { status: 304 }),
    );
    const cached = cachedDelivery(delivery, { cache: memoryDeliveryCache(), origin: ORIGIN });
    expect(await (await cached('/collections/article/records')).json()).toEqual([{ id: 'a' }]);
    const again = await cached('/collections/article/records');
    expect(await again.json()).toEqual([{ id: 'a' }]);
    expect(again.headers.has('x-tunasand-cached-at')).toBe(false);
    expect(seen).toEqual([null]);
    vi.advanceTimersByTime(30_000);
    expect(await (await cached('/collections/article/records')).json()).toEqual([{ id: 'a' }]);
    expect(seen).toEqual([null, 'W/"v1.1"']);
  });

  it('429・5xx・接続の失敗は保持した値を tunasand-stale つきで返し、保持がなければそのまま', async () => {
    const { delivery } = sequence(
      () => new Response('{}', { status: 429 }),
      () => Response.json(['a'], { headers: { etag: '"v1"' } }),
      () => new Response('', { status: 503 }),
    );
    const cached = cachedDelivery(delivery, { cache: memoryDeliveryCache(), origin: ORIGIN, freshSec: 0 });
    expect((await cached('/collections/tool/records')).status).toBe(429);
    expect((await cached('/collections/tool/records')).status).toBe(200);
    const stale = await cached('/collections/tool/records');
    expect([stale.status, stale.headers.get('tunasand-stale'), await stale.json()]).toEqual([200, '1', ['a']]);
    const failed = await cached('/collections/tool/records');
    expect([failed.status, failed.headers.get('tunasand-stale')]).toEqual([200, '1']);
  });

  it('対象外: 公開中以外の版・読み取りの資格・呼び出し元の If-None-Match・GET 以外は毎回呼び出し、一部の失敗の一式は保持しない', async () => {
    const ok = () => Response.json([], { headers: { etag: '"v1"' } });
    const { delivery, seen } = sequence(ok, ok, ok, ok, ok, ok, () => Response.json({}, { headers: { 'tunasand-partial': '1' } }), ok);
    const cached = cachedDelivery(delivery, { cache: memoryDeliveryCache(), origin: ORIGIN });
    await cached('/collections/article/records?perspective=latest');
    await cached('/collections/article/records?perspective=latest');
    await cached('/collections/article/records?at=2030-01-01T00:00:00.000Z');
    await cached('/collections/article/records', { headers: { authorization: 'Bearer tns_pt_x' } });
    await cached('/bundle?path=%2Fa', { headers: { 'if-none-match': '"x"' } });
    await cached('/forms/contact', { method: 'POST' });
    await cached('/bundle?path=%2Fb');
    await cached('/bundle?path=%2Fb');
    expect(seen).toEqual([null, null, null, null, '"x"', null, null, null]);
  });

  it('主体を名指す取得（エンドユーザーの代理・資格・セッション）は保持せず、ほかの人の応答を返さない', async () => {
    const { delivery } = sequence(() => Response.json({ me: 'a' }), () => Response.json({ me: 'b' }), () => Response.json({ me: 'c' }), () => Response.json({ me: 'd' }));
    const cached = cachedDelivery(delivery, { cache: memoryDeliveryCache(), origin: ORIGIN });
    expect(await (await cached('/apps/school/me/courses', { headers: { 'tunasand-end-user': 'u1' } })).json()).toEqual({ me: 'a' });
    expect(await (await cached('/apps/school/me/courses', { headers: { 'tunasand-end-user': 'u2' } })).json()).toEqual({ me: 'b' });
    expect(await (await cached('/apps/school/me/courses', { headers: { authorization: 'Bearer x' } })).json()).toEqual({ me: 'c' });
    expect(await (await cached('/apps/school/me/courses', { headers: { cookie: 's=1' } })).json()).toEqual({ me: 'd' });
  });

  it('プロジェクトごとの origin でキーを分ける', async () => {
    const cache = memoryDeliveryCache();
    const a = cachedDelivery(sequence(() => Response.json('a')).delivery, { cache, origin: ORIGIN });
    const b = cachedDelivery(sequence(() => Response.json('b')).delivery, { cache, origin: 'https://b.example' });
    expect(await (await a('/collections')).json()).toBe('a');
    expect(await (await b('/collections')).json()).toBe('b');
  });
});
