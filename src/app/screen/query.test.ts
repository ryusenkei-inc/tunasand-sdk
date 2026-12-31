import { hashKey, MutationObserver, QueryObserver } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DataApiError } from '../../internal/apiClient.ts';
import { BRIDGE_NAMESPACE, BRIDGE_VERSION, type BridgeContext } from '../bridge/protocol.ts';
import { type Bridge, type BridgeWindow, connectBridgePort } from '../bridge/port.ts';
import { screenElement } from './bridge.ts';
import { type ApiFetch, apiFetchOf, apiQueryOf, apiReadKey, apiWriteOf, readsStatusOf, screenQueryClient, useApiFetch, useApiRead, useApiWrite, useCan, useDisplayNames, type ScreenStatus, type Write } from './query.ts';

const context: BridgeContext = { version: 2, project: 'p', embed: { id: 'e', label: 'e' }, slot: 'page', collection: null, record: null, path: '', account: { id: 'a' }, locale: 'ja', region: { currency: 'jpy', timeZone: 'Asia/Tokyo' }, theme: { scheme: 'light', tokens: {} }, dialog: null, records: [] };

type Sent = Readonly<{ id: number; kind: string; payload: Readonly<{ method?: string; path?: string; body?: unknown }> }>;

/** ワークスペースの代わり（受けた依頼を記録し、応答は reply で返す）と、つないだ橋渡し */
async function connectedBridge() {
  const listeners = new Set<(e: MessageEvent) => void>();
  const hellos: Readonly<Record<string, unknown>>[] = [];
  const parent = { postMessage: (message: unknown) => void hellos.push(message as Record<string, unknown>) };
  const win: BridgeWindow = { parent, addEventListener: (_t, l) => void listeners.add(l), removeEventListener: (_t, l) => void listeners.delete(l) };
  const connecting = connectBridgePort({ window: win, autoResize: false });
  const channel = new MessageChannel();
  for (const l of [...listeners]) l({ origin: 'https://workspace.example.jp', source: parent, data: { ns: BRIDGE_NAMESPACE, v: BRIDGE_VERSION, kind: 'init', nonce: hellos[0]?.nonce, context }, ports: [channel.port2] } as unknown as MessageEvent);
  const bridge = await connecting;
  const received: Sent[] = [];
  channel.port1.onmessage = (e: MessageEvent<Sent>) => void received.push(e.data);
  const reply = (path: string, body: unknown, status = 200) => {
    const sent = received.findLast((m) => m.payload.path === path)!;
    channel.port1.postMessage({ ns: BRIDGE_NAMESPACE, v: BRIDGE_VERSION, id: sent.id, ok: true, result: { status, body } });
  };
  const settled = () => new Promise((resolve) => setTimeout(resolve, 10));
  const close = () => {
    bridge.close();
    channel.port1.close();
  };
  return { bridge, received, reply, settled, close };
}

