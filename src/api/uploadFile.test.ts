import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../internal/apiClient.ts';
import { DataApiError } from '../internal/apiClient.ts';
import { UPLOAD_CONCURRENCY, UploadError, type UploadProgress, type UploadResumeStore, uploadFile, uploadKeyOf } from './uploadFile.ts';
import { FILE_SIZE_MAX } from './values.ts';
import { API_BASE } from '../internal/apiBase.ts';

/* 大きなファイルの送信: 偽のサーバー（/v0/files の分割の送信）と偽の XMLHttpRequest（署名つき URL）に対して、部分の並列、送り直し、取り消し、続きからの再開を確かめる */

type Upload = { name: string; size: number; purpose: string; received: Map<number, number>; state: 'uploading' | 'processing' | 'ready' | 'library'; polls: number };

type ServerOptions = Readonly<{ partBytes: number; relay?: boolean; failures?: Readonly<Record<number, number[]>>; holdMs?: number; hold?: Promise<void> }>;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const jsonOf = (value: unknown, status = 200) => Response.json(value, { status });

/** 分割の送信を受ける偽のサーバー（直の送り先と API の中継の両方） */
function fakeServer(options: ServerOptions) {
  const uploads = new Map<string, Upload>();
  const failures = Object.fromEntries(Object.entries(options.failures ?? {}).map(([n, statuses]) => [n, [...statuses]]));
  const calls: string[] = [];
  const opens: Record<string, unknown>[] = [];
  const puts: number[] = [];
  let active = 0;
  let maxActive = 0;
  let opened = 0;

  const targetsOf = (id: string, numbers: readonly number[]) => numbers.map((number) => ({ number, method: 'PUT', url: options.relay ? `https://api.test${API_BASE}/files/${id}/parts/${number}` : `https://storage.test/${id}/${number}`, expires_at: new Date(Date.now() + 3_600_000).toISOString() }));
  const partsOf = (u: Upload) => Math.ceil(u.size / options.partBytes);
  const fileOf = (id: string, targets: readonly number[] = []) => {
    const u = uploads.get(id)!;
    if (u.state === 'library') return { id, size: u.size, name: u.name, deleted_at: null };
    const received = [...u.received].sort(([a], [b]) => a - b).map(([number, bytes]) => ({ number, etag: `e${number}`, bytes }));
    return { id, size: u.size, name: u.name, deleted_at: null, upload: { state: u.state, purpose: u.purpose, part_bytes: options.partBytes, parts: partsOf(u), targets: targetsOf(id, targets), received } };
  };
  const notReceived = (u: Upload) => Array.from({ length: partsOf(u) }, (_, i) => i + 1).filter((n) => !u.received.has(n));

  /** 1つの部分を受ける（失敗の状態は、その番号に決めた回数だけ返す） */
  async function put(id: string, number: number, bytes: number): Promise<number> {
    puts.push(number);
    active++;
    maxActive = Math.max(maxActive, active);
    await Promise.all([wait(options.holdMs ?? 1), options.hold]);
    active--;
    const failed = failures[number]?.shift();
    if (failed) return failed;
    uploads.get(id)?.received.set(number, bytes);
    return 200;
  }

  const api: ApiClient = {
    fetch: async (path, init = {}) => {
      const method = init.method ?? 'GET';
      calls.push(`${method} ${path}`);
      const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
      if (method === 'POST' && path === `${API_BASE}/files:upload`) {
        opens.push(body);
        const id = `u${++opened}`;
        const u: Upload = { name: String(body.name), size: Number(body.size), purpose: String(body.purpose), received: new Map(), state: 'uploading', polls: 0 };
        uploads.set(id, u);
        return jsonOf(fileOf(id, notReceived(u)), 201);
      }
      const match = new RegExp(`^${API_BASE}/files/(\\w+)(?::(complete|abort)|/parts:(sign)|/parts/(\\d+))?$`).exec(path);
      const u = match && uploads.get(match[1]!);
      if (!match || !u) return jsonOf({ code: 'not_found' }, 404);
      const id = match[1]!;
      if (match[4] && method === 'PUT') {
        const status = await put(id, Number(match[4]), (init.body as Blob).size);
        return status === 200 ? jsonOf({ number: Number(match[4]), etag: `e${match[4]}` }) : jsonOf({ code: 'invalid_input' }, status);
      }
      if (match[3] === 'sign') return jsonOf(fileOf(id, (body.parts as number[] | undefined) ?? notReceived(u)));
      if (match[2] === 'abort') return (uploads.delete(id), jsonOf({ id }));
      if (match[2] === 'complete') {
        if (notReceived(u).length > 0) return jsonOf({ code: 'invalid_state' }, 409);
        u.state = 'processing';
        return jsonOf(fileOf(id));
      }
      if (u.state === 'processing' && ++u.polls >= 2) u.state = u.purpose === 'import' ? 'ready' : 'library';
      return jsonOf(fileOf(id));
    },
  };

  /** 署名つき URL への送信（偽の XMLHttpRequest が呼ぶ） */
  const direct = (url: string, bytes: number) => {
    const [, id, number] = /^https:\/\/storage\.test\/(\w+)\/(\d+)$/.exec(url)!;
    calls.push(`PUT ${url}`);
    return put(id!, Number(number), bytes);
  };

  return { api, direct, calls, opens, puts, uploads, maxActive: () => maxActive };
}

