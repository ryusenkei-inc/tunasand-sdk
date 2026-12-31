import { describe, expect, it } from 'vitest';
import { sitePathOf } from './siteIndex.ts';

const KIJI = encodeURIComponent('記事');

describe('サイトの正規の形のパス（sitePathOf）', () => {
  it('%符号化したパスと復号した文字のパスが、同じ正規の形になること', () => {
    for (const path of [`/${KIJI}/%E6%98%A5%282026%29`, '/記事/春(2026)', `/${KIJI.toLowerCase()}/春%282026%29`]) expect(sitePathOf(path)).toBe(`/${KIJI}/${encodeURIComponent('春')}(2026)`);
  });

  it('予約の文字は正規の形の規則のとおりに、そのままか符号化した形にすること', () => {
    expect(sitePathOf("/a%21%24%26%27%28%29%2A%2B%2C%3B%3D%3A%40b")).toBe("/a!$&'()*+,;=:@b");
    expect(sitePathOf('/a b%5B%5D')).toBe('/a%20b%5B%5D');
  });

  it('末尾の印は、渡したときだけ残すこと', () => {
    expect(sitePathOf('/記事/', '/')).toBe(`/${KIJI}/`);
    expect(sitePathOf('/記事/*', '/*')).toBe(`/${KIJI}/*`);
    expect(sitePathOf('/', '/')).toBe('/');
    expect(sitePathOf('/記事/')).toBeNull();
  });

  it.each(['/a%2Fb', '/a/../b', '/a//b', '/100%', 'a/b', '/a%00b', '/a%3Fb', '/a%23b'])('%s は null であること', (path) => {
    expect(sitePathOf(path)).toBeNull();
  });
});
