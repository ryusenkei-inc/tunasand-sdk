/* 橋渡しの SDK の握手とポートの上の依頼（公開の入口は bridge.ts と remote.ts） */
import { BRIDGE_NAMESPACE, BRIDGE_THEME_TOKENS, BRIDGE_TIMEOUT_MS, BRIDGE_THEME_VAR_PREFIX, BRIDGE_VERSION, type BridgeApiMethod, type BridgeCanArea, type BridgeContext, type BridgeDisplayNameKind, type BridgeDownloadBody, type BridgeDownloadFile, type BridgeDownloadType, type BridgeError, type BridgeEventName, type BridgeFileAudience, type BridgeRecordEdit, type BridgeRecordEditAction, type BridgeEvents, type BridgeRequestKind, type BridgeRequests, type BridgeResults, type BridgeTarget, type BridgeTheme, type BridgeToastTone, isBridgeMessage } from './protocol.ts';
import { BRIDGE_RESULT_READERS, type BridgeEvent, bridgeContextOf, bridgeErrorOf, bridgeEventOf } from './received.ts';
import { browserWindow } from '../../internal/browserWindow.ts';

/** 依頼の失敗（code は理由） */
export class BridgeRequestError extends Error {
  readonly code: BridgeError;
  constructor(code: BridgeError) {
    super(`bridge request failed: ${code}`);
    this.name = 'BridgeRequestError';
    this.code = code;
  }
}

/** 握手の失敗（iframe の外、時間切れ、規約の版が合わない host） */
export class BridgeConnectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BridgeConnectError';
  }
}

/** 橋渡しの SDK が使う window の部分（テストで差し替える） */
export type BridgeWindow = Readonly<{
  parent: { postMessage: (message: unknown, targetOrigin: string) => void };
  addEventListener: (collection: 'message', listener: (e: MessageEvent) => void) => void;
  removeEventListener: (collection: 'message', listener: (e: MessageEvent) => void) => void;
  document?: Document;
}>;

/** 握手の設定 */
export type BridgeOptions = Readonly<{
  /** 受けるワークスペースのオリジン（省くと window.parent ならどのオリジンでも受ける） */
  expectedOrigins?: readonly string[];
  /** 握手の待ち時間（ミリ秒、既定は10秒） */
  timeoutMs?: number;
  /** 高さを自動で送るか（既定は true） */
  autoResize?: boolean;
  /** テストで差し替える window */
  window?: BridgeWindow;
}>;