describe('橋渡しの API の読み', () => {
  it('keyを変えた後に古い応答が来ても新しい値のままであること', async () => {
    const { bridge, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    const observer = new QueryObserver(client, apiQueryOf(bridge, { path: '/a' }));
    const unsubscribe = observer.subscribe(() => undefined);
    await settled();
    observer.setOptions(apiQueryOf(bridge, { path: '/b' }));
    await settled();
    reply('/b', 'b');
    await settled();
    reply('/a', 'a');
    await settled();
    expect(observer.getCurrentResult()).toMatchObject({ status: 'success', data: 'b' });
    expect(client.getQueryData(apiReadKey({ path: '/a' }))).toBeUndefined();
    unsubscribe();
    client.clear();
    close();
  });

  it('queryの並びを変えても同じkeyで、問い合わせをパスに付けて頼むこと', async () => {
    expect(hashKey(apiReadKey({ path: '/x', query: { a: '1', b: ['2', '3'] } }))).toBe(hashKey(apiReadKey({ path: '/x', query: { b: ['2', '3'], a: '1' } })));
    const { bridge, received, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    const unsubscribe = new QueryObserver(client, apiQueryOf(bridge, { path: '/x', query: { a: '1', b: ['2', '3'], c: undefined } })).subscribe(() => undefined);
    await settled();
    expect(received.map((m) => m.payload.path)).toEqual(['/x?a=1&b=2&b=3']);
    unsubscribe();
    client.clear();
    close();
  });

  it('keyがパスの区切りごとで、最後の:verbを分け、区切りの後に復号すること', () => {
    expect(apiReadKey({ path: '/apps/booking/views/a%2Fb' })).toEqual(['tunasand.api', 'apps', 'booking', 'views', 'a/b', { method: 'GET' }]);
    expect(apiReadKey({ method: 'POST', path: '/end-users:query', body: { limit: 10 } })).toEqual(['tunasand.api', 'end-users', ':query', { method: 'POST', body: { limit: 10 } }]);
  });

  it('2xx以外の応答をstatusとcodeを持つDataApiErrorにすること', async () => {
    const { bridge, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    const observer = new QueryObserver(client, apiQueryOf(bridge, { path: '/secret' }));
    const unsubscribe = observer.subscribe(() => undefined);
    await settled();
    reply('/secret', { code: 'forbidden', message: 'no' }, 403);
    await settled();
    const { error } = observer.getCurrentResult();
    expect(error).toBeInstanceOf(DataApiError);
    expect(error).toMatchObject({ status: 403, code: 'forbidden' });
    unsubscribe();
    client.clear();
    close();
  });

  it('QueryClientの既定は再試行せず、画面の焦点で読み直さないこと', async () => {
    expect(screenQueryClient().getDefaultOptions().queries).toMatchObject({ retry: false, refetchOnWindowFocus: false });
    const client = screenQueryClient();
    let calls = 0;
    const observer = new QueryObserver(client, { queryKey: ['failing'], queryFn: () => Promise.reject(new Error(`failed ${++calls}`)) });
    const failed = new Promise<Error | null>((resolve) => observer.subscribe((result) => result.isError && resolve(result.error)));
    expect((await failed)?.message).toBe('failed 1');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toBe(1);
    client.clear();
  });
});

describe('橋渡しの API の押した時の読み', () => {
  it('読んだ値が同じkeyの読みに反映され、値を返すこと', async () => {
    const { bridge, received, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    const observer = new QueryObserver(client, apiQueryOf(bridge, { path: '/apps/messaging/status' }));
    const unsubscribe = observer.subscribe(() => undefined);
    await settled();
    reply('/apps/messaging/status', 'old');
    await settled();
    expect(observer.getCurrentResult().data).toBe('old');
    const fetched = apiFetchOf(bridge, client)<string>({ path: '/apps/messaging/status' });
    await settled();
    reply('/apps/messaging/status', 'new');
    await expect(fetched).resolves.toBe('new');
    expect(observer.getCurrentResult().data).toBe('new');
    expect(received.filter((m) => m.kind === 'request')).toHaveLength(2);
    unsubscribe();
    client.clear();
    close();
  });

  it('問い合わせと本文を頼み、cachedでなければ保持した値があっても読み、cachedなら読まずに保持した値を返すこと', async () => {
    const { bridge, received, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    const fetch = apiFetchOf(bridge, client);
    const read = { method: 'POST', path: '/end-users:query', query: { limit: 2 }, body: { segment_id: 's' } } as const;
    const first = fetch<string>(read);
    await settled();
    expect(received.at(-1)?.payload).toEqual({ method: 'POST', path: '/end-users:query?limit=2', body: { segment_id: 's' } });
    reply('/end-users:query?limit=2', 'first');
    expect(await first).toBe('first');
    await expect(fetch<string>({ ...read, cached: true })).resolves.toBe('first');
    expect(received.filter((m) => m.kind === 'request')).toHaveLength(1);
    const second = fetch<string>(read);
    await settled();
    reply('/end-users:query?limit=2', 'second');
    expect(await second).toBe('second');
    expect(received.filter((m) => m.kind === 'request')).toHaveLength(2);
    client.clear();
    close();
  });

  it('2xx以外の応答をstatusとcodeを持つDataApiErrorで拒むこと', async () => {
    const { bridge, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    const fetched = apiFetchOf(bridge, client)({ path: '/secret' });
    await settled();
    reply('/secret', { code: 'forbidden', message: 'no' }, 403);
    await expect(fetched).rejects.toBeInstanceOf(DataApiError);
    await expect(fetched).rejects.toMatchObject({ status: 403, code: 'forbidden' });
    expect(client.getQueryData(apiReadKey({ path: '/secret' }))).toBeUndefined();
    client.clear();
    close();
  });

  it('画面のセッションの終わりで読みを取り消し、後の応答を捨てること', async () => {
    const { bridge, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    const fetched = apiFetchOf(bridge, client)({ path: '/slow' });
    const rejected = expect(fetched).rejects.toThrow();
    await settled();
    client.clear();
    await rejected;
    reply('/slow', 'late');
    await settled();
    expect(client.getQueryData(apiReadKey({ path: '/slow' }))).toBeUndefined();
    close();
  });

  it('同じkeyの読みが外れても、押した時の読みは値を返すこと', async () => {
    const { bridge, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    const unsubscribe = new QueryObserver(client, apiQueryOf(bridge, { path: '/apps/messaging/status' })).subscribe(() => undefined);
    await settled();
    reply('/apps/messaging/status', 'old');
    await settled();
    const fetched = apiFetchOf(bridge, client)<string>({ path: '/apps/messaging/status' });
    await settled();
    unsubscribe();
    await settled();
    reply('/apps/messaging/status', 'published');
    await expect(fetched).resolves.toBe('published');
    client.clear();
    close();
  });

  it('useApiFetchが画面のQueryClientとbridgeで読む関数を返すこと', async () => {
    const { bridge, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    let fetch: ApiFetch | undefined;
    const Button = () => {
      fetch = useApiFetch();
      return createElement('p', null, 'button');
    };
    renderToStaticMarkup(screenElement(bridge, Button, client));
    const fetched = fetch!<string>({ path: '/apps/messaging/status' });
    await settled();
    reply('/apps/messaging/status', 'published');
    await expect(fetched).resolves.toBe('published');
    expect(client.getQueryData(apiReadKey({ path: '/apps/messaging/status' }))).toBe('published');
    client.clear();
    close();
  });
});

describe('橋渡しの API の書き込み', () => {
  /** GET と POST の読みを1回ずつ読み終えた画面のセッション */
  async function readSession() {
    const session = await connectedBridge();
    const client = screenQueryClient();
    const reads = [apiQueryOf(session.bridge, { path: '/apps/booking/views/upcoming' }), apiQueryOf(session.bridge, { path: '/apps/forms/answers' }), apiQueryOf(session.bridge, { method: 'POST', path: '/end-users:count', body: {} })];
    const unsubscribes = reads.map((read) => new QueryObserver(client, read).subscribe(() => undefined));
    await session.settled();
    for (const path of ['/apps/booking/views/upcoming', '/apps/forms/answers', '/end-users:count']) session.reply(path, { ok: true });
    await session.settled();
    const readPaths = () => session.received.filter((m) => m.kind === 'request' && m.payload.method !== 'PATCH').map((m) => m.payload.path);
    const done = () => {
      for (const u of unsubscribes) u();
      client.clear();
      session.close();
    };
    return { ...session, client, readPaths, done };
  }

  it('POSTの読み取りではほかの読みを読み直さないこと', async () => {
    const { client, bridge, readPaths, settled, done } = await readSession();
    const counted = new QueryObserver(client, apiQueryOf(bridge, { method: 'POST', path: '/end-users:count', body: { segment_id: 's' } }));
    const unsubscribe = counted.subscribe(() => undefined);
    await settled();
    expect(readPaths()).toEqual(['/apps/booking/views/upcoming', '/apps/forms/answers', '/end-users:count', '/end-users:count']);
    unsubscribe();
    done();
  });

  it('成功の後にinvalidatesの区切りの前方一致の読みだけを読み直し、なければすべてを読み直すこと', async () => {
    const { client, bridge, received, reply, readPaths, settled, done } = await readSession();
    const narrow = new MutationObserver(client, apiWriteOf<Readonly<{ id: string }>, unknown>(bridge, client, { method: 'PATCH', path: ({ id }) => `/apps/booking/bookings/${id}`, body: () => ({ status: 'attended' }), invalidates: ['/apps/booking'] }));
    const writing = narrow.mutate({ id: 'b1' });
    await settled();
    expect(received.at(-1)?.payload).toEqual({ method: 'PATCH', path: '/apps/booking/bookings/b1', body: { status: 'attended' } });
    reply('/apps/booking/bookings/b1', { id: 'b1' });
    await settled();
    expect(readPaths().slice(3)).toEqual(['/apps/booking/views/upcoming']);
    reply('/apps/booking/views/upcoming', { ok: true });
    await writing;
    const all = new MutationObserver(client, apiWriteOf<void, unknown>(bridge, client, { method: 'PATCH', path: '/apps/forms/settings' }));
    const wroteAll = all.mutate();
    await settled();
    reply('/apps/forms/settings', {});
    await settled();
    expect(readPaths().slice(4).sort()).toEqual(['/apps/booking/views/upcoming', '/apps/forms/answers', '/end-users:count']);
    for (const path of ['/apps/booking/views/upcoming', '/apps/forms/answers', '/end-users:count']) reply(path, { ok: true });
    await wroteAll;
    done();
  });

  it('bodyがなければ入力を本文に送り、DELETEは本文を送らないこと', async () => {
    const { client, bridge, received, reply, settled, done } = await readSession();
    const patch = new MutationObserver(client, apiWriteOf<Readonly<{ status: string }>, unknown>(bridge, client, { method: 'PATCH', path: '/apps/forms/settings', invalidates: [] }));
    const patched = patch.mutate({ status: 'open' });
    await settled();
    expect(received.at(-1)?.payload).toEqual({ method: 'PATCH', path: '/apps/forms/settings', body: { status: 'open' } });
    reply('/apps/forms/settings', {});
    await patched;
    const remove = new MutationObserver(client, apiWriteOf<Readonly<{ id: string }>, unknown>(bridge, client, { method: 'DELETE', path: ({ id }) => `/apps/forms/answers/${id}`, invalidates: [] }));
    const removed = remove.mutate({ id: 'a1' });
    await settled();
    expect(received.at(-1)?.payload).toEqual({ method: 'DELETE', path: '/apps/forms/answers/a1' });
    reply('/apps/forms/answers/a1', null, 204);
    await removed;
    done();
  });
});

describe('書き込みのpending', () => {
  it('runを並べて流したとき、どれかが動いている間はtrueで、すべて終わるとfalseであること', async () => {
    const { bridge, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    let write: Write<Readonly<{ id: string }>, unknown> | undefined;
    const Marking = () => {
      write = useApiWrite<Readonly<{ id: string }>>({ method: 'POST', path: ({ id }) => `/apps/talent/marks/${id}`, invalidates: [] });
      return createElement('p', null, String(write.pending));
    };
    const show = () => renderToStaticMarkup(screenElement(bridge, Marking, client));
    expect(show()).toBe('<p>false</p>');
    const first = write!.run({ id: 'a' });
    const second = write!.run({ id: 'b' });
    await settled();
    expect(show()).toBe('<p>true</p>');
    reply('/apps/talent/marks/a', {});
    await first;
    expect(show()).toBe('<p>true</p>');
    reply('/apps/talent/marks/b', {});
    await second;
    expect(show()).toBe('<p>false</p>');
    client.clear();
    close();
  });

  it('並べた行の片方のrunだけが動いている間、その入力のpendingOfだけがtrueで、終わるとfalseに戻ること', async () => {
    const { bridge, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    let write: Write<Readonly<{ id: string }>, unknown> | undefined;
    const Rows = () => {
      write = useApiWrite<Readonly<{ id: string }>>({ method: 'POST', path: ({ id }) => `/apps/seo/proposals/${id}:apply`, invalidates: [] });
      return createElement('p', null, `${write.pendingOf({ id: 'a' })}:${write.pendingOf({ id: 'b' })}:${write.pending}`);
    };
    const show = () => renderToStaticMarkup(screenElement(bridge, Rows, client));
    expect(show()).toBe('<p>false:false:false</p>');
    const first = write!.run({ id: 'a' });
    await settled();
    expect(show()).toBe('<p>true:false:true</p>');
    const second = write!.run({ id: 'b' });
    await settled();
    expect(show()).toBe('<p>true:true:true</p>');
    reply('/apps/seo/proposals/a:apply', {});
    await first;
    expect(show()).toBe('<p>false:true:true</p>');
    reply('/apps/seo/proposals/b:apply', {});
    await second;
    expect(show()).toBe('<p>false:false:false</p>');
    client.clear();
    close();
  });

  it('runが失敗した後、その入力のpendingOfがfalseに戻ること', async () => {
    const { bridge, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    let write: Write<Readonly<{ id: string }>, unknown> | undefined;
    const Rows = () => {
      write = useApiWrite<Readonly<{ id: string }>>({ method: 'POST', path: ({ id }) => `/apps/seo/proposals/${id}:dismiss`, invalidates: [] });
      return createElement('p', null, `${write.pendingOf({ id: 'a' })}:${write.pendingOf({ id: 'b' })}`);
    };
    const show = () => renderToStaticMarkup(screenElement(bridge, Rows, client));
    show();
    const failed = write!.run({ id: 'a' }).catch((error: unknown) => error);
    const other = write!.run({ id: 'b' });
    await settled();
    expect(show()).toBe('<p>true:true</p>');
    reply('/apps/seo/proposals/a:dismiss', { code: 'conflict' }, 409);
    expect(await failed).toBeInstanceOf(DataApiError);
    expect(show()).toBe('<p>false:true</p>');
    reply('/apps/seo/proposals/b:dismiss', {});
    await other;
    client.clear();
    close();
  });

  it('別のuseApiWriteのrunはpendingに入らないこと', async () => {
    const { bridge, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    const writes: Write<void, unknown>[] = [];
    const Pair = () => {
      const a = useApiWrite({ method: 'POST', path: '/apps/a', invalidates: [] });
      const b = useApiWrite({ method: 'POST', path: '/apps/b', invalidates: [] });
      writes.splice(0, 2, a, b);
      return createElement('p', null, `${a.pending}:${b.pending}`);
    };
    const show = () => renderToStaticMarkup(screenElement(bridge, Pair, client));
    show();
    const running = writes[0]!.run();
    await settled();
    expect(show()).toBe('<p>true:false</p>');
    reply('/apps/a', {});
    await running;
    client.clear();
    close();
  });
});

describe('複数の読みの状態', () => {
  const of = (...statuses: readonly ScreenStatus[]) => readsStatusOf(statuses.map((status) => ({ status })));

  it('1つでも失敗ならerror、なければ1つでも読み込み中ならloading、なければreadyであること', () => {
    expect(of('ready', 'loading', 'error')).toBe('error');
    expect(of('loading', 'ready')).toBe('loading');
    expect(of('ready', 'ready')).toBe('ready');
  });

  it('読みがなければreadyであること', () => {
    expect(of()).toBe('ready');
  });
});

describe('読みの結果', () => {
  const bridge = { request: () => Promise.reject(new Error('unused')), displayNames: () => Promise.reject(new Error('unused')), can: () => Promise.reject(new Error('unused')) } as unknown as Bridge;

  it('読めた値はready、読む前はloadingであること', () => {
    const client = screenQueryClient();
    client.setQueryData(apiReadKey({ path: '/a' }), 'A');
    const Show = ({ path }: Readonly<{ path: string }>) => {
      const read = useApiRead<string>({ path });
      return createElement('p', null, `${read.status}:${read.data ?? ''}`);
    };
    expect(renderToStaticMarkup(screenElement(bridge, () => createElement(Show, { path: '/a' }), client))).toBe('<p>ready:A</p>');
    expect(renderToStaticMarkup(screenElement(bridge, () => createElement(Show, { path: '/b' }), client))).toBe('<p>loading:</p>');
  });

  it('idsを重複なく並べ、kindの既定をend_userにしたkeyで表示名を読むこと', () => {
    const client = screenQueryClient();
    client.setQueryData(['tunasand.displayNames', 'end_user', ['a', 'b']], { a: 'A', b: 'B' });
    client.setQueryData(['tunasand.displayNames', 'account', ['x']], { x: 'X' });
    const Names = ({ ids, kind }: Readonly<{ ids: string[]; kind?: 'account' }>) => {
      const names = useDisplayNames(ids, kind ? { kind } : {});
      return createElement('p', null, `${names.status}:${JSON.stringify(names.data)}`);
    };
    expect(renderToStaticMarkup(screenElement(bridge, () => createElement(Names, { ids: ['b', 'a', 'b'] }), client))).toBe('<p>ready:{&quot;a&quot;:&quot;A&quot;,&quot;b&quot;:&quot;B&quot;}</p>');
    expect(renderToStaticMarkup(screenElement(bridge, () => createElement(Names, { ids: ['x'], kind: 'account' }), client))).toBe('<p>ready:{&quot;x&quot;:&quot;X&quot;}</p>');
  });

  it('idsが空のときは表示名を読まず、loadingのままであること', () => {
    const Names = () => createElement('p', null, useDisplayNames([]).status);
    expect(renderToStaticMarkup(screenElement(bridge, Names, screenQueryClient()))).toBe('<p>loading</p>');
  });

  it('areasを並べたkeyで操作できる領域を読むこと', () => {
    const client = screenQueryClient();
    client.setQueryData(['tunasand.can', ['admin', 'settings:apps']], ['admin']);
    const Can = () => createElement('p', null, (useCan(['settings:apps', 'admin']).data ?? []).join());
    expect(renderToStaticMarkup(screenElement(bridge, Can, client))).toBe('<p>admin</p>');
  });
});
