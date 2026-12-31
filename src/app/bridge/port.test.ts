import { describe, expect, it } from 'vitest';
import { BRIDGE_NAMESPACE, BRIDGE_VERSION, type BridgeContext } from './protocol.ts';
import { type BridgeWindow, BridgeConnectError, connectBridgePort, type PortBridge } from './port.ts';

const HOST = 'https://workspace.example.jp';
const contextOf = (screen: string): BridgeContext => ({ version: 2, project: 'p', embed: { id: screen, label: screen }, slot: 'record.panel', collection: 'c', record: null, path: '', account: { id: 'a' }, locale: 'ja', region: { currency: 'jpy', timeZone: 'Asia/Tokyo' }, theme: { scheme: 'light', tokens: {} }, dialog: null, records: [], remote: { screen, formats: ['remote-dom-1'], images: [] } });

/** iframe の window と、ワークスペースの代わり（hello を記録し、init を送る） */
function fakeParent() {
  const listeners = new Set<(e: MessageEvent) => void>();
  const hellos: Readonly<Record<string, unknown>>[] = [];
  const parent = { postMessage: (message: unknown) => void hellos.push(message as Record<string, unknown>) };
  const win: BridgeWindow = { parent, addEventListener: (_t, l) => void listeners.add(l), removeEventListener: (_t, l) => void listeners.delete(l) };
  const init = (screen: string, nonce = hellos[0]?.nonce, version = BRIDGE_VERSION) => {
    const channel = new MessageChannel();
    for (const l of [...listeners]) l({ origin: HOST, source: parent, data: { ns: BRIDGE_NAMESPACE, v: version, kind: 'init', nonce, context: contextOf(screen) }, ports: [channel.port2] } as unknown as MessageEvent);
    return channel.port1;
  };
  return { win, hellos, init, listening: () => listeners.size };
}

describe('橋渡しの画面のセッション（connectBridgePort の onSession）', () => {
  it('hello に sessions を付け、最初の init で解決し、同じ nonce の次の init を onSession に渡すこと', async () => {
    const host = fakeParent();
    const sessions: PortBridge[] = [];
    const connecting = connectBridgePort({ window: host.win, autoResize: false }, (b) => sessions.push(b));
    expect(host.hellos[0]).toMatchObject({ kind: 'hello', sessions: true });
    const ports = [host.init('record.panel:a')];
    const first = await connecting;
    ports.push(host.init('record.panel:b'), host.init('record.panel:c', 'other-nonce-0000000'));
    expect(first.context.remote?.screen).toBe('record.panel:a');
    expect(sessions.map((s) => s.context.remote?.screen)).toEqual(['record.panel:b']);
    for (const b of [first, ...sessions]) b.close();
    for (const p of ports) p.close();
  });

  it('onSession のない握手は sessions を付けず、最初の init の後は受けないこと', async () => {
    const host = fakeParent();
    const connecting = connectBridgePort({ window: host.win, autoResize: false });
    expect(host.hellos[0]).not.toHaveProperty('sessions');
    const port = host.init('page:a');
    (await connecting).close();
    expect(host.listening()).toBe(0);
    port.close();
  });
});

describe('規約の版', () => {
  it('v1 の host の init を、版が合わないという理由の BridgeConnectError で断ること', async () => {
    const host = fakeParent();
    const connecting = connectBridgePort({ window: host.win, autoResize: false });
    const port = host.init('page:a', undefined, 1);
    await expect(connecting).rejects.toThrow(BridgeConnectError);
    await expect(connecting).rejects.toThrow('unsupported bridge version: host 1, sdk 2');
    expect(host.listening()).toBe(0);
    port.close();
  });
});

