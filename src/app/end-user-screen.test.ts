import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectEndUserScreen, END_USER_SCREEN_NAMESPACE, type EndUserScreenConnection, EndUserScreenMountError, EndUserScreenRequestError, endUserScreenPageOf, type LoaderElement, type LoaderWindow, type MountEndUserScreenOptions, mountEndUserScreen, mountEndUserScreenPage, type ScreenWindow } from './end-user-screen.ts';
import { API_BASE } from '../internal/apiBase.ts';

const EMBED = 'https://inst1--embed.example';
const SITE = 'https://example.jp';
const SERVED = { name: 'booking', url: EMBED, screens: [{ key: 'booking', label: '予約', paths: ['/', '/slots/:id'], events: ['booking.booked'] }] };

type Listener = (e: MessageEvent) => void;

/** サイトのページ（ローダーの window と要素）と、iframe の中の画面の window */
function fakePage({ pathname = '/', served = SERVED as unknown, status = 200 } = {}) {
  const loaderListeners = { message: new Set<Listener>(), popstate: new Set<Listener>() };
  const frameListeners = new Set<Listener>();
  const opened: string[] = [];
  const pushed: string[] = [];
  const dispatched: string[] = [];
  const posted: { message: unknown; origin: string }[] = [];
  const attributes: Record<string, string> = {};
  const assigned: string[] = [];
  const location = { origin: SITE, pathname, search: '', assign: (url: string) => void assigned.push(url) };
  const frameWin = {
    postMessage(message: unknown, origin: string, transfer: MessagePort[] = []) {
      posted.push({ message, origin });
      for (const l of frameListeners) l({ origin: SITE, source: frameWin.parent, data: message, ports: transfer } as unknown as MessageEvent);
    },
    parent: { postMessage: (message: unknown) => fromFrame(message) },
    addEventListener: (_t: 'message', l: Listener) => void frameListeners.add(l),
    removeEventListener: (_t: 'message', l: Listener) => void frameListeners.delete(l),
  };
  /** 画面から親へのメッセージ（オリジンと送り元は差し替えられる） */
  const fromFrame = (data: unknown, { origin = EMBED, source = frameWin as unknown } = {}) => {
    for (const l of loaderListeners.message) l({ origin, source, data } as unknown as MessageEvent);
  };
  const iframe = { contentWindow: frameWin, style: { height: '' }, setAttribute: (n: string, v: string) => void (attributes[n] = v), remove: vi.fn() };
  const win: LoaderWindow = {
    addEventListener: (t, l) => void loaderListeners[t].add(l),
    removeEventListener: (t, l) => void loaderListeners[t].delete(l),
    open: (url) => void opened.push(url),
    location,
    history: { pushState: (_d, _u, url) => void pushed.push(url) },
  };
  const element: LoaderElement = { ownerDocument: { createElement: () => iframe as unknown as ReturnType<LoaderElement['ownerDocument']['createElement']> }, appendChild: () => undefined, dispatchEvent: (e) => (dispatched.push(e.type), true) };
  const fetcher = vi.fn(async () => new Response(JSON.stringify(served), { status }));
  const screenWin: ScreenWindow = { parent: frameWin.parent, addEventListener: frameWin.addEventListener, removeEventListener: frameWin.removeEventListener };
  return { win, element, iframe, attributes, fetcher, opened, pushed, dispatched, posted, location, assigned, fromFrame, screenWin, frameWin, popstate: () => loaderListeners.popstate.forEach((l) => l({} as MessageEvent)) };
}

const open: { close: () => void }[] = [];
afterEach(() => {
  for (const o of open.splice(0)) o.close();
});

async function mounted(page: ReturnType<typeof fakePage>, options: Partial<MountEndUserScreenOptions> = {}) {
  const screen = await mountEndUserScreen(page.element, { api: `https://p1--api.example${API_BASE}/`, namespace: 'booking', window: page.win, fetch: page.fetcher, ...options });
  open.push({ close: screen.destroy });
  const connection = await connectEndUserScreen({ window: page.screenWin, autoResize: false, timeoutMs: 1000 });
  open.push(connection);
  return { screen, connection };
}