/** ワークスペースとの橋渡し */
export type Bridge = Readonly<{
  /** 今の文脈（取り直しと見た目とパスの知らせで更新） */
  readonly context: BridgeContext;
  /** ワークスペースのオリジン */
  hostOrigin: string;
  /** 最後に受けた編集中のレコードの値（知らせ values。record.panel、record.field、record.editor だけ、受ける前は null。受け手の登録の前に届いた値も残る） */
  readonly values: Readonly<Record<string, unknown>> | null;
  /** 最後に受けた編集中のレコードの状態（知らせ values の record。record.edit とその項目の入力と record.editor だけ、受ける前は null） */
  readonly record: BridgeRecordEdit | null;
  /** 知らせの受け手（戻り値で解除） */
  on: <E extends BridgeEventName>(name: E, listener: (data: BridgeEvents[E]) => void) => () => void;
  /** ワークスペースの中の遷移 */
  navigate: (to: BridgeTarget) => Promise<void>;
  /** メニューのページの中の遷移をワークスペースの URL に写す（先頭の / なしのパス、クエリは可） */
  history: (path: string) => Promise<void>;
  /** 知らせ（ワークスペースのトースト、頭にアプリ名、回数の上限あり） */
  toast: (text: string, tone?: BridgeToastTone) => Promise<void>;
  /** 確認のダイアログ（ワークスペースが描く。label の既定はアプリ名、danger は削除などの取り返せない操作） */
  confirm: (description: string, options?: Readonly<{ danger?: boolean; label?: string; confirmLabel?: string }>) => Promise<boolean>;
  /** 外のページを新しいタブで開く（ワークスペースが行き先を出して確認する） */
  open: (url: string) => Promise<boolean>;
  /** ファイルを保存させる（ワークスペースが保存の操作をする。名前は isBridgeFileName、中身は文字か base64 のバイト列で BRIDGE_DOWNLOAD_LIMIT まで。{ file } はライブラリーのファイルの ID で、大きなファイルもこれで保存する） */
  download: (file: (Readonly<{ name: string; mediaType: BridgeDownloadType }> & BridgeDownloadBody) | BridgeDownloadFile) => Promise<void>;
  /** 文字をクリップボードに写す（ワークスペースが写して知らせる。BRIDGE_COPY_MAX の文字まで） */
  copy: (text: string) => Promise<void>;
  /** ファイルを渡し、作ったファイルの ID と名前を受ける（name の既定は File の名前。マニフェストに file.create の能力が要る） */
  upload: (file: Blob, options: Readonly<{ audience: BridgeFileAudience; name?: string }>) => Promise<Readonly<{ id: string; name: string }>>;
  /** 編集中のレコードの値の変更（record.panel、record.field、record.editor だけ、反映した項目の key を返す） */
  setValues: (values: Readonly<Record<string, unknown>>) => Promise<readonly string[]>;
  /** 編集の画面の操作（スロット record.edit だけ。note は reject と unpublish、snapshot は load、published は setPublished の値。済んだら true） */
  recordEdit: (action: BridgeRecordEditAction, options?: Readonly<{ note?: string; snapshot?: Readonly<Record<string, unknown>>; published?: boolean }>) => Promise<boolean>;
  /** 同じ登録の画面をダイアログで開き、閉じたときの値を返す（人が閉じたら null、ダイアログの中からは開けない） */
  openDialog: (options?: Readonly<{ path?: string; data?: unknown }>) => Promise<unknown>;
  /** ダイアログを閉じて開いた側へ値を返す（ダイアログの中だけ、開いた側の値は context.dialog.data） */
  closeDialog: (result?: unknown) => Promise<void>;
  /** ほかのアプリの公開のダイアログを開き、閉じたときの値を返す（人が閉じたら null） */
  openAppDialog: (dialog: Readonly<{ app: string; key: string; data?: unknown }>) => Promise<unknown>;
  /**
   * ID（100件まで）の表示名。kind の既定は end_user
   * - end_user: 見ている人の権限とアプリの能力（`@end_users` の `read_display_name`）が許す分だけ返り、許されなければ空
   * - account: 見ている人が読めるアカウントだけ
   */
  displayNames: (ids: readonly string[], options?: Readonly<{ kind?: BridgeDisplayNameKind; signal?: AbortSignal }>) => Promise<Readonly<Record<string, string>>>;
  /**
   * 画面のトークン（見ている人とアプリを示す1分の JWT）。アプリのサーバーへの要求ごとに取り、`Authorization: Bearer` に付ける
   * - サーバーは `/integrations` の verifySessionToken で検証する
   */
  sessionToken: () => Promise<string>;
  /** 見ている人が操作できる領域（頼んだ領域のうち。表示の出し分けだけで、操作の判定はサーバーの経路） */
  can: (areas: readonly BridgeCanArea[], options?: Readonly<{ signal?: AbortSignal }>) => Promise<readonly BridgeCanArea[]>;
  /**
   * 管理の API の依頼（サーバーのないアプリ）。path は /api/ の下、本文は JSON で 16KB まで
   * - host が見ている人 ∩ アプリの能力で実行する。拒否も応答の status で返る（403など）
   * - signal を取り消すと依頼は signal.reason（AbortError）で拒まれ、後から来る応答は捨てる（host の実行は止まらない。signal は host へ送らない）
   */
  request: (options: Readonly<{ method: BridgeApiMethod; path: string; body?: unknown; signal?: AbortSignal }>) => Promise<Readonly<{ status: number; body: unknown }>>;
  /**
   * 外部のアカウントの接続の認可を新しいタブで始める（kind は接続の種類の完全な名前、channelKinds はスコープを求めるチャネルの種類）
   * - 見ている人の連携の設定とアプリの能力（`settings:integrations` の `update`）の両方が要る。人の押した操作の中で呼ぶ
   */
  authorizeConnection: (kind: string, channelKinds?: readonly string[]) => Promise<void>;
  /** 高さを送る（frame と外の画面だけ。autoResize のときは自動） */
  resize: (height: number) => Promise<void>;
  /** 見た目のトークン（実験的。frame と外の画面だけ）を CSS の変数 --theme-<名前> として当てる（既定は文書の要素、theme の知らせのたびに当て直す、戻り値で解除） */
  applyTheme: (element?: HTMLElement) => () => void;
  /** 接続を閉じる */
  close: () => void;
}>;

