import { describe, expect, it } from 'vitest';
import type { Body } from './richTextHtml.ts';
import { type Cell, cellParagraphs, citesOf, excerptOf, isSafeHref, isTableCell, linksOf, plainOf } from './richTextValues.ts';

/* サーバーの計算の項目（excerpt、links）と同じ規則の見本 */

describe('plainOf', () => {
  it('装飾とリンクは文字に、インラインのコンポーネントは中の文字にすること', () => {
    expect(plainOf(['a', { text: '強い', marks: ['strong'] }, { text: 'リンク', link: { href: '/x' } }, { component: 'ruby', props: { rt: 'かんじ' }, text: '漢字' }, { component: 'cite', props: { id: 's1' } }])).toBe('a強いリンク漢字');
  });
});

describe('citesOf', () => {
  it('段落、リスト、引用、表の注を出現の順に返すこと', () => {
    const body: Body = [
      { type: 'paragraph', content: ['a', { component: 'cite', props: { id: 's1' } }] },
      { type: 'heading', level: 2, content: ['見出し'] },
      { type: 'list', items: [{ content: [{ component: 'cite', props: { id: 's2' } }] }, { content: ['b'] }] },
      { type: 'quote', content: [[{ component: 'cite', props: { id: 's1' } }]] },
      { type: 'table', head: [['列']], rows: [[[{ component: 'cite', props: { id: 's3' } }]], [{ content: [[{ component: 'cite', props: { id: 's4' } }]], colspan: 2 }]], caption: '表' },
    ];
    expect(citesOf(body)).toEqual(['s1', 's2', 's1', 's3', 's4']);
  });
});

describe('excerptOf', () => {
  it('最初の見出しの前の段落を文字だけでつなげること', () => {
    const body: Body = [
      { type: 'paragraph', content: ['導入の', { text: '一文', marks: ['strong'] }, '。', { component: 'cite', props: { id: 's1' } }] },
      { type: 'image', file: { id: 'a' } },
      { type: 'paragraph', content: [{ text: '二文目', link: { href: 'https://example.com/' } }, '。\n'] },
      { type: 'heading', level: 2, content: ['見出し'] },
      { type: 'paragraph', content: ['本文'] },
    ];
    expect(excerptOf(body)).toBe('導入の一文。二文目。');
  });

  it('導入がなければ空であること', () => {
    expect(excerptOf([{ type: 'heading', level: 2, content: ['見出し'] }, { type: 'paragraph', content: ['本文'] }])).toBe('');
  });
});

describe('linksOf', () => {
  it('本文の href のうちサイト内のものだけを重複なしで返すこと', () => {
    const body: Body = [
      { type: 'paragraph', content: [{ text: 'データ', link: { href: '/datasets/a' } }, { text: '外部', link: { href: 'https://example.com/' } }, { text: '再掲', link: { href: '/datasets/a' } }] },
      { type: 'image', file: { id: 'a' }, link: { href: '/gallery' } },
      { type: 'quote', content: [['引用']], cite: { label: '記事', href: '/articles/x' } },
    ];
    expect(linksOf(body)).toEqual(['/datasets/a', '/gallery', '/articles/x']);
  });
});

describe('表のセル', () => {
  it('断片の列だけのセルは1段落、属性を持つセルは段落の列であること', () => {
    const rich: Cell = ['a', { text: 'b', marks: ['strong'] }];
    const attributed: Cell = { content: [['c'], ['d']], header: true };
    expect(isTableCell(rich)).toBe(false);
    expect(isTableCell(attributed)).toBe(true);
    expect(cellParagraphs(rich)).toEqual([rich]);
    expect(cellParagraphs(attributed)).toEqual([['c'], ['d']]);
  });
});

describe('isSafeHref', () => {
  const origin = 'https://site.example';

  it('http・https・mailto の URL と、サイトの中に解決する相対の値を許可すること', () => {
    for (const href of ['https://other.example/x', 'http://other.example', 'mailto:a@example.com', '/about', '#top', 'posts/1', '?q=1', 'https://site.example/x']) expect(isSafeHref(href, origin)).toBe(true);
  });

  it('ほかの種類の URL と、別のオリジンに解決する相対の値を許可しないこと', () => {
    for (const href of ['javascript:alert(1)', 'data:text/html,x', 'tel:000', '//evil.example/x', '/\\evil.example/x', 'ftp://example.com']) expect(isSafeHref(href, origin)).toBe(false);
  });
});
