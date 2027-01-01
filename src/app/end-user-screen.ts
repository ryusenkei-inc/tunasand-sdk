/* 公開の SDK のエントリポイント app/end-user-screen: アプリのエンドユーザーの画面を、サイトのページに埋め込み、画面の中で動かす
   ローダー（サイトのオリジン）: mountEndUserScreen が読み込み先を引き、iframe を作り、握手、高さの追従、本人の引き渡し、
   ディープリンク、DOM のイベントと外のページを開く依頼の中継を行う。アプリのコードはサイトのオリジンで動かない
   - 握手: 埋め込みの部品のオリジンと、作った iframe の window からの hello にだけ、MessageChannel のポートの init を返す
   - 外のページ: https:、mailto:、tel: だけを、サイトの openWindow（LIFF の liff.openWindow など）か新しいタブ（noopener）で開く
   - 同じタブの移動: 同じサイトの /a/ のページと、コアが決済の口で発行した印を引き換えた決済の画面だけ（画面の iframe は最上位の遷移を持たない）
   - 閉じる: サイトの close（LIFF の liff.closeWindow など）があるときだけ、文脈の closable を真にして画面の依頼で呼ぶ
   - 本人: サイトの identify が画面のインストールのエンドユーザーの画面のトークンを返す。null は未ログインで、サイトの login を呼ぶ
   - ディープリンク: deepLink のときは、画面のパスを /a/<名前空間><画面のパス> としてページの URL に反映する
   サイトのページ: mountEndUserScreenPage が、ページの URL /a/<名前空間>/<画面のパス> から名前空間と画面のパスを読んで置く
   画面（iframe の中）: connectEndUserScreen がローダーと握手し、本人の要求、パスの変更、外のページ、DOM のイベントを依頼する
   画面を持つアプリ: screenRuntime が画面の中の実行、screenKit が画面の部品と見た目 */
import { END_USER_SCREEN_HEIGHT, END_USER_SCREEN_NAMESPACE, END_USER_SCREEN_SANDBOX, END_USER_SCREEN_VERSION, type EndUserScreenAppearance, endUserScreenAppearanceOf, type EndUserScreenContext, type EndUserScreenError, type EndUserScreenEvents, type EndUserScreenLocale, type EndUserScreenRequestKind, type EndUserScreenRequests, type EndUserScreenResults, END_USER_SCREEN_RESULT_READERS, endUserScreenContextOf, endUserScreenErrorOf, endUserScreenHostOf, isEndUserScreenMessage, isEndUserScreenOpenUrl, isEndUserScreenPagePath, isEndUserScreenPath, PAYMENT_NAVIGATION_RESOLVE_PATH } from './end-user-screen/protocol.ts';
import { BRIDGE_TIMEOUT_MS, isBridgeNonce } from './bridge/protocol.ts';
import { browserWindow } from '../internal/browserWindow.ts';
import { keyedHeaders } from '../internal/idempotency.ts';
import { isRecord } from '../internal/guards.ts';
import { GetEndUserScreenResponseShape, ResolvePaymentNavigationsResponseShape } from '../gen/workspace/shapes.gen.ts';
import type { GetEndUserScreenResponses } from '../gen/workspace/types.gen.ts';

export { END_USER_SCREEN_NAMESPACE, END_USER_SCREEN_VERSION, isEndUserScreenPagePath } from './end-user-screen/protocol.ts';
export type { EndUserScreenAppearance, EndUserScreenContext, EndUserScreenError, EndUserScreenEvents, EndUserScreenLocale } from './end-user-screen/protocol.ts';
export { type ScreenRuntimeWindow, screenRuntime } from './end-user-screen/runtime.ts';
export { END_USER_SCREEN_STYLE, END_USER_SCREEN_SUMMARY_STYLE, type ScreenKitElement, type ScreenKitWindow, screenKit } from './end-user-screen/kit.ts';

/** サイトのページの形のパスの頭（/a/<名前空間>） */
export const END_USER_SCREEN_PAGE_PREFIX = '/a/';