const failureOf = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => (e instanceof EndUserScreenRequestError ? e.code : e));

describe('エンドユーザーの画面のローダー（mountEndUserScreen）', () => {
  it('読み込み先を引き、画面の表示名の title と sandbox の iframe を置くこと', async () => {
    const page = fakePage();
    const { screen, connection } = await mounted(page, { path: '/slots/42', appearance: { accent: '#AABBCC', text: 'red' }, locale: 'en' });
    expect(page.fetcher).toHaveBeenCalledWith(`https://p1--api.example${API_BASE}/end-user-screens/booking`, expect.anything());
    expect(page.attributes).toMatchObject({ src: `${EMBED}/slots/42`, title: '予約', sandbox: 'allow-scripts allow-same-origin allow-forms allow-downloads' });
    expect(screen.installation).toBe('inst1');
    expect(connection.loaderOrigin).toBe(SITE);
    expect(connection.context).toEqual({ version: 1, path: '/slots/42', locale: 'en', appearance: { accent: '#aabbcc' }, closable: false, site: SITE });
  });

  it('握手は埋め込みの部品のオリジンと置いた iframe からの hello にだけ返すこと', async () => {
    const page = fakePage();
    await mountEndUserScreen(page.element, { api: `https://p1--api.example${API_BASE}`, namespace: 'booking', window: page.win, fetch: page.fetcher });
    const hello = (nonce: string) => ({ ns: END_USER_SCREEN_NAMESPACE, v: 1, kind: 'hello', nonce });
    page.fromFrame(hello('a'.repeat(32)), { origin: 'https://evil.example' });
    page.fromFrame(hello('b'.repeat(32)), { source: {} });
    page.fromFrame(hello('c'.repeat(32)), { origin: SITE });
    expect(page.posted).toEqual([]);
    page.fromFrame(hello('d'.repeat(32)));
    expect(page.posted).toEqual([{ message: expect.objectContaining({ kind: 'init', nonce: 'd'.repeat(32) }), origin: EMBED }]);
    page.fromFrame(hello('d'.repeat(32)));
    expect(page.posted).toHaveLength(1);
  });

  it('許可しない行き先（https: と mailto: と tel: のほか、認証情報つきの URL）を開かないこと', async () => {
    const page = fakePage();
    const { connection } = await mounted(page);
    for (const url of ['javascript:alert(1)', 'http://example.jp/', 'data:text/html,x', 'https://user:pw@example.jp/', '//example.jp', 'ftp://example.jp/']) {
      expect(await failureOf(connection.open(url))).toBe('invalid');
    }
    expect(page.opened).toEqual([]);
    for (const url of ['https://example.jp/contact', 'mailto:info@example.jp', 'tel:0312345678']) expect(await connection.open(url)).toBe(true);
    expect(page.opened).toEqual(['https://example.jp/contact', 'mailto:info@example.jp', 'tel:0312345678']);
  });

  it('同じタブの移動は同じサイトの /a/ のページと、コアで引き換えた決済の画面だけであること', async () => {
    const page = fakePage();
    const { connection } = await mounted(page);
    await connection.navigate({ path: '/a/pay/checkout/p1' });
    for (const path of ['https://evil.example/', '//evil.example/a/x', '/admin', '/a/../x']) expect(await failureOf(connection.navigate({ path }))).toBe('invalid');
    page.fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ url: 'https://checkout.stripe.com/c/pay/cs_1' })));
    await connection.navigate({ pass: 'pass-1' });
    expect(page.fetcher).toHaveBeenLastCalledWith(`https://p1--api.example${API_BASE}/payment-navigations:resolve`, expect.objectContaining({ method: 'POST', body: JSON.stringify({ pass: 'pass-1' }) }));
    page.fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'not_found' } }), { status: 404 }));
    expect(await failureOf(connection.navigate({ pass: 'expired' }))).toBe('failed');
    expect(page.assigned).toEqual(['/a/pay/checkout/p1', 'https://checkout.stripe.com/c/pay/cs_1']);
  });

  it('外のページはサイトの openWindow があればそれで開くこと', async () => {
    const page = fakePage();
    const openWindow = vi.fn();
    const { connection } = await mounted(page, { openWindow });
    await connection.open('https://example.jp/');
    expect(openWindow).toHaveBeenCalledWith('https://example.jp/');
    expect(page.opened).toEqual([]);
  });

  it('サイトの close を渡したローダーだけが、文脈の closable を真にして画面の依頼で閉じること', async () => {
    const close = vi.fn();
    const closing = await mounted(fakePage(), { close });
    expect(closing.connection.context.closable).toBe(true);
    await closing.connection.dismiss();
    expect(close).toHaveBeenCalledTimes(1);
    const plain = await mounted(fakePage());
    expect(plain.connection.context.closable).toBe(false);
    expect(await failureOf(plain.connection.dismiss())).toBe('unsupported');
  });

  it('本人はサイトの identify が画面のインストールで返すトークンを渡し、特定できなければ login を呼んで login_required を返すこと', async () => {
    const page = fakePage();
    const login = vi.fn();
    let signedIn = false;
    const identify = vi.fn(async () => (signedIn ? { token: 'tok', expiresIn: 600 } : null));
    const { connection } = await mounted(page, { identify, login });
    expect(await failureOf(connection.identity())).toBe('login_required');
    expect(login).toHaveBeenCalledTimes(1);
    signedIn = true;
    expect(await connection.identity()).toEqual({ token: 'tok', expiresIn: 600 });
    expect(identify).toHaveBeenCalledWith('inst1');
  });

  it('identify のないサイトでは login_required を返すこと', async () => {
    const { connection } = await mounted(fakePage());
    expect(await failureOf(connection.identity())).toBe('login_required');
  });

  it('DOM のイベントは宣言した名前だけを置いた要素で発生させること', async () => {
    const page = fakePage();
    const { connection } = await mounted(page);
    await connection.emit('booking.booked');
    expect(await failureOf(connection.emit('click'))).toBe('invalid');
    expect(page.dispatched).toEqual(['booking.booked']);
  });

  it('高さは範囲に丸めて iframe に当てること', async () => {
    const page = fakePage();
    const { connection } = await mounted(page);
    await connection.resize(321.4);
    expect(page.iframe.style.height).toBe('321px');
    await connection.resize(1e9);
    expect(page.iframe.style.height).toBe('20000px');
  });

  it('ディープリンクの形では画面のパスをページの URL に反映し、戻る操作を画面に知らせること', async () => {
    const page = fakePage();
    const { connection } = await mounted(page, { deepLink: true });
    await connection.route('/slots/7?week=2');
    expect(page.pushed).toEqual(['/a/booking/slots/7?week=2']);
    expect(await failureOf(connection.route('//evil.example/x'))).toBe('invalid');
    const routed = new Promise((resolve) => connection.onRoute(resolve));
    page.location.pathname = '/a/booking';
    page.popstate();
    expect(await routed).toEqual({ path: '/' });
    expect(connection.context.path).toBe('/');
  });

  it('ディープリンクの形でなければページの URL を変えないこと', async () => {
    const page = fakePage();
    const { connection } = await mounted(page);
    await connection.route('/slots/7');
    expect(page.pushed).toEqual([]);
  });

  it.each<readonly [string, Parameters<typeof fakePage>[0], string]>([
    ['読み込み先が404', { status: 404 }, '/'],
    ['画面のパスに当たる画面がない', {}, '/other'],
    ['埋め込みの部品の URL が https でない', { served: { ...SERVED, url: 'http://inst1--embed.example' } }, '/'],
    ['埋め込みの部品のホスト名の形が違う', { served: { ...SERVED, url: 'https://evil.example' } }, '/'],
  ])('%s場合は not_found で置かないこと', async (_, init, path) => {
    const page = fakePage(init);
    await expect(mountEndUserScreen(page.element, { api: `https://p1--api.example${API_BASE}`, namespace: 'booking', path, window: page.win, fetch: page.fetcher })).rejects.toEqual(new EndUserScreenMountError('not_found'));
  });
});

