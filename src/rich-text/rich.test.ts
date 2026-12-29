import { ja } from './test/ja.ts';
import { describe, expect, it } from 'vitest';
import { checkRichText, type RichTextProfile } from './profile.ts';
import { blockSchemaOf } from './schema.ts';
import { richTextFromMarkdown, richTextToMarkdown, type MediaSyntax } from './standard.ts';
import type { Body } from './types.ts';
import { z } from 'zod';

type Ref = { id: string };

/** リッチエディタの表現をすべて使える設定 */
const RICH: RichTextProfile = {
  headings: [1, 2, 3, 4, 5, 6],
  marks: ['strong', 'em', 'code', 'strike', 'mark', 'sup', 'sub', 'underline'],
  link_rels: ['nofollow', 'noopener noreferrer'],
  link_targets: true,
  text_style: { color: [{ name: 'rose', label: 'ローズ', value: '#e11d48' }], background: [], size: [{ name: 'large', label: '大', value: '120%' }], styles: [{ name: 'highlight', label: '強調' }] },
  align: true,
  list: { ordered: true, nested: true },
  quote: { multiple: true, cite: false },
  code: { caption: false, filename: true },
  image: { link: true, align: true },
  table: { head: 'optional', caption: 'optional', cells: true },
  file: true,
  divider: true,
  components: [],
};
const MEDIA: MediaSyntax<Ref> = { toSrc: (m) => `file/${m.id}`, fromSrc: (src) => ({ id: src.replace(/^file\//, '') }), example: 'file/<ID>' };
const roundTrip = (body: Body<Ref>) => richTextFromMarkdown(richTextToMarkdown(body, MEDIA), RICH, MEDIA);

const BODY: Body<Ref> = [
  { type: 'heading', level: 1, content: ['大見出し'], id: 'h634aaf8fde', align: 'center' },
  {
    type: 'paragraph',
    align: 'right',
    content: [
      { text: '下線', marks: ['underline'] },
      { text: '赤', style: { color: { value: '#ff0000' } } },
      { text: 'ローズで大', marks: ['strong'], style: { color: { name: 'rose', value: '#e11d48' }, size: { name: 'large', value: '120%' } } },
      { text: '背景', style: { background: { value: 'rgb(255, 240, 0)' } } },
      { text: '強調', style: { styles: ['highlight'] } },
      { text: '別のタブ', link: { href: 'https://example.com/', rel: 'nofollow', target: '_blank' } },
    ],
  },
  { type: 'code', code: 'console.log(1)', lang: 'javascript', filename: 'greeting.js' },
  { type: 'image', file: { id: 'a1' }, alt: '画面', caption: '説明', link: { href: 'https://example.com/' }, align: 'left' },
  {
    type: 'table',
    rows: [
      [{ content: [['見出し']], header: true, colspan: 2, align: 'center' }],
      [['左'], { content: [['右の1段落目'], ['右の2段落目']], rowspan: 2 }],
      [['下']],
    ],
    caption: '結合した表',
  },
  { type: 'file', file: { id: 'f1' }, label: 'file.pdf' },
];

describe('リッチエディタの表現', () => {
  it('Markdown で往復しても落ちない', () => {
    expect(roundTrip(BODY)).toEqual({ body: BODY });
  });

  it('設定に合う本文は問題なし、合わない設定ではそれぞれ拒否', () => {
    expect(checkRichText(BODY, RICH)).toEqual([]);
    const plain: RichTextProfile = { headings: [1, 2, 3, 4, 5, 6], marks: ['strong', 'code'], link_rels: ['nofollow'], code: { caption: false }, image: {}, table: { head: 'optional', caption: 'optional' }, components: [] };
    const messages = checkRichText(BODY, plain).map((p) => ja(p.message));
    expect(messages).toEqual(
      expect.arrayContaining(['揃えは使えない', '下線は使えない', '文字の色は使えない', '文字の大きさは使えない', '背景の色は使えない', '名前のついた装飾 highlight は本文の設定にない', 'リンクを別のタブで開く指定は使えない', 'コードのファイル名は使えない', '画像のリンクは使えない', '画像の横の位置は使えない', '属性つきの表のセルは使えない', 'ファイルは使えない']),
    );
  });

  it('宣言にない名前と、style に入れられない値は拒否', () => {
    const body: Body<Ref> = [{ type: 'paragraph', content: [{ text: 'a', style: { color: { name: 'blue' } } }, { text: 'b', style: { size: { value: 'calc(1px)' } } }, { text: 'c', style: { color: { value: 'red;background:url(x)' } } }] }];
    expect(checkRichText(body, RICH).map((p) => ja(p.message))).toEqual(['文字の色の名前 blue は本文の設定にない', '文字の大きさの値 calc(1px) は使えない', '文字の色の値 red;background:url(x) は使えない']);
  });

  it('保存の検査（zod）が新しい項目を残す', () => {
    const schema = z.array(blockSchemaOf(RICH, z.object({ id: z.string() })));
    expect(schema.parse(BODY)).toEqual(BODY);
  });
});