/** 偽の XMLHttpRequest（送信の進みを2回出し、サーバーの返す状態で終わる。abort は送信の途中で止める） */
function stubXhr(direct: (url: string, bytes: number) => Promise<number>) {
  class FakeXhr {
    upload: { onprogress: ((e: { loaded: number }) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    ontimeout: (() => void) | null = null;
    onabort: (() => void) | null = null;
    status = 0;
    url = '';
    aborted = false;
    open(_method: string, url: string) {
      this.url = url;
    }
    send(body: Blob) {
      this.upload.onprogress?.({ loaded: Math.floor(body.size / 2) });
      void direct(this.url, body.size).then((status) => {
        if (this.aborted) return;
        this.upload.onprogress?.({ loaded: body.size });
        this.status = status;
        this.onload?.();
      });
    }
    abort() {
      this.aborted = true;
      this.onabort?.();
    }
  }
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
}

const fileOf = (size: number, name = 'data.csv') => new File([new Uint8Array(size)], name, { type: 'text/csv', lastModified: 1_700_000_000_000 });
const memoryStore = (): UploadResumeStore & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, get: (key) => map.get(key), set: (key, id) => void map.set(key, id), delete: (key) => void map.delete(key) };
};
const FAST = { retry: { baseMs: 1 }, pollMs: 1 } as const;

afterEach(() => vi.unstubAllGlobals());