describe('サイトのページの形（mountEndUserScreenPage）', () => {
  it.each<readonly [string, string, ReturnType<typeof endUserScreenPageOf>]>([
    ['/a/booking', '', { namespace: 'booking', path: '/' }],
    ['/a/booking/', '', { namespace: 'booking', path: '/' }],
    ['/a/booking/slots/1', '?week=2', { namespace: 'booking', path: '/slots/1?week=2' }],
    ['/a/com.example.booking/x', '', { namespace: 'com.example.booking', path: '/x' }],
    ['/a/', '', null],
    ['/a/Booking/x', '', null],
    ['/a/booking/../x', '', null],
    ['/b/booking', '', null],
  ])('%s%s の名前空間と画面のパスを読むこと', (pathname, search, expected) => {
    expect(endUserScreenPageOf({ pathname, search })).toEqual(expected);
  });

  it('ページの URL の画面を置き、パスの変更をページの URL に反映すること', async () => {
    const page = fakePage({ pathname: '/a/booking/slots/3' });
    const screen = await mountEndUserScreenPage(page.element, { api: `https://p1--api.example${API_BASE}`, window: page.win, fetch: page.fetcher });
    open.push({ close: screen.destroy });
    expect(page.attributes.src).toBe(`${EMBED}/slots/3`);
    const connection = await connectEndUserScreen({ window: page.screenWin, autoResize: false, timeoutMs: 1000 });
    open.push(connection);
    await connection.route('/');
    expect(page.pushed).toEqual(['/a/booking']);
  });
});