/** 読み込みと握手の失敗（code: not_found は画面がないか読み込み先を引けないこと、no_window は window のない文脈、not_in_frame は iframe の外、timeout は握手の時間切れ） */
export class EndUserScreenMountError extends Error {
  readonly code: 'not_found' | 'no_window' | 'not_in_frame' | 'timeout';
  constructor(code: EndUserScreenMountError['code']) {
    super(`end user screen: ${code}`);
    this.name = 'EndUserScreenMountError';
    this.code = code;
  }
}

/** 画面の依頼の失敗 */
export class EndUserScreenRequestError extends Error {
  readonly code: EndUserScreenError;
  constructor(code: EndUserScreenError) {
    super(`end user screen request failed: ${code}`);
    this.name = 'EndUserScreenRequestError';
    this.code = code;
  }
}

/** 読み込み先（GET /v0/end-user-screens/<名前空間> の応答） */
type Served = GetEndUserScreenResponses[200];

/** エンドユーザーの画面のトークン（expiresIn は期限までの秒） */
export type EndUserScreenIdentity = Readonly<{ token: string; expiresIn: number }>;

/** ローダーが使う iframe の部分 */
type FrameElement = Node & Readonly<{ contentWindow: unknown; style: { height: string }; setAttribute: (name: string, value: string) => void; remove: () => void }>;

/** ローダーが使う window の部分（テストで差し替える） */
export type LoaderWindow = Readonly<{
  addEventListener: (type: 'message' | 'popstate', listener: (e: MessageEvent) => void) => void;
  removeEventListener: (type: 'message' | 'popstate', listener: (e: MessageEvent) => void) => void;
  open: (url: string, target: string, features: string) => unknown;
  location: Readonly<{ origin: string; pathname: string; search: string; assign: (url: string) => void }>;
  history: Readonly<{ pushState: (data: unknown, unused: string, url: string) => void }>;
}>;

/** 画面を置く要素の部分 */
export type LoaderElement = Readonly<{
  ownerDocument: Readonly<{ createElement: (tag: 'iframe') => FrameElement }>;
  appendChild: (child: FrameElement) => unknown;
  dispatchEvent: (event: Event) => boolean;
}>;

/** 画面を置く設定 */
export type MountEndUserScreenOptions = Readonly<{
  /** 配信の API の基点（`https://<プロジェクトの ID>--api.tunasand.app/v0`） */
  api: string;
  /** 画面のアプリの名前空間 */
  namespace: string;
  /** 画面のパス（/a/<名前空間> からの相対、既定は `/`） */
  path?: string;
  /** 画面のパスをページの URL（/a/<名前空間><画面のパス>）に反映するか（サイトのページの形、既定は false） */
  deepLink?: boolean;
  /** 画面のインストール済みアプリ（ID）のエンドユーザーの画面のトークン。本人を特定できなければ null */
  identify?: (installation: string) => Promise<EndUserScreenIdentity | null>;
  /** 本人を特定できないときのログインの案内（LIFF の liff.login、サイトのログインのページなど） */
  login?: () => void;
  /** 外のページを開く関数（LIFF の liff.openWindow など。既定は新しいタブ） */
  openWindow?: (url: string) => void;
  /** 画面を閉じる関数（LIFF の liff.closeWindow など。ないときは画面が閉じるの操作を出さない） */
  close?: () => void;
  /** 見た目（色は `#rrggbb`。受けない値は除く） */
  appearance?: EndUserScreenAppearance;
  /** 言語（省略はサイトの言語の設定） */
  locale?: EndUserScreenLocale;
  /** テストで差し替える fetch と window */
  fetch?: typeof fetch;
  window?: LoaderWindow;
}>;

/** 置いた画面 */
export type MountedEndUserScreen = Readonly<{
  /** 画面のインストール済みアプリの ID */
  installation: string;
  /** 画面を外し、ポートを閉じる */
  destroy: () => void;
}>;

const segmentsOf = (path: string) => path.split('?')[0]!.split('/').filter(Boolean);

/** 画面のパスに当たる画面（`:<名前>` の区間は値に当たる） */
function screenOfPath(screens: Served['screens'], path: string): Served['screens'][number] | null {
  const actual = segmentsOf(path);
  return screens.find((s) => s.paths.some((p) => {
    const pattern = segmentsOf(p);
    return pattern.length === actual.length && pattern.every((seg, i) => seg.startsWith(':') || seg === actual[i]);
  })) ?? null;
}

