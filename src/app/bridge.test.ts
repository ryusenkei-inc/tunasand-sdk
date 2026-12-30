import { describe, expect, it } from 'vitest';
import { BRIDGE_NAMESPACE, type BridgeContext, BridgeConnectError, BridgeRequestError, type BridgeWindow, connectBridge } from './bridge.ts';

const HOST = 'https://workspace.example.jp';
const context: BridgeContext = { version: 2, project: 'p', embed: { id: 'e1', label: '進捗' }, slot: 'page', collection: null, record: null, path: '', account: { id: 'a' }, locale: 'ja', region: { currency: 'jpy', timeZone: 'Asia/Tokyo' }, theme: { scheme: 'light', tokens: { accent: '#4f46e5' } }, dialog: null, records: [] };

/** iframe の window と、ワークスペースの代わり（hello に init を返し、ポートの依頼に handle で返す） */
function fakeHost(handle: (kind: string, payload: unknown) => { ok: boolean; result?: unknown; error?: string }, { origin = HOST, reply = true, stale = false, values = undefined as unknown } = {}) {
  let listener: ((e: MessageEvent) => void) | null = null;
  let hostPort: MessagePort | null = null;
  const hellos: unknown[] = [];
  const parent = {
    postMessage(message: unknown) {
      hellos.push(message);
      if (!reply) return;
      const nonce = (message as { nonce?: unknown }).nonce;
      if (stale) {
        // 前の接続の試み（別の nonce）への init が遅れて届く。その相手のポートはすぐ閉じる
        const old = new MessageChannel();
        queueMicrotask(() => listener?.({ origin, source: parent, data: { ns: BRIDGE_NAMESPACE, v: 2, kind: 'init', nonce: 'stale', context }, ports: [old.port2] } as unknown as MessageEvent));
        old.port1.close();
      }
      const channel = new MessageChannel();
      hostPort?.close();
      hostPort = channel.port1;
      hostPort.onmessage = (e) => {
        const m = e.data as { id: number; kind: string; payload: unknown };
        hostPort!.postMessage({ ns: BRIDGE_NAMESPACE, v: 2, id: m.id, ...handle(m.kind, m.payload) });
      };
      // ワークスペースと同じく、init の直後（SDK が受け手を登録する前）に値を知らせる
      if (values !== undefined) hostPort.postMessage({ ns: BRIDGE_NAMESPACE, v: 2, kind: 'event', name: 'values', data: { values } });
      queueMicrotask(() => listener?.({ origin, source: parent, data: { ns: BRIDGE_NAMESPACE, v: 2, kind: 'init', nonce, context }, ports: [channel.port2] } as unknown as MessageEvent));
    },
  };
  const win: BridgeWindow = {
    parent,
    addEventListener: (_t, l) => {
      listener = l;
    },
    removeEventListener: () => {
      listener = null;
    },
  };
  return { win, hellos, emit: (name: string, data: unknown) => hostPort!.postMessage({ ns: BRIDGE_NAMESPACE, v: 2, kind: 'event', name, data }), close: () => hostPort?.close() };
}

