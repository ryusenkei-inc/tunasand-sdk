import { describe, expect, it } from 'vitest';
import { BUFFERED_MAX, isStorable, withLength } from './response.ts';

const STORED = { 'cache-control': 'public, s-maxage=60' };

describe('長さの宣言', () => {
  it.each<readonly [string, string, ResponseInit, boolean]>([
    ['s-maxage', 'GET', { headers: STORED }, true],
    ['大文字', 'GET', { headers: { 'cache-control': 'Public, S-MaxAge=60' } }, true],
    ['s-maxage なし', 'GET', { headers: { 'cache-control': 'public, max-age=60' } }, false],
    ['ヘッダーなし', 'GET', {}, false],
    ['s-maxage が0', 'GET', { headers: { 'cache-control': 's-maxage=0' } }, false],
    ['s-maxage が負', 'GET', { headers: { 'cache-control': 's-maxage=-1' } }, false],
    ['x-s-maxage', 'GET', { headers: { 'cache-control': 'x-s-maxage=60' } }, false],
    ...['no-store', 'no-cache', 'private', 'private="x"', 'NO-STORE'].map((d) => [d, 'GET', { headers: { 'cache-control': `s-maxage=60, ${d}` } }, false] as const),
    ['Set-Cookie', 'GET', { headers: { ...STORED, 'set-cookie': 'a=1' } }, false],
    ['見つからない応答（404）', 'GET', { status: 404, headers: STORED }, true],
    ['保存しない状態（500）', 'GET', { status: 500, headers: STORED }, false],
    ['GET でない', 'POST', { headers: STORED }, false],
    ['HEAD', 'HEAD', { headers: STORED }, false],
  ])('%s', async (_, method, init, storable) => {
    expect(isStorable(method, new Response('x', init))).toBe(storable);
    const response = await withLength(method, new Response(new Blob(['日', '本']).stream(), init));
    expect(response.headers.get('content-length')).toBe(storable ? '6' : null);
    expect([response.status, await response.text()]).toEqual([init.status ?? 200, '日本']);
  });

  it('上限を超えるものは、欠けずに流したまま渡す', async () => {
    const chunks = ['aa', 'bb', 'cc', 'dd'];
    const stream = () => new ReadableStream({ pull(c) {
      const next = given.shift();
      if (next) c.enqueue(new TextEncoder().encode(next));
      else c.close();
    } }, { highWaterMark: 0 });
    let given = [...chunks];
    const whole = await withLength('GET', new Response(stream(), { headers: STORED }), 8);
    expect(whole.headers.get('content-length')).toBe('8');
    given = [...chunks];
    const streamed = await withLength('GET', new Response(stream(), { headers: STORED }), 5);
    expect(given).toEqual(['dd']);
    expect(streamed.headers.get('content-length')).toBeNull();
    expect(await streamed.text()).toBe('aabbccdd');
    let cancelled: unknown;
    const endless = new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(4)), cancel: (r) => { cancelled = r; } });
    await (await withLength('GET', new Response(endless, { headers: STORED }), 5)).body!.cancel('stop');
    expect(cancelled).toBe('stop');
    expect(BUFFERED_MAX).toBeLessThanOrEqual(25_000_000);
  });

  it('宣言のあるもの、本文のないものは、そのまま渡す。本文の失敗を隠さない', async () => {
    const declared = new Response('abc', { headers: { ...STORED, 'content-length': '3' } });
    expect(await withLength('GET', declared)).toBe(declared);
    const empty = new Response(null, { headers: STORED });
    expect(await withLength('GET', empty)).toBe(empty);
    const broken = new ReadableStream({ pull: () => { throw new Error('broken'); } });
    await expect(withLength('GET', new Response(broken, { headers: STORED }))).rejects.toThrow('broken');
  });
});
