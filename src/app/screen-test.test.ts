import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser } from 'playwright-core';
import { describe, expect, it, vi } from 'vitest';
import { frameScreensOf, type ScreenBrowser, type ScreenPage, screenProblems, screensOf } from './screen-test.ts';

// 試験のホストの束（ビルドの出力）は読まず、ホストは window に置いた代わりで動かす
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return { ...actual, readFileSync: ((path: Parameters<typeof actual.readFileSync>[0], ...rest: unknown[]) => (String(path).endsWith('host.js') ? '' : (actual.readFileSync as (...a: unknown[]) => unknown)(path, ...rest))) as typeof actual.readFileSync };
});

describe('画面の確かめの画面', () => {
  const manifest = {
    ui: [
      { slot: 'page', key: 'home' },
      { slot: 'page', key: 'list', collection: 'c' },
      { slot: 'page', key: 'board', collection: 'c', list: true },
      { slot: 'settings', key: 'app', area: 'app' },
      { slot: 'dialog', key: 'pick' },
      { slot: 'list.column', key: 'value' },
      { slot: 'page', key: 'outside', url: 'https://example.com/' },
      { slot: 'channel.create', key: 'stripe', frame: true },
      { slot: 'page', key: 'framed', frame: true },
    ],
    screen_sources: { script: ['https://js.example.com'] },
  };

  it('画面のコードが描く画面を、ダイアログと設定の節の印とともに並べること', () => {
    expect(screensOf(manifest)).toEqual([
      { screen: 'page:home', slot: 'page', dialog: false, section: false },
      { screen: 'page:board', slot: 'page', dialog: false, section: false },
      { screen: 'settings:app', slot: 'settings', dialog: false, section: true },
      { screen: 'dialog:pick', slot: 'dialog', dialog: true, section: false },
    ]);
  });

  it('frameの画面を、置けるスロットだけ画面の送り元とともに並べること', () => {
    expect(frameScreensOf(manifest)).toEqual([{ slot: 'channel.create', key: 'stripe', sources: { script: ['https://js.example.com'] } }]);
  });

  it('playwrightのBrowserを受けること', () => {
    const accepted = (browser: Browser): ScreenBrowser => browser;
    expect(accepted).toBeTypeOf('function');
  });
});

describe('画面の確かめの押す操作', () => {
  /** 木の状態（今のボタンと段）を持つ試験のホスト。press と select は押す瞬間の状態で引く */
  type Fake = { buttons: (pressed: readonly string[]) => string[]; steps: () => string[]; pressed: string[]; selected: string[]; renders: number; requests: unknown[]; afterList?: () => void };
  const fakeOf = (init: Partial<Fake>): Fake => ({ buttons: () => [], steps: () => [], pressed: [], selected: [], renders: 0, requests: [], ...init });

  const run = async (fake: Fake) => {
    const host = {
      get screenLog() {
        return { sessions: true, previews: 0, renders: fake.renders, problems: [], requests: [...fake.requests] };
      },
      openScreen: async () => {
        fake.pressed.length = 0;
        fake.renders++;
      },
      buttons: () => {
        const list = fake.buttons(fake.pressed);
        fake.afterList?.();
        fake.afterList = undefined;
        return list;
      },
      steps: () => {
        const list = fake.steps();
        fake.afterList?.();
        fake.afterList = undefined;
        return list;
      },
      press: (label: string) => {
        if (!fake.buttons(fake.pressed).includes(label)) return false;
        fake.pressed.push(label);
        fake.requests.push({ kind: 'request', payload: { path: '/x' } });
        return true;
      },
      select: (id: string) => {
        if (!fake.steps().includes(id)) return false;
        fake.selected.push(id);
        fake.renders++;
        return true;
      },
    };
    vi.stubGlobal('window', host);
    const dist = mkdtempSync(join(tmpdir(), 'screen-test-'));
    mkdirSync(join(dist, 'ui'));
    writeFileSync(join(dist, 'tunasand-app.json'), JSON.stringify({ ui: [{ slot: 'page', key: 'home' }] }));
    writeFileSync(join(dist, 'ui', 'index.js'), '');
    const page: ScreenPage = {
      route: async () => undefined,
      goto: async () => undefined,
      evaluate: async (fn, arg) => fn(arg),
      on: () => undefined,
      frames: () => [],
      close: async () => undefined,
    };
    try {
      return await screenProblems({ newPage: async () => page }, { dist });
    } finally {
      vi.unstubAllGlobals();
      rmSync(dist, { recursive: true });
    }
  };

  it('ボタンの一覧を取った後に描き直されて対象が消えても、問題にせず残りを押すこと', async () => {
    let all = ['a', 'b', 'c'];
    const fake = fakeOf({ buttons: () => all });
    fake.afterList = () => {
      all = ['a', 'c'];
    };
    expect(await run(fake)).toEqual([]);
    expect(fake.pressed).toEqual(['a', 'c']);
  });

  it('押した結果の描き直しで増えたボタンも押すこと', async () => {
    const fake = fakeOf({ buttons: (pressed) => (pressed.includes('a') ? ['a', 'later'] : ['a']) });
    expect(await run(fake)).toEqual([]);
    expect(fake.pressed).toEqual(['a', 'later']);
  });

  it('流れの段を選ぶ前に描き直されて対象が消えても、問題にしないこと', async () => {
    let all = ['s1', 's2', 's3'];
    const fake = fakeOf({ steps: () => all });
    fake.afterList = () => {
      all = ['s1', 's3'];
    };
    expect(await run(fake)).toEqual([]);
    expect(fake.selected).toEqual(['s1', 's3', 's1', 's3']);
  });
});
