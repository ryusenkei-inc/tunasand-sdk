import { describe, expect, it } from 'vitest';
import { type Classify, recordView, viewOf } from './analytics.ts';
import type { Delivery } from './delivery/client.ts';

const classify: Classify = (path) => {
  const id = path.match(/^\/articles\/([^/]+)$/)?.[1];
  return id ? { kind: 'article', id } : { kind: 'page', id: '' };
};
const opts = { classify, timeZone: 'Asia/Tokyo' };
const html = (status = 200) => new Response('', { status, headers: { 'content-type': 'text/html; charset=utf-8' } });

/** 呼び出しを残す接続（status は返す状態） */
function deliveryOf(status = 204) {
  const calls: { path: string; method: string | undefined; headers: Headers; body: unknown }[] = [];
  const delivery: Delivery = async (path, init = {}) => {
    calls.push({ path, method: init.method, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) as unknown });
    return new Response(null, { status });
  };
  return { delivery, calls };
}

describe('viewOf', () => {
  it('閲覧: 種類・ID・パス・日付・イベント', () => {
    expect(viewOf(new Request('https://example.jp/articles/a1'), html(), opts)).toEqual({ kind: 'article', id: 'a1', path: '/articles/a1', date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as string, event: 'view' });
  });

  it('閲覧でない: GET 以外・200以外・HTML 以外・ボット', () => {
    expect(viewOf(new Request('https://example.jp/', { method: 'POST' }), html(), opts)).toBeNull();
    expect(viewOf(new Request('https://example.jp/'), html(404), opts)).toBeNull();
    expect(viewOf(new Request('https://example.jp/'), Response.json({}), opts)).toBeNull();
    expect(viewOf(new Request('https://example.jp/', { headers: { 'user-agent': 'Googlebot/2.1' } }), html(), opts)).toBeNull();
  });
});

describe('recordView', () => {
  it('content-views の公開の操作に、種類・ID・パス・日付と閲覧者の IP を送る（プロジェクトは送らない）', async () => {
    const { delivery, calls } = deliveryOf();
    const request = new Request('https://example.jp/articles/a1', { headers: { 'cf-connecting-ip': '203.0.113.7' } });
    expect(await recordView(request, html(), { ...opts, delivery })).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ path: '/apps/content-views/views:record', method: 'POST', body: { kind: 'article', id: 'a1', path: '/articles/a1', date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as string } });
    expect(Object.keys(calls[0]!.body as object)).toEqual(['kind', 'id', 'path', 'date']);
    expect(calls[0]!.headers.get('tunasand-viewer-ip')).toBe('203.0.113.7');
  });

  it('viewerIp の指定は要求のヘッダーより優先し、null は送らない', async () => {
    const { delivery, calls } = deliveryOf();
    const request = new Request('https://example.jp/', { headers: { 'cf-connecting-ip': '203.0.113.7' } });
    await recordView(request, html(), { ...opts, delivery, viewerIp: '198.51.100.1' });
    await recordView(request, html(), { ...opts, delivery, viewerIp: null });
    expect(calls.map((c) => c.headers.get('tunasand-viewer-ip'))).toEqual(['198.51.100.1', null]);
  });

  it('閲覧でなければ送らない。拒否と失敗は false', async () => {
    const { delivery, calls } = deliveryOf();
    expect(await recordView(new Request('https://example.jp/', { headers: { 'user-agent': 'Googlebot/2.1' } }), html(), { ...opts, delivery })).toBe(false);
    expect(calls).toHaveLength(0);
    expect(await recordView(new Request('https://example.jp/'), html(), { ...opts, delivery: deliveryOf(429).delivery })).toBe(false);
    expect(await recordView(new Request('https://example.jp/'), html(), { ...opts, delivery: async () => { throw new Error('down'); } })).toBe(false);
  });
});