/** 決済の画面への移動の印をコアで引き換えた URL（https だけ。引き換えられなければ null） */
async function navigationUrlOf(fetcher: typeof fetch, api: string, pass: string): Promise<string | null> {
  const res = await fetcher(`${api.replace(/\/$/, '')}${PAYMENT_NAVIGATION_RESOLVE_PATH}`, { method: 'POST', headers: keyedHeaders('POST', { accept: 'application/json', 'content-type': 'application/json' }), body: JSON.stringify({ pass }) }).catch(() => null);
  const body: unknown = res?.ok ? await res.json().catch(() => null) : null;
  return ResolvePaymentNavigationsResponseShape.is(body) && URL.parse(body.url)?.protocol === 'https:' ? body.url : null;
}

async function servedOf(fetcher: typeof fetch, api: string, namespace: string): Promise<Served> {
  const res = await fetcher(`${api.replace(/\/$/, '')}/end-user-screens/${encodeURIComponent(namespace)}`, { headers: { accept: 'application/json' } });
  const body: unknown = res.ok ? await res.json().catch(() => null) : null;
  if (!GetEndUserScreenResponseShape.is(body)) throw new EndUserScreenMountError('not_found');
  return body;
}

/** 画面のインストール済みアプリの ID（埋め込みの部品のホスト名の先頭のラベルから） */
const installationOf = (embedUrl: URL): string | null => endUserScreenHostOf(embedUrl.hostname.split('.')[0]!)?.installation ?? null;

/**
 * エンドユーザーの画面を element に置く（読み込み先を引けない、画面のパスに当たる画面がないときは EndUserScreenMountError）
 * - iframe の title は画面の表示名、高さは画面の高さに追従する
 */
