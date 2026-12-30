import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { brotliCompressSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { fixtureDelivery, fixtureName, relayDelivery, serveDelivery } from './dev.ts';
import { API_BASE } from '../internal/apiBase.ts';

const closers: (() => Promise<void>)[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** 記録のディレクトリ（path ごとに1件） */
function fixtures(records: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), 'tunasand-dev-'));
  dirs.push(dir);
  for (const [path, body] of Object.entries(records)) writeFileSync(join(dir, fixtureName('GET', path)), JSON.stringify({ method: 'GET', path, status: 200, headers: { 'content-type': 'application/json', etag: 'W/"1"' }, body: JSON.stringify(body) }));
  return dir;
}

/** 公開の配信 API の模擬（受けたパスと Authorization を記録） */
async function upstreamServer() {
  const seen: { method: string; path: string; auth: string | undefined }[] = [];
  const server = createServer((req, res) => {
    seen.push({ method: req.method!, path: req.url!, auth: req.headers.authorization });
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ path: req.url }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  closers.push(() => new Promise((r) => server.close(() => r())));
  return { origin: `http://127.0.0.1:${(server.address() as { port: number }).port}/demo${API_BASE}`, seen };
}

describe('記録の再生', () => {
  it('記録の応答を返却、記録にない呼び出しは失敗', async () => {
    const delivery = fixtureDelivery(fixtures({ '/collections/article/records': [{ id: 'a1' }] }));
    const res = await delivery('/collections/article/records');
    expect([res.status, res.headers.get('etag'), await res.json()]).toEqual([200, 'W/"1"', [{ id: 'a1' }]]);
    await expect(delivery('/collections/other/records')).rejects.toThrow('no delivery API fixture');
  });
});

describe('公開の配信 API への中継', () => {
  it('鍵つきでプロジェクトのパスへ中継、書き込みの操作は405で中継しない', async () => {
    const up = await upstreamServer();
    const relay = relayDelivery({ base: up.origin, apiKey: 'key' });
    expect(await (await relay('/collections/article/records?x=1')).json()).toEqual({ path: `/demo${API_BASE}/collections/article/records?x=1` });
    expect((await relay('/forms/contact', { method: 'POST', body: '{}' })).status).toBe(405);
    expect(up.seen).toEqual([{ method: 'GET', path: `/demo${API_BASE}/collections/article/records?x=1`, auth: 'Bearer key' }]);
  });

  it('読み取りの資格の Bearer: readToken があれば中継先の読み取りのトークンに、なければ鍵に', async () => {
    const up = await upstreamServer();
    const headers = { authorization: 'Bearer tns_pt_local' };
    await relayDelivery({ base: up.origin, apiKey: 'key', readToken: 'tns_ps_upstream' })('/collections/article/records?perspective=latest', { headers });
    await relayDelivery({ base: up.origin, apiKey: 'key' })('/collections/article/records?perspective=latest', { headers });
    expect(up.seen.map((s) => s.auth)).toEqual(['Bearer tns_ps_upstream', 'Bearer key']);
  });
});

describe('手元の配信 API のサーバー', () => {
  it('受けたパスを基点からのパスとして配信 API へ、失敗は502', async () => {
    const { origin, close } = await serveDelivery(fixtureDelivery(fixtures({ '/collections/article/records': [] })));
    closers.push(close);
    expect(await (await fetch(`${origin}/collections/article/records`)).json()).toEqual([]);
    expect((await fetch(`${origin}/collections/none/records`)).status).toBe(502);
  });

  it('中継先の br の応答: 展開済みの本文を、圧縮と長さの見出しなしで返す', async () => {
    const body = brotliCompressSync(JSON.stringify([{ id: 'a1' }]));
    const up = createServer((_req, res) => res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'br', 'content-length': String(body.length) }).end(body));
    await new Promise<void>((r) => up.listen(0, '127.0.0.1', r));
    closers.push(() => new Promise((r) => up.close(() => r())));
    const { origin, close } = await serveDelivery(relayDelivery({ base: `http://127.0.0.1:${(up.address() as { port: number }).port}/demo${API_BASE}`, apiKey: 'key' }));
    closers.push(close);
    const res = await fetch(`${origin}/collections/article/records`);
    expect([res.headers.get('content-encoding'), await res.json()]).toEqual([null, [{ id: 'a1' }]]);
  });
});