describe('画面の側（connectEndUserScreen）', () => {
  it('iframe の外では not_in_frame で失敗すること', async () => {
    const win = { addEventListener: () => undefined, removeEventListener: () => undefined } as unknown as { parent: unknown };
    win.parent = win;
    await expect(connectEndUserScreen({ window: win as ScreenWindow })).rejects.toEqual(new EndUserScreenMountError('not_in_frame'));
  });

  it('親の window でない送り元と、別の nonce の init を受けないこと', async () => {
    vi.useFakeTimers();
    try {
      const listeners = new Set<Listener>();
      const parent = { postMessage: vi.fn() };
      const win: ScreenWindow = { parent, addEventListener: (_t, l) => void listeners.add(l), removeEventListener: (_t, l) => void listeners.delete(l) };
      const connecting = connectEndUserScreen({ window: win, autoResize: false, timeoutMs: 1000 });
      const nonce = (parent.postMessage.mock.calls[0]![0] as { nonce: string }).nonce;
      const channel = new MessageChannel();
      const init = (n: string) => ({ ns: END_USER_SCREEN_NAMESPACE, v: 1, kind: 'init', nonce: n, context: { version: 1, path: '/', locale: null, appearance: {} } });
      for (const l of listeners) l({ origin: SITE, source: {}, data: init(nonce), ports: [channel.port2] } as unknown as MessageEvent);
      for (const l of listeners) l({ origin: SITE, source: parent, data: init('x'.repeat(32)), ports: [channel.port2] } as unknown as MessageEvent);
      const result = failureOf(connecting);
      await vi.advanceTimersByTimeAsync(1000);
      expect(await result).toEqual(new EndUserScreenMountError('timeout'));
      channel.port1.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it('依頼の返事を待つ間に閉じると failed で終えること', async () => {
    const page = fakePage();
    const { connection } = await mounted(page, { identify: () => new Promise<never>(() => undefined) });
    const pending = failureOf(connection.identity());
    (connection as EndUserScreenConnection).close();
    expect(await pending).toBe('failed');
  });
});