export async function mountEndUserScreen(element: LoaderElement, options: MountEndUserScreenOptions): Promise<MountedEndUserScreen> {
  const win: LoaderWindow | undefined = options.window ?? browserWindow();
  if (!win) throw new EndUserScreenMountError('no_window');
  const path = options.path ?? '/';
  if (!isEndUserScreenPath(path)) throw new EndUserScreenMountError('not_found');
  const served = await servedOf(options.fetch ?? fetch, options.api, options.namespace);
  const embed = URL.parse(served.url);
  const installation = embed?.protocol === 'https:' ? installationOf(embed) : null;
  const screen = screenOfPath(served.screens, path);
  if (!embed || !installation || !screen) throw new EndUserScreenMountError('not_found');
  const origin = embed.origin;
  const events = new Set(served.screens.flatMap((s) => s.events));
  const context: EndUserScreenContext = { version: END_USER_SCREEN_VERSION, path, locale: options.locale ?? null, appearance: endUserScreenAppearanceOf(options.appearance), closable: !!options.close, site: win.location.origin };
  const fetcher = options.fetch ?? fetch;

  const iframe = element.ownerDocument.createElement('iframe');
  iframe.setAttribute('src', `${origin}${path}`);
  iframe.setAttribute('title', screen.label);
  iframe.setAttribute('sandbox', END_USER_SCREEN_SANDBOX);
  iframe.setAttribute('referrerpolicy', 'no-referrer');
  iframe.setAttribute('style', 'display:block;width:100%;border:0');
  iframe.style.height = `${END_USER_SCREEN_HEIGHT.min}px`;

  let port: MessagePort | null = null;
  let nonce: string | null = null;
  const pagePath = (p: string) => `${END_USER_SCREEN_PAGE_PREFIX}${encodeURIComponent(options.namespace)}${p === '/' ? '' : p}`;

  const handle = async (kind: string, payload: unknown): Promise<EndUserScreenResults[EndUserScreenRequestKind]> => {
    const body = isRecord(payload) ? payload : {};
    switch (kind) {
      case 'resize': {
        const { height } = body;
        if (typeof height !== 'number' || !Number.isFinite(height)) throw new EndUserScreenRequestError('invalid');
        iframe.style.height = `${Math.round(Math.min(Math.max(height, END_USER_SCREEN_HEIGHT.min), END_USER_SCREEN_HEIGHT.max))}px`;
        return null;
      }
      case 'identity': {
        const identity = options.identify ? await options.identify(installation) : null;
        if (identity) return { token: identity.token, expiresIn: identity.expiresIn };
        options.login?.();
        throw new EndUserScreenRequestError('login_required');
      }
      case 'route': {
        const next = body.path;
        if (!isEndUserScreenPath(next)) throw new EndUserScreenRequestError('invalid');
        if (options.deepLink) win.history.pushState(null, '', pagePath(next));
        return null;
      }
      case 'open': {
        const { url } = body;
        if (!isEndUserScreenOpenUrl(url)) throw new EndUserScreenRequestError('invalid');
        if (options.openWindow) options.openWindow(url);
        else win.open(url, '_blank', 'noopener,noreferrer');
        return { opened: true };
      }
      case 'event': {
        const { name } = body;
        if (typeof name !== 'string' || !events.has(name)) throw new EndUserScreenRequestError('invalid');
        element.dispatchEvent(new Event(name, { bubbles: true }));
        return null;
      }
      case 'close': {
        if (!options.close) throw new EndUserScreenRequestError('unsupported');
        options.close();
        return null;
      }
      case 'navigate': {
        const { path: page, pass } = body;
        if (isEndUserScreenPagePath(page)) {
          win.location.assign(page);
          return null;
        }
        if (typeof pass !== 'string' || !pass) throw new EndUserScreenRequestError('invalid');
        const url = await navigationUrlOf(fetcher, options.api, pass);
        if (!url) throw new EndUserScreenRequestError('failed');
        win.location.assign(url);
        return null;
      }
      default:
        throw new EndUserScreenRequestError('unsupported');
    }
  };

  const onPortMessage = (own: MessagePort, e: MessageEvent) => {
    const m: unknown = e.data;
    if (!isEndUserScreenMessage(m) || typeof m.id !== 'number' || typeof m.kind !== 'string') return;
    const reply = (body: Readonly<Record<string, unknown>>) => own.postMessage({ ns: END_USER_SCREEN_NAMESPACE, v: END_USER_SCREEN_VERSION, id: m.id, ...body });
    handle(m.kind, m.payload).then(
      (result) => reply({ ok: true, result }),
      (error: unknown) => reply({ ok: false, error: error instanceof EndUserScreenRequestError ? error.code : 'failed' }),
    );
  };

  const onMessage = (e: MessageEvent) => {
    const data: unknown = e.data;
    if (e.origin !== origin || e.source !== iframe.contentWindow || e.source == null) return;
    if (!isEndUserScreenMessage(data) || data.kind !== 'hello' || !isBridgeNonce(data.nonce) || data.nonce === nonce) return;
    port?.close();
    const channel = new MessageChannel();
    const own = channel.port1;
    port = own;
    nonce = data.nonce;
    own.onmessage = (m: MessageEvent) => onPortMessage(own, m);
    (e.source as { postMessage: (message: unknown, targetOrigin: string, transfer: MessagePort[]) => void }).postMessage({ ns: END_USER_SCREEN_NAMESPACE, v: END_USER_SCREEN_VERSION, kind: 'init', nonce, context }, origin, [channel.port2]);
  };

  const onPopState = () => {
    const { pathname, search } = win.location;
    const base = pagePath('/');
    if (!pathname.startsWith(base)) return;
    const next = `${pathname.slice(base.length) || '/'}${search}`;
    if (isEndUserScreenPath(next)) port?.postMessage({ ns: END_USER_SCREEN_NAMESPACE, v: END_USER_SCREEN_VERSION, kind: 'event', name: 'route', data: { path: next } });
  };

  win.addEventListener('message', onMessage);
  if (options.deepLink) win.addEventListener('popstate', onPopState);
  element.appendChild(iframe);
  return {
    installation,
    destroy: () => {
      win.removeEventListener('message', onMessage);
      win.removeEventListener('popstate', onPopState);
      port?.close();
      iframe.remove();
    },
  };
}

const NAMESPACE = /^[a-z][a-z0-9.-]{0,63}$/;

/** ページの URL（/a/<名前空間>/<画面のパス>）の名前空間と画面のパス（形が違えば null） */
export function endUserScreenPageOf(location: Readonly<{ pathname: string; search: string }>): Readonly<{ namespace: string; path: string }> | null {
  if (!location.pathname.startsWith(END_USER_SCREEN_PAGE_PREFIX)) return null;
  const [namespace, ...rest] = location.pathname.slice(END_USER_SCREEN_PAGE_PREFIX.length).split('/');
  const path = `/${rest.join('/')}${location.search}`;
  return namespace && NAMESPACE.test(namespace) && isEndUserScreenPath(path) ? { namespace, path } : null;
}