describe('編集の画面の状態と操作', () => {
  it('知らせ values の record を持ち、record のない知らせで null に戻し、recordEdit の済んだかを返すこと', async () => {
    const host = fakeParent();
    const connecting = connectBridgePort({ window: host.win, autoResize: false });
    const port = host.init('record.edit:publish');
    const bridge = await connecting;
    const record = { state: 'saved', managed: true, actions: ['publish'], live: null, published: false, hasDraft: false, scheduled: false, others: false, canPublish: true, canPublishNow: true, submitter: false, publishedAt: '' } as const;
    const received = new Promise<void>((resolve) => bridge.on('values', () => resolve()));
    port.postMessage({ ns: BRIDGE_NAMESPACE, v: 2, kind: 'event', name: 'values', data: { values: { title: 'a' }, record } });
    await received;
    expect(bridge.record).toEqual(record);
    const cleared = new Promise<void>((resolve) => bridge.on('values', () => resolve()));
    port.postMessage({ ns: BRIDGE_NAMESPACE, v: 2, kind: 'event', name: 'values', data: { values: { title: 'b' } } });
    await cleared;
    expect(bridge.record).toBeNull();
    port.onmessage = (e: MessageEvent<{ id: number; kind: string; payload: unknown }>) => {
      expect(e.data).toMatchObject({ kind: 'recordEdit', payload: { action: 'reject', note: '直す' } });
      port.postMessage({ ns: BRIDGE_NAMESPACE, v: 2, id: e.data.id, ok: true, result: { done: true } });
    };
    expect(await bridge.recordEdit('reject', { note: '直す' })).toBe(true);
    bridge.close();
    port.close();
  });
});

describe('依頼の取り消し（signal）', () => {
  const connected = async () => {
    const host = fakeParent();
    const connecting = connectBridgePort({ window: host.win, autoResize: false });
    const port = host.init('page:a');
    const bridge = await connecting;
    const received: { id: number; kind: string; payload: Record<string, unknown> }[] = [];
    port.onmessage = (e: MessageEvent<(typeof received)[number]>) => void received.push(e.data);
    const reply = (id: number, result: unknown) => port.postMessage({ ns: BRIDGE_NAMESPACE, v: BRIDGE_VERSION, id, ok: true, result });
    const settled = () => new Promise((resolve) => setTimeout(resolve, 10));
    return { bridge, port, received, reply, settled };
  };

  it('取り消すと依頼がAbortErrorで拒まれ、後の応答を捨てること', async () => {
    const { bridge, port, received, reply, settled } = await connected();
    const controller = new AbortController();
    const aborted = bridge.request({ method: 'GET', path: '/api/a', signal: controller.signal });
    await settled();
    controller.abort();
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
    const next = bridge.request({ method: 'GET', path: '/api/b' });
    await settled();
    reply(received[0]!.id, { status: 200, body: 'old' });
    reply(received[1]!.id, { status: 200, body: 'new' });
    expect(await next).toEqual({ status: 200, body: 'new' });
    bridge.close();
    port.close();
  });

  it('取り消し済みのsignalでは送らないこと', async () => {
    const { bridge, port, received, reply, settled } = await connected();
    const controller = new AbortController();
    controller.abort(new Error('stop'));
    await expect(bridge.can(['admin'], { signal: controller.signal })).rejects.toThrow('stop');
    await expect(bridge.displayNames(['u1'], { signal: controller.signal })).rejects.toThrow('stop');
    const next = bridge.can(['admin']);
    await settled();
    expect(received.map((m) => m.kind)).toEqual(['can']);
    reply(received[0]!.id, { allowed: ['admin'] });
    expect(await next).toEqual(['admin']);
    bridge.close();
    port.close();
  });

  it('signalを規約の本文に入れないこと', async () => {
    const { bridge, port, received, reply, settled } = await connected();
    const { signal } = new AbortController();
    const requests = [bridge.request({ method: 'POST', path: '/api/a', body: { x: 1 }, signal }), bridge.displayNames(['u1'], { kind: 'account', signal }), bridge.can(['admin'], { signal })];
    await settled();
    expect(received.map((m) => [m.kind, m.payload])).toEqual([
      ['request', { method: 'POST', path: '/api/a', body: { x: 1 } }],
      ['displayNames', { ids: ['u1'], kind: 'account' }],
      ['can', { areas: ['admin'] }],
    ]);
    reply(received[0]!.id, { status: 200, body: null });
    reply(received[1]!.id, { names: {} });
    reply(received[2]!.id, { allowed: [] });
    await Promise.all(requests);
    bridge.close();
    port.close();
  });
});
