/* エンドユーザーの画面の中で動く実行部（画面の側。アプリのサーバーが画面のスクリプトに関数の文字列で埋め込む）
   - 同梱のアプリの画面はビルドを持たないので、ローダーとの握手と配信の API の呼び出しを、関数の外の値を参照しない1つの関数にする
   - 握手と依頼の形は end-user-screen.ts の connectEndUserScreen と同じ（namespace と version は呼ぶ側が渡す） */

/** 握手したポート（MessageChannel のポートの使う部分） */
export type ScreenRuntimePort = { postMessage(message: unknown): void; onmessage: ((event: { data: unknown }) => void) | null };

/** 実行部が使う window の部分（サーバーの型の検査に DOM の型を持ち込まないため、使う部分だけ） */
export type ScreenRuntimeWindow = {
  location: { origin: string };
  parent: { postMessage(message: unknown, targetOrigin: string): void };
  addEventListener(type: 'message', listener: (event: { data: unknown; source: unknown; ports: readonly ScreenRuntimePort[] }) => void): void;
  fetch(url: string, init: { method: string; headers: Record<string, string>; body?: string }): Promise<{ status: number; json(): Promise<unknown> }>;
};

/** 実行部の設定（apiBase は配信の API の基点の URL で、endUserScreen の context の apiBase。app は経路を出すアプリの名前空間） */
export type ScreenRuntimeOptions = Readonly<{ namespace: string; version: number; apiBase: string; app: string }>;

/** 実行部（start は握手の後に文脈で1回だけ呼ぶ） */
export type ScreenRuntime = Readonly<{
  /** ローダーへの依頼（応答の ok が false なら失敗。ポートの前は no_port） */
  ask: (kind: string, payload?: unknown) => Promise<Record<string, unknown>>;
  /** 本人（エンドユーザーの画面のトークン）を求め、得られたか（トークンはメモリだけに持つ） */
  identify: () => Promise<boolean>;
  /** 本人のトークンを持つか */
  identified: () => boolean;
  /** 自分のアプリの経路を呼ぶ（path は名前空間からの相対。通信の失敗は status 0。T は成功の応答の本文の形で、呼ぶ側が経路の出力から宣言する） */
  call: <T extends object = Record<string, unknown>>(method: string, path: `/${string}`, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; json: T }>;
}>;

/** 画面の実行部を作り、ローダーと握手する（関数の外の値を参照しない） */
export function screenRuntime(win: ScreenRuntimeWindow, options: ScreenRuntimeOptions, start: (context: Record<string, unknown>) => void): ScreenRuntime {
  const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  const nonce = randomHex();
  const waiting = new Map<number, (reply: Record<string, unknown>) => void>();
  const apiBase = `${options.apiBase}/apps/${options.app}`;
  let port: ScreenRuntimePort | null = null;
  let seq = 0;
  let token: string | null = null;
  const isFields = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === 'object' && v !== null && !Array.isArray(v);

  const ask = (kind: string, payload: unknown = null): Promise<Record<string, unknown>> =>
    new Promise((resolve) => {
      if (!port) return resolve({ ok: false, error: 'no_port' });
      const id = ++seq;
      waiting.set(id, resolve);
      port.postMessage({ ns: options.namespace, v: options.version, id, kind, payload });
    });

  const identify = async (): Promise<boolean> => {
    if (token) return true;
    const reply = await ask('identity');
    const { result } = reply;
    if (reply.ok && isFields(result) && typeof result.token === 'string' && result.token) token = result.token;
    return token !== null;
  };

  // 応答の本文の形 T は、呼ぶ側が経路の出力の宣言から決める
  function call<T extends object = Record<string, unknown>>(method: string, path: `/${string}`, body?: unknown, headers?: Record<string, string>): Promise<{ status: number; json: T }>;
  async function call(method: string, path: `/${string}`, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: unknown }> {
    try {
      const res = await win.fetch(`${apiBase}${path}`, {
        method,
        headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { 'content-type': 'application/json' }), ...(method !== 'GET' && { 'idempotency-key': randomHex() }), ...headers },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
      return { status: res.status, json: (await res.json().catch(() => ({}))) ?? {} };
    } catch {
      return { status: 0, json: {} };
    }
  }

  win.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== win.parent || !isFields(d) || d.ns !== options.namespace || d.kind !== 'init' || d.nonce !== nonce || !e.ports[0] || port) return;
    port = e.ports[0];
    port.onmessage = (m) => {
      const r = m.data;
      if (!isFields(r) || r.ns !== options.namespace || typeof r.id !== 'number') return;
      waiting.get(r.id)?.(r);
      waiting.delete(r.id);
    };
    start(isFields(d.context) ? { ...d.context } : {});
  });
  win.parent.postMessage({ ns: options.namespace, v: options.version, kind: 'hello', nonce }, '*');

  return { ask, identify, identified: () => token !== null, call };
}