/**
 * サイトのページの形: ページの URL /a/<名前空間>/<画面のパス> の画面を置き、画面のパスをページの URL に反映する
 * - LIFF のエンドポイント（`https://<ホスト名>/a`）からも同じページが開く
 */
export function mountEndUserScreenPage(element: LoaderElement, options: Omit<MountEndUserScreenOptions, 'namespace' | 'path' | 'deepLink'>): Promise<MountedEndUserScreen> {
  const win: LoaderWindow | undefined = options.window ?? browserWindow();
  if (!win) return Promise.reject(new EndUserScreenMountError('no_window'));
  const page = endUserScreenPageOf(win.location);
  if (!page) return Promise.reject(new EndUserScreenMountError('not_found'));
  return mountEndUserScreen(element, { ...options, ...page, deepLink: true, window: win });
}

/** 画面の側が受ける知らせの部分 */
type ScreenMessage = Readonly<{ data: unknown; source: unknown; origin: string; ports?: readonly MessagePort[] }>;

/** 高さを測る文書の部分 */
type ScreenDocument = Readonly<{ body: object | null; documentElement: Readonly<{ getBoundingClientRect: () => Readonly<{ height: number }> }> }>;

/** 高さの変化を見る部品（ブラウザーの ResizeObserver の部分） */
type HeightObserver = new (callback: () => void) => Readonly<{ observe: (target: object) => void; disconnect: () => void }>;

/** 画面の側が使う window の部分（テストで差し替える） */
export type ScreenWindow = Readonly<{
  parent: { postMessage: (message: unknown, targetOrigin: string) => void };
  addEventListener: (type: 'message', listener: (e: ScreenMessage) => void) => void;
  removeEventListener: (type: 'message', listener: (e: ScreenMessage) => void) => void;
  document?: ScreenDocument;
}>;

/** ローダーとの接続（画面の側） */
export type EndUserScreenConnection = Readonly<{
  /** 握手で受けた文脈（パスの知らせで path を更新） */
  readonly context: EndUserScreenContext;
  /** ローダーのオリジン（サイトのオリジン） */
  loaderOrigin: string;
  /** 本人（エンドユーザーの画面のトークン）。未ログインは EndUserScreenRequestError の login_required。トークンはメモリだけに持つ */
  identity: () => Promise<EndUserScreenIdentity>;
  /** 画面のパスの変更をローダーに知らせる（個人情報と入力の途中の文をパスとクエリに載せない） */
  route: (path: string) => Promise<void>;
  /** 外のページを開く（https:、mailto:、tel: だけ） */
  open: (url: string) => Promise<boolean>;
  /** 同じタブで移る（同じサイトの /a/ のページか、決済の口が発行した印 pass の決済の画面） */
  navigate: (target: EndUserScreenRequests['navigate']) => Promise<void>;
  /** 置いた要素で DOM のイベントを発生させる（end_user_ui で宣言した名前だけ） */
  emit: (name: string) => Promise<void>;
  /** 高さを送る */
  resize: (height: number) => Promise<void>;
  /** ローダーに画面を閉じてもらう（文脈の closable が偽のローダーは EndUserScreenRequestError の unsupported） */
  dismiss: () => Promise<void>;
  /** ページの戻る、進むでのパスの変更の受け手（戻り値で解除） */
  onRoute: (listener: (data: EndUserScreenEvents['route']) => void) => () => void;
  close: () => void;
}>;

