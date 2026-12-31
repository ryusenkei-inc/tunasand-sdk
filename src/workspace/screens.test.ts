import { describe, expect, it } from 'vitest';
import screens from '@tunasand/spec/definitions/screens.json' with { type: 'json' };
import { CORE_SCREENS, corePathOf, SETTINGS_SCREENS, screenTasksOf } from './screens.ts';

const row = (ref: string) => ({ ref });

describe('画面の目録', () => {
  it('文書の definitions/screens.json の行を同じ順に読むこと', () => {
    expect(CORE_SCREENS.map((s) => s.key)).toEqual(screens.screens.map((s) => s.key));
    expect(SETTINGS_SCREENS.every((s) => s.key.startsWith('settings:'))).toBe(true);
    expect(corePathOf('workspace:collections')).toBe('/collections/{slug}/records');
  });

  it('目録にない画面の経路は例外にすること', () => {
    expect(() => corePathOf('workspace:none')).toThrow('screen_unknown');
  });

  it('画面のキーは重ならず、親は同じ区画の画面であること', () => {
    const keys = CORE_SCREENS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(CORE_SCREENS.filter((s) => s.parent !== undefined && !keys.includes(`${s.key.split(':')[0]}:${s.parent}` as never)).map((s) => s.key)).toEqual([]);
  });

  it('コアの画面は結び付けた作業のうち使えるものだけを結び付けの順に返すこと', () => {
    const screen = CORE_SCREENS.find((s) => (s.tasks?.length ?? 0) > 0)!;
    const usable = [row('other:x'), ...[...(screen.tasks ?? [])].reverse().map(row)];
    expect(screenTasksOf({ screen: screen.key }, usable)).toEqual((screen.tasks ?? []).map(row));
    expect(screenTasksOf({ screen: screen.key }, [row('other:x')])).toEqual([]);
    expect(screenTasksOf({ screen: 'workspace:none' }, usable)).toEqual([]);
  });

  it('アプリの画面は ui の tasks を読み、書かない画面は同梱のスキルの作業を返すこと', () => {
    const usable = [row('seo:audit'), row('seo:search-performance'), row('blog-writing')];
    expect(screenTasksOf({ app: { tasks: ['seo:search-performance'] }, bundled: ['seo:audit'] }, usable)).toEqual([row('seo:search-performance')]);
    expect(screenTasksOf({ app: {}, bundled: ['seo:audit', 'blog-writing', 'gone:x'] }, usable)).toEqual([row('seo:audit'), row('blog-writing')]);
  });
});
