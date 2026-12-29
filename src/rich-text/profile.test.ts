import { jaProblems } from './test/ja.ts';
import { describe, expect, it } from 'vitest';
import { checkRichText, describeMarkdown, type RichTextProfile } from './profile.ts';
import type { Body } from './types.ts';

const PROFILE: RichTextProfile = {
  headings: [2, 3],
  marks: ['strong', 'code'],
  combine_marks: false,
  link_rels: ['sponsored'],
  plain: ['heading'],
  list: { ordered: true, nested: false, variants: ['question'] },
  table: { head: 'required', caption: 'required' },
  components: ['cite', 'speech'],
};

describe('checkRichText', () => {
  it('コンポーネントで書く言語のコードは不可（説明にも記載）', () => {
    const profile: RichTextProfile = { ...PROFILE, code: { caption: false, component_langs: { mermaid: 'diagram' } } };
    expect(jaProblems(checkRichText([{ type: 'code', code: 'flowchart LR', lang: 'mermaid' }, { type: 'code', code: 'a', lang: 'ts' }], profile))).toEqual([{ index: 0, message: '```mermaid のコードは使えない（:::diagram で囲む）' }]);
    expect(describeMarkdown(profile, [])).toContain('```mermaid のフェンスは :::diagram の中だけ');
  });

  it('設定に合う本文は問題なし', () => {
    const body: Body<string> = [
      { type: 'heading', level: 2, content: ['見出し'] },
      { type: 'paragraph', content: [{ text: '太字', marks: ['strong'] }, { component: 'cite', props: { id: 's1' } }, { text: '広告', link: { href: 'https://e.jp', rel: 'sponsored' } }] },
      { type: 'list', items: [{ content: ['a'] }], variant: 'question' },
      { type: 'component', name: 'speech', props: { text: '一言' } },
    ];
    expect(jaProblems(checkRichText(body, PROFILE))).toEqual([]);
  });

  it('合わない箇所をブロックの位置つきですべて返す', () => {
    const body: Body<string> = [
      { type: 'heading', level: 4, content: [{ text: '装飾', marks: ['strong'] }] },
      { type: 'paragraph', content: [{ text: '斜体', marks: ['em'] }, { text: '重ね', marks: ['strong', 'code'] }, { text: 'x', link: { href: 'https://e.jp', rel: 'nofollow' } }] },
      { type: 'list', items: [{ content: ['a'], children: { type: 'list', items: [{ content: ['b'] }] } }] },
      { type: 'table', rows: [[['a']]] },
      { type: 'quote', content: [['引用']] },
      { type: 'divider' },
      { type: 'component', name: 'gallery', props: {} },
    ];
    expect(jaProblems(checkRichText(body, PROFILE))).toEqual([
      { index: 0, message: '見出し4は使えない（使える見出し: 2, 3）' },
      { index: 0, message: 'この場所では装飾・リンクは使えない' },
      { index: 1, message: '斜体は使えない' },
      { index: 1, message: '装飾の重ね掛け・装飾つきのリンクは使えない' },
      { index: 1, message: 'リンクの rel=nofollow は使えない' },
      { index: 2, message: '入れ子のリストは使えない' },
      { index: 3, message: '表は見出しの行が必須' },
      { index: 3, message: '表は説明（caption）が必須' },
      { index: 4, message: '引用は使えない' },
      { index: 5, message: '区切りは使えない' },
      { index: 6, message: 'コンポーネント gallery は使えない' },
    ]);
  });

  it('入れ子のリストの項目の装飾・リンク・番号も検査', () => {
    const profile: RichTextProfile = { ...PROFILE, list: { ordered: false, nested: true } };
    const body: Body<string> = [{ type: 'list', items: [{ content: ['a'], children: { type: 'list', ordered: true, items: [{ content: [{ text: '斜体', marks: ['em'] }, { text: 'x', link: { href: 'https://e.jp', target: '_blank' } }] }] } }] }];
    expect(jaProblems(checkRichText(body, profile))).toEqual([
      { index: 0, message: '番号のリストは使えない' },
      { index: 0, message: '斜体は使えない' },
      { index: 0, message: 'リンクを別のタブで開く指定は使えない' },
    ]);
  });
});

describe('describeMarkdown', () => {
  it('使える記法と、使えないものの一覧を設定から作成', () => {
    const text = describeMarkdown(PROFILE, [{ name: 'speech', description: '発言', example: ':::speech\n一言\n:::' }, { name: 'chart', description: 'グラフ' }]);
    expect(text).toContain('## 見出し2・### 見出し3');
    expect(text).toContain('**太字**・`コード`（重ね掛け不可）');
    expect(text).toContain('コンポーネント speech: 発言');
    expect(text).not.toContain('chart');
    expect(text).toContain('使えないもの: 見出し1・見出し4・見出し5・見出し6・斜体・取り消し線・蛍光ペン・上付き・下付き・下線・引用・コード・画像・区切り・HTML');
  });
});
