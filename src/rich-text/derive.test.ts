import { describe, expect, it } from 'vitest';
import { citesOf, excerptOf, linksOf, readMinOf } from './derive.ts';

describe('citesOf', () => {
  it('段落・リスト・引用・表の注を出現の順に返す', () => {
    expect(
      citesOf([
        { type: 'paragraph', content: ['a', { component: 'cite', props: { id: 's1' } }] },
        { type: 'heading', level: 2, content: ['見出し'] },
        { type: 'list', items: [{ content: [{ component: 'cite', props: { id: 's2' } }] }, { content: ['b'] }] },
        { type: 'quote', content: [[{ component: 'cite', props: { id: 's1' } }]] },
        { type: 'table', head: [['列']], rows: [[[{ component: 'cite', props: { id: 's3' } }]]], caption: '表' },
      ]),
    ).toEqual(['s1', 's2', 's1', 's3']);
  });
});

describe('excerptOf', () => {
  it('最初の見出しの前の段落を文字だけでつなげる', () => {
    expect(
      excerptOf([
        { type: 'paragraph', content: ['導入の', { text: '一文', marks: ['strong'] }, '。', { component: 'cite', props: { id: 's1' } }] },
        { type: 'image', file: { id: 'a' } },
        { type: 'paragraph', content: [{ text: '二文目', link: { href: 'https://example.com/' } }, '。'] },
        { type: 'heading', level: 2, content: ['見出し'] },
        { type: 'paragraph', content: ['本文'] },
      ]),
    ).toBe('導入の一文。二文目。');
  });

  it('導入がなければ空', () => {
    expect(excerptOf([{ type: 'heading', level: 2, content: ['見出し'] }, { type: 'paragraph', content: ['本文'] }])).toBe('');
  });
});

describe('readMinOf', () => {
  it('既定は1分500字で概算し、1分以上', () => {
    expect(readMinOf([{ type: 'paragraph', content: ['あ'.repeat(1250)] }])).toBe(3);
    expect(readMinOf([])).toBe(1);
  });

  it('分速は設定値、ブロック・装飾の名前は数えない', () => {
    expect(readMinOf([{ type: 'paragraph', content: ['あ'.repeat(1000)] }], 250)).toBe(4);
    expect(readMinOf(Array.from({ length: 300 }, () => ({ type: 'paragraph', content: [{ text: 'あ', marks: ['strong'] }], variant: 'lead' })))).toBe(1);
  });
});

describe('linksOf', () => {
  it('本文の href のうちサイト内のものだけを重複なしで返す', () => {
    expect(
      linksOf([
        { type: 'paragraph', content: [{ text: 'データ', link: { href: '/datasets/a' } }, { text: '外部', link: { href: 'https://example.com/' } }, { text: '再掲', link: { href: '/datasets/a' } }] },
        { type: 'quote', content: [['引用']], cite: { label: '記事', href: '/articles/x' } },
      ]),
    ).toEqual(['/datasets/a', '/articles/x']);
  });
});