describe('uploadFile', () => {
  it('10MBまでのライブラリーのファイルは createFile の1回の要求で送る', async () => {
    const server = fakeServer({ partBytes: 4 });
    const api: ApiClient = { fetch: async (path, init) => (server.calls.push(`${init?.method} ${path}`), jsonOf({ id: 'f1' }, 201)) };
    const progress: UploadProgress[] = [];
    expect(await uploadFile(api, fileOf(FILE_SIZE_MAX), { audience: 'self', onProgress: (p) => progress.push(p) })).toEqual({ id: 'f1' });
    expect(server.calls).toEqual([`POST ${API_BASE}/files`]);
    expect(progress.at(-1)).toEqual({ bytes: FILE_SIZE_MAX, bytesTotal: FILE_SIZE_MAX, parts: 1, partsTotal: 1 });
  });

  it('10MBを超えるファイルは分割で送り、部分を3つまで並列にし、ライブラリーのファイルになるまで待つ', async () => {
    const server = fakeServer({ partBytes: 3 * 1024 * 1024, holdMs: 10 });
    stubXhr(server.direct);
    const progress: UploadProgress[] = [];
    const file = await uploadFile(server.api, fileOf(FILE_SIZE_MAX + 1), { ...FAST, onProgress: (p) => progress.push(p) });
    expect(file).toMatchObject({ id: 'u1', size: FILE_SIZE_MAX + 1 });
    expect(file).not.toHaveProperty('upload');
    expect(server.puts.toSorted()).toEqual([1, 2, 3, 4]);
    expect(server.maxActive()).toBe(UPLOAD_CONCURRENCY);
    expect(server.calls.filter((c) => c.endsWith(':complete'))).toHaveLength(1);
    expect(progress.at(-1)).toEqual({ bytes: FILE_SIZE_MAX + 1, bytesTotal: FILE_SIZE_MAX + 1, parts: 4, partsTotal: 4 });
    const bytes = progress.map((p) => p.bytes);
    expect(bytes).toEqual(bytes.toSorted((a, b) => a - b));
  });

  it('用途 import は小さなファイルでも分割で送り、アップロードの状態を持つファイルを返す', async () => {
    const server = fakeServer({ partBytes: 4 });
    stubXhr(server.direct);
    const file = await uploadFile(server.api, fileOf(10), { ...FAST, purpose: 'import' });
    expect(file.upload?.state).toBe('ready');
    expect(server.calls[0]).toBe(`POST ${API_BASE}/files:upload`);
  });

  it('ファイルの出どころ via を開くときの本文に付ける', async () => {
    const server = fakeServer({ partBytes: 4 });
    stubXhr(server.direct);
    await uploadFile(server.api, fileOf(10), { ...FAST, purpose: 'import', via: 'ai' });
    expect(server.opens).toMatchObject([{ via: 'ai', purpose: 'import' }]);
  });

  it('API の中継の送り先は ApiClient で送り、送信の進みを出せるクライアントならそれを使う', async () => {
    const server = fakeServer({ partBytes: 4, relay: true });
    const progress: UploadProgress[] = [];
    const viaProgress: string[] = [];
    const api: ApiClient = { ...server.api, fetchUpload: async (path, init, onProgress) => (viaProgress.push(path), onProgress(2), server.api.fetch(path as `${typeof API_BASE}/files/${string}`, init)) };
    await uploadFile(api, fileOf(10), { ...FAST, purpose: 'import', onProgress: (p) => progress.push(p) });
    expect(viaProgress.toSorted()).toEqual([`${API_BASE}/files/u1/parts/1`, `${API_BASE}/files/u1/parts/2`, `${API_BASE}/files/u1/parts/3`]);
    expect(progress.some((p) => p.bytes > 0 && p.parts < 3)).toBe(true);
    expect(progress.at(-1)).toMatchObject({ bytes: 10, parts: 3 });
  });

  it('失敗した部分だけを送り直し、送り先を作り直す', async () => {
    const server = fakeServer({ partBytes: 4, failures: { 2: [500, 403] } });
    stubXhr(server.direct);
    await uploadFile(server.api, fileOf(12), { ...FAST, purpose: 'import' });
    expect(server.puts.toSorted()).toEqual([1, 2, 2, 2, 3]);
    expect(server.calls.filter((c) => c.endsWith(':sign'))).toHaveLength(2);
  });

  it('送り直しの上限を超えた部分は UploadError で止め、続きのための対応を残す', async () => {
    const server = fakeServer({ partBytes: 4, failures: { 2: [500, 500, 500] } });
    stubXhr(server.direct);
    const store = memoryStore();
    const failed = await uploadFile(server.api, fileOf(12), { ...FAST, retry: { attempts: 3, baseMs: 1 }, purpose: 'import', resume: store }).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(UploadError);
    expect(failed).toMatchObject({ code: 'part_failed', status: 500, part: 2 });
    expect([...store.map.values()]).toEqual(['u1']);
  });

  it('送り直さない失敗（400）はすぐ止める', async () => {
    const server = fakeServer({ partBytes: 4, relay: true, failures: { 1: [400] } });
    const failed = await uploadFile(server.api, fileOf(12), { ...FAST, purpose: 'import' }).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(DataApiError);
    expect(server.puts.filter((n) => n === 1)).toHaveLength(1);
  });

  it('signal で取り消すと、送信を止め、届いた部分を消し、対応を消す', async () => {
    let release = () => {};
    const server = fakeServer({ partBytes: 4, hold: new Promise<void>((resolve) => (release = resolve)) });
    stubXhr(server.direct);
    const store = memoryStore();
    const controller = new AbortController();
    const running = uploadFile(server.api, fileOf(40), { ...FAST, purpose: 'import', resume: store, signal: controller.signal }).catch((e: unknown) => e);
    await vi.waitFor(() => expect(server.puts.length).toBe(UPLOAD_CONCURRENCY));
    controller.abort();
    const failed = await running;
    release();
    expect(failed).toMatchObject({ name: 'AbortError' });
    expect(server.calls).toContain(`POST ${API_BASE}/files/u1:abort`);
    expect(server.uploads.size).toBe(0);
    expect(store.map.size).toBe(0);
    expect(server.puts).toHaveLength(UPLOAD_CONCURRENCY);
  });

  it('始める前に取り消されていれば何も送らない', async () => {
    const server = fakeServer({ partBytes: 4 });
    const failed = await uploadFile(server.api, fileOf(10), { purpose: 'import', signal: AbortSignal.abort() }).catch((e: unknown) => e);
    expect(failed).toMatchObject({ name: 'AbortError' });
    expect(server.calls).toEqual([]);
  });

  it('同じファイルをもう一度送ると、届いた部分の続きから送る', async () => {
    const server = fakeServer({ partBytes: 4, failures: { 3: [400] } });
    stubXhr(server.direct);
    const store = memoryStore();
    const file = fileOf(16);
    await expect(uploadFile(server.api, file, { ...FAST, purpose: 'import', resume: store })).rejects.toBeInstanceOf(UploadError);
    expect(store.map.get(uploadKeyOf(file))).toBe('u1');
    const kept = [...server.uploads.get('u1')!.received.keys()];
    expect(kept).toEqual(expect.arrayContaining([1, 2]));
    expect(kept).not.toContain(3);

    server.puts.length = 0;
    const progress: UploadProgress[] = [];
    const done = await uploadFile(server.api, file, { ...FAST, purpose: 'import', resume: store, onProgress: (p) => progress.push(p) });
    expect(done.upload?.state).toBe('ready');
    expect(server.puts.toSorted()).toEqual([1, 2, 3, 4].filter((n) => !kept.includes(n)));
    expect(server.calls.filter((c) => c.endsWith(':upload'))).toHaveLength(1);
    expect(progress[0]).toEqual({ bytes: kept.length * 4, bytesTotal: 16, parts: kept.length, partsTotal: 4 });
    expect(store.map.size).toBe(0);
  });

  it('サーバーに残っていない対応は消して、新しく開く', async () => {
    const server = fakeServer({ partBytes: 4 });
    stubXhr(server.direct);
    const store = memoryStore();
    const file = fileOf(8);
    store.map.set(uploadKeyOf(file), 'gone');
    await uploadFile(server.api, file, { ...FAST, purpose: 'import', resume: store });
    expect(server.calls.filter((c) => c.endsWith(':upload'))).toHaveLength(1);
    expect(store.map.size).toBe(0);
  });

  it('再開のキーは名前と大きさと lastModified で決まる', () => {
    const [a, b] = [fileOf(5), fileOf(6)];
    expect(uploadKeyOf(a)).toBe(JSON.stringify(['data.csv', 5, 1_700_000_000_000]));
    expect(uploadKeyOf(a)).not.toBe(uploadKeyOf(b));
  });
});
