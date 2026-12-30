import { ja } from './test/ja.ts';
import { describe, expect, it } from 'vitest';
import type { RichTextProfile } from './profile.ts';
import { richTextFromMarkdown, richTextToMarkdown, markdownGuide, type MediaSyntax } from './standard.ts';
import type { Body } from './types.ts';

type Ref = { id: string };

const PROFILE: RichTextProfile = {
  headings: [2, 3],
  marks: ['strong', 'code', 'mark'],
  combine_marks: false,
  link_rels: ['sponsored'],
  plain: ['heading', 'table_head'],
  list: { ordered: true, nested: false, variants: ['question'] },
  quote: { multiple: false, cite: true },
  code: { caption: true, component_langs: { mermaid: 'diagram' } },
  image: { variants: ['wide'] },
  table: { head: 'required', caption: 'required' },
  components: ['cite', 'pending', 'speech', 'chart', 'diagram', 'gallery', 'link-card', 'links'],
};
const MEDIA: MediaSyntax<Ref> = { toSrc: (m) => `file/${m.id}`, fromSrc: (src) => ({ id: src.replace(/^file\//, '') }), example: 'file/<画像の ID>' };

const roundTrip = (body: Body<Ref>) => richTextFromMarkdown(richTextToMarkdown(body, MEDIA), PROFILE, MEDIA);
const problemsOf = (markdown: string): readonly string[] => {
  const r = richTextFromMarkdown(markdown, PROFILE, MEDIA);
  return 'problems' in r ? r.problems.map(ja) : [];
};

describe('本文の Markdown の往復', () => {
  it('インライン: 太字・蛍光ペン・コード・リンク・広告のリンク・注・未定の値', () => {
    const body: Body<Ref> = [
      {
        type: 'paragraph',
        content: [
          '前',
          { text: '太字', marks: ['strong'] },
          { text: '強調', marks: ['mark'] },
          { text: 'x', marks: ['code'] },
          { text: 'リンク', link: { href: 'https://example.com' } },
          { text: '広告', link: { href: 'https://example.com/ad', rel: 'sponsored' } },
          { component: 'cite', props: { id: 's1' } },
          { component: 'pending', text: '未定' },
        ],
      },
    ];
    expect(roundTrip(body)).toEqual({ body });
  });

  it('標準のブロック: 見出しの ID・番号と問いのリスト・出典つきの引用・注記つきのコード・表・幅の広い画像', () => {
    const body: Body<Ref> = [
      { type: 'heading', level: 2, content: ['見出し'], id: 'intro' },
      { type: 'heading', level: 3, content: ['小見出し'] },
      { type: 'list', ordered: true, items: [{ content: ['一'] }, { content: ['二'] }] },
      { type: 'list', items: [{ content: ['なぜ？'] }], variant: 'question' },
      { type: 'quote', content: [['引用']], cite: { label: '出典', href: 'https://example.com' } },
      { type: 'code', code: 'const a = 1;', lang: 'ts', caption: '例' },
      { type: 'table', head: [['列A'], ['列B']], rows: [[['1'], [{ text: '2', marks: ['strong'] }]]], caption: '表の説明' },
      { type: 'image', file: { id: 'img1' }, caption: '画像の説明', variant: 'wide' },
    ];
    expect(roundTrip(body)).toEqual({ body });
  });

  it('核のコンポーネント: 発言・グラフ・図・ギャラリー・リンクのカード・リンクの一覧', () => {
    const body: Body<Ref> = [
      { type: 'component', name: 'speech', props: { text: '大きく引く一言' } },
      { type: 'component', name: 'chart', props: { chart: 'bar', unit: '%', data: [{ label: 'A', value: 40 }], caption: '説明' } },
      { type: 'component', name: 'diagram', props: { source: 'flowchart LR\n  A --> B', alt: '内容', caption: '図の説明' } },
      { type: 'component', name: 'gallery', props: { items: [{ file: { id: 'g1' }, caption: '一' }, { file: { id: 'g2' } }] } },
      { type: 'component', name: 'link-card', props: { href: 'https://example.com', title: 'ページ', site: 'サイト', desc: '説明', image: { id: 'og' } } },
      { type: 'component', name: 'links', props: { label: '参考', items: [{ href: 'https://example.com', title: '題', site: 'サイト' }, { href: 'https://example.com/c', title: '題C' }] } },
    ];
    expect(roundTrip(body)).toEqual({ body });
  });
});

describe('本文の Markdown の検査', () => {
  it('設定に合わない内容は、ブロックの位置つきの問題をすべて返す', () => {
    const problems = problemsOf('#### 見出し4\n\n段落\n\n*斜体*');
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/^1番目のブロック: /);
    expect(problems[1]).toMatch(/^3番目のブロック: /);
  });

  it.each([
    ['区切り', '---'],
    ['入れ子のリスト', '- 親\n  - 子'],
    ['重ねた装飾', '***太字の斜体***'],
    ['複数の段落の引用', '> 一\n>\n> 二'],
    ['注記のない表', '| a |\n| - |\n| 1 |'],
    ['未知のコンポーネント', ':::unknown\n```json\n{}\n```\n:::'],
    ['内容が JSON でない未知のコンポーネント', ':::unknown\n本文\n:::'],
  ])('%s は問題', (_, markdown) => {
    expect(problemsOf(markdown).length).toBeGreaterThan(0);
  });

  it.each([
    ['インラインのリンクの javascript:', '[押す](javascript:alert(1))'],
    ['rel つきのリンクの data:', ':link[押す]{href="data:text/html,x" rel=sponsored}'],
    ['別のホストになる //', '[押す](//example.com)'],
    ['引用の出典の javascript:', ':::block{cite="出典" cite-href="javascript:alert(1)"}\n> 引用\n:::'],
  ])('リンク先: %s は問題', (_, markdown) => {
    expect(problemsOf(markdown)).toEqual([expect.stringMatching(/^1番目のブロック: リンク先 .+ は使えない/)]);
  });

  it('リンク先: https・http・mailto・サイト内のパス・ページ内のリンクは通る', () => {
    expect(problemsOf('[a](https://example.com) [b](http://example.com) [c](mailto:info@example.com) [d](/contribute) [e](#top)\n\n:::block{cite="出典" cite-href="/about"}\n> 引用\n:::')).toEqual([]);
  });

  it('Mermaid: フェンスだけは図のコンポーネントで囲む誤り、:::diagram の中は図', () => {
    expect(problemsOf('```mermaid\nflowchart LR\n  A --> B\n```')).toEqual(['1番目のブロック: ```mermaid のコードは使えない（:::diagram で囲む）']);
    expect(richTextFromMarkdown(':::diagram{alt="AからB" caption="流れ"}\n```mermaid\nflowchart LR\n  A --> B\n```\n:::', PROFILE, MEDIA)).toEqual({
      body: [{ type: 'component', name: 'diagram', props: { source: 'flowchart LR\n  A --> B', alt: 'AからB', caption: '流れ' } }],
    });
  });

  it('説明: 設定で選んだ核のコンポーネントと画像の参照の例', () => {
    const guide = markdownGuide(PROFILE, MEDIA);
    expect(guide).toContain('コンポーネント gallery');
    expect(guide).toContain('![代替テキスト](file/<画像の ID> "説明")');
    expect(markdownGuide({ ...PROFILE, components: ['cite'] }, MEDIA)).not.toContain('コンポーネント gallery');
  });
});
