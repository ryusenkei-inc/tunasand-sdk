import { describe, expect, it } from 'vitest';
import { appScreenHostOf, hostedScreenIdOfUrl, noticeLinkOpened } from './targets.ts';

describe('ワークスペースが読む URL の形', () => {
  it('画面の行の URL から画面の名前を読み、行の URL でなければ null であること', () => {
    expect(hostedScreenIdOfUrl('https://a--ui.example.app/list.action/review/')).toBe('list.action:review');
    expect(hostedScreenIdOfUrl('https://a--ui.example.app/channel.detail/pay/frame/')).toBe('channel.detail:pay');
    expect(hostedScreenIdOfUrl('https://a--ui.example.app/')).toBeNull();
  });

  it('目印つきで開かれたら目印を除いた URL を返し、目印のない URL と値の違う from は null であること', () => {
    expect(noticeLinkOpened('https://w.example.jp/apps/conversations/1?tab=all&from=notice')).toBe('https://w.example.jp/apps/conversations/1?tab=all');
    expect(noticeLinkOpened('https://w.example.jp/apps/conversations/1')).toBeNull();
    expect(noticeLinkOpened('https://w.example.jp/?from=other')).toBeNull();
  });

  it('画面のホストの先頭のラベルからインストール済みアプリを読むこと', () => {
    expect(appScreenHostOf('abc123--ui')).toEqual({ installation: 'abc123' });
    expect(appScreenHostOf('ABC--ui')).toBeNull();
    expect(appScreenHostOf('abc')).toBeNull();
  });
});