const DEFAULT_TIMEOUT_MS = BRIDGE_TIMEOUT_MS;
const HELLO_INTERVAL_MS = 500;

/** ポートの上の橋渡しと、規約の依頼を直接送る口（send は画面の SDK の内側だけで使う） */
export type PortBridge = Bridge & Readonly<{ send: <K extends BridgeRequestKind>(kind: K, payload: BridgeRequests[K]) => Promise<BridgeResults[K]> }>;

/**
 * ワークスペースとつなぐ（iframe の外、時間切れは BridgeConnectError）
 * - onSession: 画面のセッション。hello に sessions を付け、最初の init の後も同じ nonce の init のたびに、その画面の橋渡しを渡す
 */
export function connectBridgePort(options: BridgeOptions = {}, onSession?: (bridge: PortBridge) => void): Promise<PortBridge> {
  const win: BridgeWindow | undefined = options.window ?? browserWindow();
  const parent: unknown = win?.parent;
  if (!win || parent === win) return Promise.reject(new BridgeConnectError('not inside an iframe'));
  return new Promise((resolve, reject) => {
    const nonce = nonceOf();
    const hello = () => win.parent.postMessage({ ns: BRIDGE_NAMESPACE, v: BRIDGE_VERSION, kind: 'hello', nonce, ...(onSession && { sessions: true }) }, '*');
    const timer = setInterval(hello, HELLO_INTERVAL_MS);
    const timeout = setTimeout(() => {
      done();
      reject(new BridgeConnectError('handshake timed out'));
    }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    let connected = false;
    const onMessage = (e: MessageEvent) => {
      const data: unknown = e.data;
      if (e.source !== parent || !isBridgeMessage(data) || data.kind !== 'init' || data.nonce !== nonce || !e.ports?.[0] || !data.context) return;
      if (options.expectedOrigins && !options.expectedOrigins.includes(e.origin)) return;
      if (data.v !== BRIDGE_VERSION) {
        done();
        reject(new BridgeConnectError(`unsupported bridge version: host ${data.v}, sdk ${BRIDGE_VERSION}`));
        return;
      }
      const context = bridgeContextOf(data.context);
      if (!context) {
        done();
        reject(new BridgeConnectError('invalid bridge context'));
        return;
      }
      const bridge = bridgeOf(e.ports[0], context, e.origin, win, options.autoResize ?? true);
      if (connected) return onSession?.(bridge);
      connected = true;
      if (onSession) stopHello();
      else done();
      resolve(bridge);
    };
    const stopHello = () => {
      clearInterval(timer);
      clearTimeout(timeout);
    };
    const done = () => {
      stopHello();
      win.removeEventListener('message', onMessage);
    };
    win.addEventListener('message', onMessage);
    hello();
  });
}

/** 試みの nonce（32字の16進） */
const nonceOf = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/** body の高さ（上下の余白つき） */
function bodyHeight(doc: Document): number {
  const body = doc.body;
  const style = doc.defaultView?.getComputedStyle(body);
  return Math.ceil(body.getBoundingClientRect().height + parseFloat(style?.marginTop ?? '0') + parseFloat(style?.marginBottom ?? '0'));
}

/** ポートの上の橋渡し */
function bridgeOf(port: MessagePort, initial: BridgeContext, hostOrigin: string, win: BridgeWindow, autoResize: boolean): PortBridge {
  let context = initial;
  let values: Readonly<Record<string, unknown>> | null = null;
  let record: BridgeRecordEdit | null = null;
  let seq = 0;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
  const listeners: { [E in BridgeEventName]: Set<(data: BridgeEvents[E]) => void> } = { values: new Set(), theme: new Set(), route: new Set(), invoke: new Set(), end: new Set() };
  const cleanups: (() => void)[] = [];

  port.onmessage = (e: MessageEvent) => {
    const m: unknown = e.data;
    if (!isBridgeMessage(m)) return;
    if (typeof m.id === 'number') {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.ok === true) p.resolve(m.result);
      else p.reject(new BridgeRequestError(bridgeErrorOf(m.error)));
      return;
    }
    const event = m.kind === 'event' ? bridgeEventOf(m.name, m.data) : null;
    if (event) receive(event);
  };

  const dispatch = <E extends BridgeEventName>(event: BridgeEvent<E>) => {
    for (const listener of listeners[event.name]) listener(event.data);
  };
  const receive = (event: BridgeEvent) => {
    if (event.name === 'theme') context = { ...context, theme: event.data };
    if (event.name === 'route') context = { ...context, path: event.data.path };
    if (event.name === 'values') ({ values, record = null } = event.data);
    dispatch(event);
  };

  const request = <K extends BridgeRequestKind>(kind: K, payload: BridgeRequests[K], signal?: AbortSignal): Promise<BridgeResults[K]> =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const id = ++seq;
      const abort = () => {
        pending.delete(id);
        reject(signal?.reason);
      };
      const settle = <T>(done: (value: T) => void) => (value: T) => {
        signal?.removeEventListener('abort', abort);
        done(value);
      };
      const read = BRIDGE_RESULT_READERS[kind];
      const answer = (value: unknown) => {
        const result = read(value);
        if (result === undefined) reject(new BridgeRequestError('failed'));
        else resolve(result);
      };
      pending.set(id, { resolve: settle(answer), reject: settle(reject) });
      signal?.addEventListener('abort', abort, { once: true });
      port.postMessage({ ns: BRIDGE_NAMESPACE, v: BRIDGE_VERSION, id, kind, payload });
    });

  const on = <E extends BridgeEventName>(name: E, listener: (data: BridgeEvents[E]) => void) => {
    listeners[name].add(listener);
    return () => void listeners[name].delete(listener);
  };

  const doc = win.document;
  if (autoResize && doc?.body && typeof ResizeObserver !== 'undefined') {
    let last = -1;
    const observer = new ResizeObserver(() => {
      const h = bodyHeight(doc);
      if (h === last) return;
      last = h;
      void request('resize', { height: h }).catch(() => undefined);
    });
    observer.observe(doc.body);
    cleanups.push(() => observer.disconnect());
  }

  const applyTheme = (element?: HTMLElement) => {
    const target = element ?? doc?.documentElement;
    if (!target) return () => undefined;
    const apply = (theme: BridgeTheme) => {
      for (const name of BRIDGE_THEME_TOKENS) {
        const value = theme.tokens[name];
        if (value) target.style.setProperty(`${BRIDGE_THEME_VAR_PREFIX}${name}`, value);
        else target.style.removeProperty(`${BRIDGE_THEME_VAR_PREFIX}${name}`);
      }
      target.style.colorScheme = theme.scheme;
    };
    apply(context.theme);
    return on('theme', apply);
  };

  return {
    get context() {
      return context;
    },
    get values() {
      return values;
    },
    get record() {
      return record;
    },
    hostOrigin,
    on,
    navigate: async (to) => void (await request('navigate', { to })),
    history: async (path) => {
      await request('history', { path });
      context = { ...context, path };
    },
    toast: async (text, tone = 'success') => void (await request('toast', { text, tone })),
    confirm: async (description, opts = {}) => (await request('confirm', { description, danger: opts.danger === true, ...(opts.label !== undefined && { label: opts.label }), ...(opts.confirmLabel !== undefined && { confirmLabel: opts.confirmLabel }) })).confirmed,
    open: async (url) => (await request('open', { url })).opened,
    download: async (file) => void (await request('download', file)),
    copy: async (text) => void (await request('copy', { text })),
    upload: (file, { audience, name }) => request('upload', { file, name: name ?? (file instanceof File ? file.name : 'file'), audience }),
    setValues: async (values) => (await request('setValues', { values })).applied,
    recordEdit: async (action, opts = {}) => (await request('recordEdit', { action, ...opts })).done,
    openDialog: async (opts = {}) => (await request('openDialog', opts)).result,
    closeDialog: async (result) => void (await request('closeDialog', { result })),
    openAppDialog: async (dialog) => (await request('openAppDialog', dialog)).result,
    displayNames: async (ids, { kind, signal } = {}) => (await request('displayNames', { ids, ...(kind !== undefined && { kind }) }, signal)).names,
    sessionToken: async () => (await request('sessionToken', {})).token,
    can: async (areas, { signal } = {}) => (await request('can', { areas }, signal)).allowed,
    request: async ({ signal, ...options }) => request('request', options, signal),
    authorizeConnection: async (kind, channelKinds = []) => void (await request('authorizeConnection', { kind, channel_kinds: channelKinds })),
    resize: async (height) => void (await request('resize', { height })),
    send: request,
    applyTheme,
    close: () => {
      for (const c of cleanups) c();
      for (const p of pending.values()) p.reject(new BridgeRequestError('failed'));
      pending.clear();
      port.close();
    },
  };
}