const HELLO_INTERVAL_MS = 500;
const nonceOf = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/** ローダーとつなぐ（画面の側。iframe の外と時間切れは EndUserScreenMountError、高さは既定で自動で送る） */
export function connectEndUserScreen(options: Readonly<{ timeoutMs?: number; autoResize?: boolean; window?: ScreenWindow }> = {}): Promise<EndUserScreenConnection> {
  const win: ScreenWindow | undefined = options.window ?? browserWindow();
  const parent: unknown = win?.parent;
  if (!win || parent === win) return Promise.reject(new EndUserScreenMountError('not_in_frame'));
  return new Promise((resolve, reject) => {
    const nonce = nonceOf();
    const hello = () => win.parent.postMessage({ ns: END_USER_SCREEN_NAMESPACE, v: END_USER_SCREEN_VERSION, kind: 'hello', nonce }, '*');
    const timer = setInterval(hello, HELLO_INTERVAL_MS);
    const timeout = setTimeout(() => {
      done();
      reject(new EndUserScreenMountError('timeout'));
    }, options.timeoutMs ?? BRIDGE_TIMEOUT_MS);
    const onMessage = (e: ScreenMessage) => {
      const data = e.data;
      if (e.source !== parent || !isEndUserScreenMessage(data) || data.kind !== 'init' || data.nonce !== nonce || !e.ports?.[0] || !data.context) return;
      const context = endUserScreenContextOf(data.context);
      if (!context) return;
      done();
      resolve(connectionOf(e.ports[0], context, e.origin, options.autoResize === false ? undefined : win.document));
    };
    const done = () => {
      clearInterval(timer);
      clearTimeout(timeout);
      win.removeEventListener('message', onMessage);
    };
    win.addEventListener('message', onMessage);
    hello();
  });
}

/** body の高さを送り続ける（解除の関数） */
function observeHeight(doc: ScreenDocument, send: (height: number) => void): () => void {
  const Observer = (globalThis as { ResizeObserver?: HeightObserver }).ResizeObserver;
  if (!doc.body || !Observer) return () => undefined;
  let last = -1;
  const observer = new Observer(() => {
    const height = Math.ceil(doc.documentElement.getBoundingClientRect().height);
    if (height === last) return;
    last = height;
    send(height);
  });
  observer.observe(doc.body);
  return () => observer.disconnect();
}

/** ポートの上の接続（doc は高さを自動で送る文書） */
function connectionOf(port: MessagePort, initial: EndUserScreenContext, loaderOrigin: string, doc: ScreenDocument | undefined): EndUserScreenConnection {
  let context = initial;
  let seq = 0;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
  const routeListeners = new Set<(data: EndUserScreenEvents['route']) => void>();
  port.onmessage = (e: MessageEvent) => {
    const m: unknown = e.data;
    if (!isEndUserScreenMessage(m)) return;
    if (typeof m.id === 'number') {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.ok === true) p.resolve(m.result);
      else p.reject(new EndUserScreenRequestError(endUserScreenErrorOf(m.error)));
      return;
    }
    if (m.kind !== 'event' || m.name !== 'route' || !isRecord(m.data) || !isEndUserScreenPath(m.data.path)) return;
    const data = { path: m.data.path };
    context = { ...context, path: data.path };
    for (const listener of routeListeners) listener(data);
  };
  const request = <K extends EndUserScreenRequestKind>(kind: K, payload: EndUserScreenRequests[K]): Promise<EndUserScreenResults[K]> =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      const read = END_USER_SCREEN_RESULT_READERS[kind];
      const answer = (value: unknown) => {
        const result = read(value);
        if (result === undefined) reject(new EndUserScreenRequestError('failed'));
        else resolve(result);
      };
      pending.set(id, { resolve: answer, reject });
      port.postMessage({ ns: END_USER_SCREEN_NAMESPACE, v: END_USER_SCREEN_VERSION, id, kind, payload });
    });
  const stopResize = doc ? observeHeight(doc, (height) => void request('resize', { height }).catch(() => undefined)) : () => undefined;
  return {
    get context() {
      return context;
    },
    loaderOrigin,
    identity: () => request('identity', {}),
    route: async (path) => {
      await request('route', { path });
      context = { ...context, path };
    },
    open: async (url) => (await request('open', { url })).opened,
    navigate: async (target) => void (await request('navigate', target)),
    emit: async (name) => void (await request('event', { name })),
    resize: async (height) => void (await request('resize', { height })),
    dismiss: async () => void (await request('close', {})),
    onRoute: (listener) => {
      routeListeners.add(listener);
      return () => void routeListeners.delete(listener);
    },
    close: () => {
      stopResize();
      for (const p of pending.values()) p.reject(new EndUserScreenRequestError('failed'));
      pending.clear();
      port.close();
    },
  };
}
