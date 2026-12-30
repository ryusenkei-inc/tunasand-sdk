import { PAGE_METRICS, PAGE_METRICS_PATH, type PageMetricName } from '../internal/wire.ts';

/* 公開の SDK のエントリポイント site/page-metrics: 来訪者のブラウザーの画面の計測
   使い方: ブラウザーで動くスクリプトで `reportPageMetrics()` を1回呼ぶ（Astro なら共通のレイアウトの `<script>` の中）
   - 送り先はサイトのオリジンの決まったパスで、サイトは受け口の場所を知らない。Tunasand のホスティングが受け、サイトの設定「画面の計測」がオンのときだけ記録する
   - 測るもの: TTFB、FCP、LCP、INP（操作から次の描画までの最大）、CLS（表示のずれの最大のまとまり）、DCL と LOAD（ナビゲーションの開始から）
   - 送るのはページを隠したとき（タブの切り替え、移動、閉じる）に1回。送るのはパスと値だけで、クエリ、Cookie、個人の値を送らない
   - 計測の API のないブラウザーとサーバーの側では何もしない */

export { PAGE_METRICS };

/** 計測の API の型のうち使う部分（lib.dom にないもの） */
type ShiftEntry = PerformanceEntry & Readonly<{ value: number; hadRecentInput: boolean }>;
type EventEntry = PerformanceEntry & Readonly<{ interactionId?: number }>;

/** CLS のまとまりの区切り（前のずれから1秒、まとまりの始めから5秒） */
const CLS_GAP_MS = 1000;
const CLS_WINDOW_MS = 5000;

/** INP に数える操作の短さの下限（ミリ秒。ブラウザーの既定の104より細かく測る） */
const EVENT_THRESHOLD_MS = 40;

/** 始めた計測を止める関数（1ページで1つ） */
let started: (() => void) | null = null;

/**
 * 画面の計測を始める（返す関数で止める。止めるまでに送っていなければ送らない）
 * 1ページで1回呼ぶ。2回目からは何もせず、最初の呼び出しの止める関数を返す
 */
export function reportPageMetrics(): () => void {
  if (started) return started;
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined' || typeof navigator === 'undefined') return () => undefined;
  const metrics: Partial<Record<PageMetricName, number>> = {};
  const observers: PerformanceObserver[] = [];
  const observe = (type: string, read: (entries: PerformanceEntryList) => void, extra: Record<string, unknown> = {}) => {
    if (!PerformanceObserver.supportedEntryTypes?.includes(type)) return;
    const observer = new PerformanceObserver((list) => read(list.getEntries()));
    observer.observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
    observers.push(observer);
  };
  observe('paint', (entries) => {
    for (const e of entries) if (e.name === 'first-contentful-paint') metrics.FCP = e.startTime;
  });
  observe('largest-contentful-paint', (entries) => {
    const last = entries.at(-1);
    if (last) metrics.LCP = last.startTime;
  });
  let windowSum = 0;
  let windowStart = 0;
  let windowLast = 0;
  observe('layout-shift', (entries) => {
    for (const e of entries as ShiftEntry[]) {
      if (e.hadRecentInput) continue;
      const joins = windowSum > 0 && e.startTime - windowLast < CLS_GAP_MS && e.startTime - windowStart < CLS_WINDOW_MS;
      windowSum = joins ? windowSum + e.value : e.value;
      if (!joins) windowStart = e.startTime;
      windowLast = e.startTime;
      metrics.CLS = Math.max(metrics.CLS ?? 0, windowSum);
    }
  });
  observe('event', (entries) => {
    for (const e of entries as EventEntry[]) if (e.interactionId) metrics.INP = Math.max(metrics.INP ?? 0, e.duration);
  }, { durationThreshold: EVENT_THRESHOLD_MS });

  let sent = false;
  const send = () => {
    if (sent) return;
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav) {
      if (nav.responseStart > 0) metrics.TTFB = nav.responseStart;
      if (nav.domContentLoadedEventEnd > 0) metrics.DCL = nav.domContentLoadedEventEnd;
      if (nav.loadEventEnd > 0) metrics.LOAD = nav.loadEventEnd;
    }
    if (Object.keys(metrics).length === 0) return;
    sent = true;
    const body = JSON.stringify({ path: location.pathname, metrics });
    if (navigator.sendBeacon?.(PAGE_METRICS_PATH, new Blob([body], { type: 'application/json' }))) return;
    void fetch(PAGE_METRICS_PATH, { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json' } }).catch(() => undefined);
  };
  const hidden = () => {
    if (document.visibilityState === 'hidden') send();
  };
  addEventListener('visibilitychange', hidden, { capture: true });
  addEventListener('pagehide', send, { capture: true });
  started = () => {
    for (const o of observers) o.disconnect();
    removeEventListener('visibilitychange', hidden, { capture: true });
    removeEventListener('pagehide', send, { capture: true });
    sent = true;
  };
  return started;
}