describe('橋渡しの SDK（connectBridge）', () => {
  it('握手: hello を送り、init の文脈とワークスペースのオリジンを受ける', async () => {
    const host = fakeHost(() => ({ ok: true, result: null }));
    const bridge = await connectBridge({ window: host.win, autoResize: false });
    expect(host.hellos[0]).toEqual({ ns: BRIDGE_NAMESPACE, v: 2, kind: 'hello', nonce: expect.stringMatching(/^[0-9a-f]{32}$/) });
    expect(bridge.context).toEqual(context);
    expect(bridge.hostOrigin).toBe(HOST);
    bridge.close();
    host.close();
  });

  it('依頼の返事を結び、失敗は BridgeRequestError の理由で返す', async () => {
    const host = fakeHost((kind, payload) => {
      if (kind === 'confirm') return { ok: true, result: { confirmed: (payload as { danger: boolean }).danger } };
      if (kind === 'toast') return { ok: false, error: 'rate_limited' };
      if (kind === 'openDialog') return { ok: true, result: { result: { echo: (payload as { data: unknown }).data } } };
      if (kind === 'closeDialog') return { ok: false, error: 'forbidden' };
      if (kind === 'sessionToken') return { ok: true, result: { token: 'h.p.s' } };
      if (kind === 'upload') {
        const u = payload as { file: unknown; name: string; audience: string };
        return u.file instanceof Blob ? { ok: true, result: { id: 'f_1', name: `${u.audience}:${u.name}` } } : { ok: false, error: 'invalid' };
      }
      if (kind === 'can') return { ok: true, result: { allowed: (payload as { areas: string[] }).areas.filter((a) => a !== 'admin') } };
      if (kind === 'request') return { ok: true, result: { status: 200, body: payload } };
      if (kind === 'authorizeConnection') return (payload as { channel_kinds: string[] }).channel_kinds.length ? { ok: true, result: null } : { ok: false, error: 'invalid' };
      if (kind === 'displayNames') return { ok: true, result: { names: Object.fromEntries((payload as { ids: string[] }).ids.map((id) => [id, `名前 ${id}`])) } };
      return { ok: true, result: null };
    });
    const bridge = await connectBridge({ window: host.win, autoResize: false });
    expect(await bridge.confirm('消しますか', { danger: true })).toBe(true);
    await expect(bridge.toast('x')).rejects.toEqual(new BridgeRequestError('rate_limited'));
    expect(await bridge.openDialog({ path: 'pick', data: 1 })).toEqual({ echo: 1 });
    await expect(bridge.closeDialog('x')).rejects.toEqual(new BridgeRequestError('forbidden'));
    expect(await bridge.displayNames(['end-user-1'])).toEqual({ 'end-user-1': '名前 end-user-1' });
    expect(await bridge.sessionToken()).toBe('h.p.s');
    expect(await bridge.can(['admin', 'settings:apps'])).toEqual(['settings:apps']);
    expect(await bridge.upload(new File(['x'], 'menu.png', { type: 'image/png' }), { audience: 'public' })).toEqual({ id: 'f_1', name: 'public:menu.png' });
    expect(await bridge.upload(new Blob(['x']), { audience: 'self', name: 'a.png' })).toEqual({ id: 'f_1', name: 'self:a.png' });
    expect(await bridge.request({ method: 'GET', path: '/api/collections/course/records' })).toEqual({ status: 200, body: { method: 'GET', path: '/api/collections/course/records' } });
    await bridge.authorizeConnection('google.search', ['search_site']);
    await expect(bridge.authorizeConnection('google.search')).rejects.toEqual(new BridgeRequestError('invalid'));
    await bridge.history('students/3');
    expect(bridge.context.path).toBe('students/3');
    bridge.close();
    host.close();
  });

  it('hello に試みの nonce を付け、同じ nonce の init だけを採る（別の試みの遅れた init のポートを採らず、依頼が届く）', async () => {
    const host = fakeHost(() => ({ ok: true, result: { confirmed: true } }), { stale: true });
    const bridge = await connectBridge({ window: host.win, autoResize: false });
    const nonce = (host.hellos[0] as { nonce?: unknown }).nonce;
    expect(typeof nonce).toBe('string');
    expect((nonce as string).length).toBeGreaterThanOrEqual(16);
    expect(await bridge.confirm('x')).toBe(true);
    bridge.close();
    host.close();
  });

  it('知らせで文脈を更新し、受け手に渡す', async () => {
    const host = fakeHost(() => ({ ok: true, result: null }));
    const bridge = await connectBridge({ window: host.win, autoResize: false });
    const route = new Promise((resolve) => bridge.on('route', resolve));
    host.emit('route', { path: 'a/b' });
    expect(await route).toEqual({ path: 'a/b' });
    expect(bridge.context.path).toBe('a/b');
    bridge.close();
    host.close();
  });

  it('受け手の登録の前に届いた値を values で読め、後の値で置き換わること', async () => {
    const host = fakeHost(() => ({ ok: true, result: { confirmed: true } }), { values: { title: '最初' } });
    const bridge = await connectBridge({ window: host.win, autoResize: false });
    // ポートの順は保たれる: 依頼の返事が届いた時点で、先に送られた知らせも届いている
    await bridge.confirm('x');
    expect(bridge.values).toEqual({ title: '最初' });
    const received = new Promise((resolve) => bridge.on('values', resolve));
    host.emit('values', { values: { title: '次' } });
    expect(await received).toEqual({ values: { title: '次' } });
    expect(bridge.values).toEqual({ title: '次' });
    bridge.close();
    host.close();
  });

  it('値の知らせを受ける前の values は null であること', async () => {
    const host = fakeHost(() => ({ ok: true, result: { confirmed: true } }));
    const bridge = await connectBridge({ window: host.win, autoResize: false });
    await bridge.confirm('x');
    expect(bridge.values).toBeNull();
    bridge.close();
    host.close();
  });

  it('期待しないオリジンの init は受けず時間切れ、iframe の外は失敗', async () => {
    const host = fakeHost(() => ({ ok: true, result: null }), { origin: 'https://evil.example.com' });
    await expect(connectBridge({ window: host.win, expectedOrigins: [HOST], timeoutMs: 50, autoResize: false })).rejects.toBeInstanceOf(BridgeConnectError);
    host.close();
    const top = { addEventListener: () => undefined, removeEventListener: () => undefined } as unknown as { parent: unknown };
    top.parent = top;
    await expect(connectBridge({ window: top as unknown as BridgeWindow })).rejects.toBeInstanceOf(BridgeConnectError);
  });
});
