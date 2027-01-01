import { describe, expect, it } from 'vitest';
import { createDeliveryClient, DeliveryError, type Delivery, valuesPath } from './client.ts';

/** 呼び出しを記録する接続（routes はパスとクエリごとの応答） */
const fake = (routes: Record<string, () => Response>) => {
  const calls: { path: string; init?: RequestInit }[] = [];
  const delivery: Delivery = async (path, init) => {
    calls.push({ path, init });
    return routes[path]?.() ?? new Response('', { status: 404 });
  };
  return { delivery, calls };
};

describe('createDeliveryClient', () => {
  it('読む版をクエリに付与し、404は undefined', async () => {
    const { delivery, calls } = fake({ '/article?limit=1&perspective=latest&at=2026-01-01T00%3A00%3A00.000Z': () => Response.json([{ id: 'a' }]) });
    const client = createDeliveryClient(delivery, { perspective: 'latest', at: '2026-01-01T00:00:00.000Z' });
    expect(await client.get('/article', { limit: '1' })).toEqual([{ id: 'a' }]);
    expect(await client.find('/writer')).toBeUndefined();
    await expect(client.get('/writer')).rejects.toBeInstanceOf(DeliveryError);
    expect(calls.map((c) => c.path)).toEqual(['/article?limit=1&perspective=latest&at=2026-01-01T00%3A00%3A00.000Z', '/writer?perspective=latest&at=2026-01-01T00%3A00%3A00.000Z', '/writer?perspective=latest&at=2026-01-01T00%3A00%3A00.000Z']);
  });

  it('一式で取得した結果を以降の取得に使用し、経路の失敗は例外', async () => {
    const results = { '/article': { status: 200, body: [{ id: 'a' }] }, '/ranking?days=7': { status: 200, body: ['a'] }, '/tool': { status: 500, body: { error: 'x' } } };
    const { delivery, calls } = fake({ '/bundle?path=%2Farticle&path=%2Franking%3Fdays%3D7&path=%2Ftool': () => Response.json({ results }, { headers: { etag: '"v1"' } }) });
    const client = createDeliveryClient(delivery);
    expect(await client.prefetch(['/article', '/ranking?days=7', '/tool'])).toEqual({ notModified: false, etag: '"v1"', stale: false, partial: false });
    expect(await client.get('/article')).toEqual([{ id: 'a' }]);
    expect(await client.get('/ranking', { days: '7' })).toEqual(['a']);
    await expect(client.get('/tool')).rejects.toMatchObject({ call: '/tool', status: 500 });
    expect(calls).toHaveLength(1);
  });

  it('公開中のファイルの本体は /files/<id>/content を読み、404は undefined、ほかの失敗は例外', async () => {
    const { delivery, calls } = fake({ '/files/f1/content': () => new Response('pdf', { headers: { 'content-type': 'application/pdf' } }), '/files/f3/content': () => new Response('', { status: 403 }) });
    const client = createDeliveryClient(delivery, { perspective: 'latest' });
    expect(await (await client.file('f1'))!.text()).toBe('pdf');
    expect(await client.file('f2')).toBeUndefined();
    await expect(client.file('f3')).rejects.toMatchObject({ status: 403 });
    expect(calls.map((c) => c.path)).toEqual(['/files/f1/content', '/files/f2/content', '/files/f3/content']);
  });

  it('1件だけのコレクションの値は /collections/<コレクション>/values を読むこと', async () => {
    const { delivery } = fake({ '/collections/site/values': () => Response.json({ name: 'a' }) });
    expect(await createDeliveryClient(delivery).get(valuesPath('site'))).toEqual({ name: 'a' });
  });

  it('ETag が一致すれば notModified', async () => {
    const { delivery, calls } = fake({ '/bundle?path=%2Farticle': () => new Response(null, { status: 304 }) });
    expect(await createDeliveryClient(delivery).prefetch(['/article'], { ifNoneMatch: '"v1"' })).toEqual({ notModified: true, etag: '"v1"', stale: false, partial: false });
    expect(new Headers(calls[0]!.init?.headers).get('if-none-match')).toBe('"v1"');
  });
});
