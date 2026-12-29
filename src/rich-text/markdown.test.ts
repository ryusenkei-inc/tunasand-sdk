import { describe, expect, it } from 'vitest';
import type { ComponentDef } from './components.ts';
import { fromMarkdown, toMarkdown, type MarkdownOptions } from './markdown.ts';
import { normalizeRichText } from './normalize.ts';
import type { Body } from './types.ts';

type Ref = { id: string };
const speech: ComponentDef<Ref> = {
  name: 'speech',
  markdown: {
    to: (props) => ({ content: [{ type: 'paragraph', content: [(props as { text: string }).text] }] }),
    from: (_, content) => ({ text: content[0]?.type === 'paragraph' ? content[0].content.join('') : '' }),
  },
};
const options: MarkdownOptions<Ref> = { media: { toSrc: (m) => `file:${m.id}`, fromSrc: (s) => ({ id: s.replace(/^file:/, '') }) }, components: [speech] };
const roundTrip = (body: Body<Ref>) => fromMarkdown(toMarkdown(body, options), options);

const SAMPLE: Body<Ref> = [
  { type: 'heading', level: 2, content: ['はじめに'], id: 'intro' },
  { type: 'paragraph', content: ['日本語の', { text: '太字', marks: ['strong'] }, 'と', { text: '斜体', marks: ['em'] }, 'と', { text: 'code', marks: ['code'] }, '。'] },
  { type: 'paragraph', content: [{ text: '蛍光ペン', marks: ['mark'] }, 'と', { text: '取り消し', marks: ['strike'] }, 'と H', { text: '2', marks: ['sub'] }, 'O と x', { text: '2', marks: ['sup'] }] },
  { type: 'paragraph', content: [{ text: 'リンク', link: { href: 'https://example.jp/' } }, 'と', { text: '広告', link: { href: 'https://shop.example.jp/', rel: 'sponsored' } }, 'と注', { component: 'cite', props: { id: 'src-1' } }] },
  { type: 'paragraph', content: ['1行目\n2行目'] },
  { type: 'heading', level: 6, content: ['見出し6'] },
  { type: 'list', items: [{ content: ['項目1'], children: { type: 'list', ordered: true, items: [{ content: ['入れ子'] }] } }, { content: ['項目2'] }] },
  { type: 'list', items: [{ content: ['問い'] }], variant: 'question' },
  { type: 'quote', content: [['引用の1段落目'], ['2段落目']], cite: { label: '出典の名前', href: 'https://example.jp/' } },
  { type: 'code', code: 'const a = 1;\n', lang: 'ts', caption: 'コードの説明' },
  { type: 'image', file: { id: 'img1' }, alt: '代替テキスト', caption: '画像の説明', variant: 'wide' },
  { type: 'table', head: [['項目'], ['値']], rows: [[['A'], ['1']], [['B'], [{ text: '2', marks: ['strong'] }]]], caption: '表の説明' },
  { type: 'table', rows: [[['見出しなし'], ['の表']]] },
  { type: 'divider' },
  { type: 'html', html: '<div class="legacy">\n\n<p>移行の HTML</p>\n</div>' },
  { type: 'component', name: 'speech', props: { text: '一言を大きく' } },
  { type: 'component', name: 'chart', props: { chart: 'bar', data: [{ label: 'A', value: 1 }], unit: '%' } },
];

describe('Markdown のマッパー', () => {
  it('すべての標準のブロック・装飾・コンポーネントが往復で同じ内容に戻る', () => {
    expect(roundTrip(SAMPLE)).toEqual(normalizeRichText(SAMPLE));
  });

  it('すべての装飾を重ねた文字は、渡した順によらず外側から内側の順で往復', () => {
    const body: Body<Ref> = [{ type: 'paragraph', content: [{ text: 'x', marks: ['code', 'sub', 'sup', 'mark', 'underline', 'strike', 'em', 'strong'], style: { color: { value: '#f00' }, styles: ['a'] }, link: { href: 'https://example.jp/' } }] }];
    const markdown = toMarkdown(body, options);
    expect(markdown).toBe('[:span[**_~~:u[:mark[:sup[:sub[`x`]]]]~~_**]{color="#f00" styles="a"}](https://example.jp/)\n');
    expect(fromMarkdown(markdown, options)).toEqual(normalizeRichText(body));
  });

  it('入れ子の見た目は内側を優先し、名前のついた装飾は合わせる', () => {
    expect(fromMarkdown(':span[a:span[b]{color=blue styles="y"}]{color=red styles="x"}', options)).toEqual([
      { type: 'paragraph', content: [{ text: 'a', style: { color: { value: 'red' }, styles: ['x'] } }, { text: 'b', style: { color: { value: 'blue' }, styles: ['x', 'y'] } }] },
    ]);
  });

  it('書き手が書く Markdown を解析', () => {
    const body = fromMarkdown('## 見出し\n\n**太字**の段落\n\n- a\n- b\n\n:::speech\n発言\n:::\n', options);
    expect(body).toEqual([
      { type: 'heading', level: 2, content: ['見出し'] },
      { type: 'paragraph', content: [{ text: '太字', marks: ['strong'] }, 'の段落'] },
      { type: 'list', items: [{ content: ['a'] }, { content: ['b'] }] },
      { type: 'component', name: 'speech', props: { text: '発言' } },
    ]);
  });

  it('日本語に隣接する太字・斜体を文字参照なしで出力し、往復', () => {
    const body: Body<Ref> = [{ type: 'paragraph', content: ['日本語の', { text: '「太字」', marks: ['strong'] }, 'の後。', { text: '（斜体）', marks: ['em'] }, 'も'] }];
    const markdown = toMarkdown(body, options);
    expect(markdown).toBe('日本語の**「太字」**の後。*（斜体）*も\n');
    expect(fromMarkdown(markdown, options)).toEqual(body);
  });

  it('記号を含む文字列はエスケープして往復', () => {
    const body: Body<Ref> = [{ type: 'paragraph', content: ['*星* と _下線_ と [括弧] と :colon と # 記号 と 1. 番号'] }];
    expect(roundTrip(body)).toEqual(body);
  });

  it('予約の名前のコンポーネントは保存の形の誤り（TypeError）', () => {
    expect(() => toMarkdown([{ type: 'component', name: 'block', props: {} }], options)).toThrow(TypeError);
    expect(() => toMarkdown([{ type: 'paragraph', content: [{ component: 'mark' }] }], options)).toThrow(TypeError);
  });

  it('知らない種類と種類のないブロックは保存の形の誤り（TypeError）', () => {
    expect(() => toMarkdown([{ type: 'callout', content: [] }] as unknown as Body<Ref>, options)).toThrow(TypeError);
    expect(() => toMarkdown([{ content: ['x'] }] as unknown as Body<Ref>, options)).toThrow(TypeError);
  });
});
