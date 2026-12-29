import { describe, expect, it } from 'vitest';
import { END_USER_SCREEN_NAMESPACE, endUserScreenAppearanceOf, endUserScreenHostOf, isEndUserScreenMessage, isEndUserScreenOpenUrl, isEndUserScreenPath } from './protocol.ts';

/* エンドユーザーの画面の橋渡しの規約: メッセージの判定、画面のパス、開いてよい外のページ、見た目の引数 */

describe('エンドユーザーの画面の橋渡し', () => {
  it('名前の頭と数の版を持つものだけをメッセージとすること', () => {
    expect(isEndUserScreenMessage({ ns: END_USER_SCREEN_NAMESPACE, v: 1 })).toBe(true);
    expect(isEndUserScreenMessage({ ns: END_USER_SCREEN_NAMESPACE, v: '1' })).toBe(false);
    expect(isEndUserScreenMessage({ ns: 'other', v: 1 })).toBe(false);
    expect(isEndUserScreenMessage(null)).toBe(false);
    expect(isEndUserScreenMessage('tunasand')).toBe(false);
  });

  it('画面のパスは先頭の / と深いリンクの文字だけを受け、ハッシュを拒むこと', () => {
    expect(isEndUserScreenPath('/reserve/2026-01')).toBe(true);
    expect(isEndUserScreenPath('/reserve?day=1')).toBe(true);
    expect(isEndUserScreenPath('reserve')).toBe(false);
    expect(isEndUserScreenPath('/reserve#top')).toBe(false);
    expect(isEndUserScreenPath(1)).toBe(false);
  });

  it('外のページは https（ホスト名があり認証情報がない）と mailto と tel だけを開けること', () => {
    expect(isEndUserScreenOpenUrl('https://example.com/a')).toBe(true);
    expect(isEndUserScreenOpenUrl('mailto:a@example.com')).toBe(true);
    expect(isEndUserScreenOpenUrl('tel:0312345678')).toBe(true);
    expect(isEndUserScreenOpenUrl('https://user:pass@example.com/')).toBe(false);
    expect(isEndUserScreenOpenUrl('http://example.com/')).toBe(false);
    expect(isEndUserScreenOpenUrl('javascript:alert(1)')).toBe(false);
    expect(isEndUserScreenOpenUrl('not a url')).toBe(false);
    expect(isEndUserScreenOpenUrl(null)).toBe(false);
  });

  it('見た目の引数は #rrggbb の色（小文字にそろえる）と決まった角の丸みだけを残すこと', () => {
    expect(endUserScreenAppearanceOf({ accent: '#AABBCC', text: 'red', background: '#000000', radius: 'large' })).toEqual({ accent: '#aabbcc', background: '#000000', radius: 'large' });
    expect(endUserScreenAppearanceOf({ radius: 'huge' })).toEqual({});
    expect(endUserScreenAppearanceOf(null)).toEqual({});
    expect(endUserScreenAppearanceOf('dark')).toEqual({});
  });

  it('埋め込みの部品のホスト名のラベルからインストール済みアプリを読み、形の違うラベルは null を返すこと', () => {
    expect(endUserScreenHostOf('inst1--embed')).toEqual({ installation: 'inst1' });
    expect(endUserScreenHostOf('inst1--ui')).toBeNull();
    expect(endUserScreenHostOf('inst1--db1--embed')).toBeNull();
  });
});
