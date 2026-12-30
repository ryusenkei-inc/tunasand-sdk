import type { Browser } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { frameScreensOf, type ScreenBrowser, screensOf } from './screen-test.ts';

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
