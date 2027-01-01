import { describe, expect, it } from 'vitest';
import { drawsCode, drawsFrame } from './screens.ts';

describe('画面のコードが描く画面', () => {
  it('url のないコードのスロットの画面を描くこと', () => {
    expect(drawsCode({ slot: 'summary.action', key: 'save' })).toBe(true);
    expect(drawsCode({ slot: 'list.column', key: 'x' })).toBe(false);
    expect(drawsCode({ slot: 'page', key: 'x', url: 'https://example.jp/' })).toBe(false);
  });

  it('collection を持つ page は list が true のときだけ描くこと', () => {
    expect(drawsCode({ slot: 'page', key: 'posts', collection: 'post' })).toBe(false);
    expect(drawsCode({ slot: 'page', key: 'posts', collection: 'post', list: true })).toBe(true);
  });

  it('frame の画面は frame のスロットだけで自分の DOM を描くこと', () => {
    expect(drawsFrame({ slot: 'record.tab', key: 'x', frame: true })).toBe(true);
    expect(drawsFrame({ slot: 'page', key: 'x', frame: true })).toBe(false);
    expect(drawsCode({ slot: 'record.tab', key: 'x', frame: true })).toBe(false);
  });
});
