import { describe, expect, it } from 'vitest';
import { searchMatcherOf, searchTextOf } from './search-text.ts';

describe('検索の正規化', () => {
  it.each([
    ['西園寺 綾乃（BRIDE SALON 代表）', 'bride salon'],
    ['西園寺 綾乃（BRIDE SALON 代表）', 'ＢＲＩＤＥ'],
    ['ｳｪﾃﾞｨﾝｸﾞフェア', 'ウェディング'],
    ['ウェディングフェア', 'うぇでぃんぐ'],
    ['さくら', 'サクラ'],
    ['勅使河原 万里子＝ウェディングプランナー', 'ウエディング'],
    ['ブライダルフェア2026', 'ブライダルフェア２０２６'],
    ['ブライダル・フェア', 'ブライダルフェア'],
    ['ブライダル フェア', 'ブライダルフェア'],
    ['コーヒー教室', 'コーヒ教室'],
    ['コーヒー教室', 'コ－ヒー'],
    ['佐藤 美咲', '佐藤美咲'],
    ['佐藤 美咲', '藤'],
    ['髙橋 恵', '高橋'],
    ['山﨑 翔', '山崎'],
    ['ｶﾞｰﾃﾞﾝ挙式', 'ガーデン'],
    ['ヴァイオリン', 'ゔぁいおりん'],
    ['3ヶ月', '3ケ月'],
  ])('「%s」は「%s」で当たること', (value, query) => {
    expect(searchMatcherOf(query)(value)).toBe(true);
  });

  it('読みとローマ字は揃えないこと', () => {
    expect(searchMatcherOf('さとう')('佐藤 美咲')).toBe(false);
    expect(searchMatcherOf('sato')('さとう')).toBe(false);
  });

  it('空白と記号だけの語はすべての値に合うこと', () => {
    expect(searchTextOf(' ・ ')).toBe('');
    expect(searchMatcherOf(' ')('どれでも', null)).toBe(true);
  });

  it('値の欠けた行は語に合わないこと', () => {
    expect(searchMatcherOf('佐藤')(null, undefined)).toBe(false);
  });

  it('値のどれかが語を含めば合うこと', () => {
    expect(searchMatcherOf('サクラ')('春', 'さくら亭')).toBe(true);
  });
});
