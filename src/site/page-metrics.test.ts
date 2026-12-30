import { afterEach, describe, expect, it, vi } from 'vitest';

/* 画面の計測の SDK（ブラウザーの計測の API を差し替えて確かめる） */

type Listener = () => void;

/** 計測の API と送信を差し替えたブラウザー（emit で計測の項目を流し、hide でページを隠す） */
function browser() {
  const observers = new Map<string, (list: { getEntries: () => unknown[] }) => void>();
  const listeners = new Map<string, Listener>();
  const beacons: { url: string; body: Blob }[] = [];
  class FakeObserver {
    static supportedEntryTypes = ['paint', 'largest-contentful-paint', 'layout-shift', 'event'];
    readonly read: (list: { getEntries: () => unknown[] }) => void;
    constructor(read: (list: { getEntries: () => unknown[] }) => void) { this.read = read; }
    observe({ type }: { type: string }) { observers.set(type, this.read); }
    disconnect() {}
  }
  const doc = { visibilityState: 'visible' };
  vi.stubGlobal('window', {});
  vi.stubGlobal('document', doc);
  vi.stubGlobal('location', { pathname: '/posts/1' });
  vi.stubGlobal('PerformanceObserver', FakeObserver);
  vi.stubGlobal('navigator', { sendBeacon: (url: string, body: Blob) => (beacons.push({ url, body }), true) });
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ responseStart: 120, domContentLoadedEventEnd: 400, loadEventEnd: 0 } as unknown as PerformanceEntry]);
  vi.stubGlobal('addEventListener', (type: string, fn: Listener) => void listeners.set(type, fn));
  vi.stubGlobal('removeEventListener', (type: string) => void listeners.delete(type));
  return {
    beacons,
    emit: (type: string, entries: unknown[]) => observers.get(type)?.({ getEntries: () => entries }),
    hide: () => {
      doc.visibilityState = 'hidden';
      listeners.get('visibilitychange')?.();
    },
    listeners,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('reportPageMetrics', () => {
  it('隠したときに1回だけ、パスと測れた計測を決まったパスへ送る（CLS は近いずれのまとまりの最大、INP は操作の最大）', async () => {
    const b = browser();
    const { reportPageMetrics } = await import('./page-metrics.ts');
    reportPageMetrics();
    b.emit('paint', [{ name: 'first-paint', startTime: 50 }, { name: 'first-contentful-paint', startTime: 300 }]);
    b.emit('largest-contentful-paint', [{ startTime: 500 }, { startTime: 900 }]);
    b.emit('layout-shift', [{ startTime: 100, value: 0.05, hadRecentInput: false }, { startTime: 600, value: 0.05, hadRecentInput: false }, { startTime: 700, value: 0.5, hadRecentInput: true }, { startTime: 9000, value: 0.02, hadRecentInput: false }]);
    b.emit('event', [{ interactionId: 1, duration: 80 }, { interactionId: 0, duration: 500 }, { interactionId: 2, duration: 160 }]);
    b.hide();
    b.hide();
    expect(b.beacons.map((x) => x.url)).toEqual(['/_tunasand/metrics']);
    expect(JSON.parse(await b.beacons[0]!.body.text())).toEqual({ path: '/posts/1', metrics: { FCP: 300, LCP: 900, CLS: 0.1, INP: 160, TTFB: 120, DCL: 400 } });
  });

  it('2回目の呼び出しは同じ止める関数を返し、止めた後は送らない', async () => {
    const b = browser();
    const { reportPageMetrics } = await import('./page-metrics.ts');
    const stop = reportPageMetrics();
    expect(reportPageMetrics()).toBe(stop);
    stop();
    expect(b.listeners.size).toBe(0);
    expect(b.beacons).toEqual([]);
  });

  it('計測の API のない環境では何もしない', async () => {
    const { reportPageMetrics } = await import('./page-metrics.ts');
    expect(() => reportPageMetrics()()).not.toThrow();
  });
});
