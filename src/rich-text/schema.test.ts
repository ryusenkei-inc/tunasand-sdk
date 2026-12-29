import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import type { RichTextProfile } from './profile.ts';
import { blockSchemaOf } from './schema.ts';

const PROFILE: RichTextProfile = {
  headings: [2, 3],
  marks: ['strong'],
  plain: ['heading', 'table_head'],
  table: { head: 'required', caption: 'required' },
  image: {},
  components: ['cite', 'chart', 'gallery', 'link-card'],
};
const block = blockSchemaOf(PROFILE, z.object({ id: z.string().min(1) }));

describe('blockSchemaOf', () => {
  it('崩れたブロック・設定に合わないブロックは拒否', () => {
    expect(block.safeParse({ type: 'paragraph', content: 1 }).success).toBe(false);
    expect(block.safeParse({ type: 'table', head: [['a']], rows: [] }).success).toBe(false);
    expect(block.safeParse({ type: 'heading', level: 4, content: ['見出し'] }).success).toBe(false);
    expect(block.safeParse({ type: 'heading', level: 2, content: [' '] }).success).toBe(false);
    expect(block.safeParse({ type: 'component', name: 'speech', props: { text: '一言' } }).success).toBe(false);
  });

  it('核のコンポーネントは props を検査', () => {
    expect(block.safeParse({ type: 'component', name: 'chart', props: { chart: 'bar', data: [{ label: 'a', value: 1 }], unit: '件', caption: '注' } }).success).toBe(true);
    expect(block.safeParse({ type: 'component', name: 'chart', props: { chart: 'bar', unit: '件', caption: '注' } }).success).toBe(false);
    const item = { file: { id: 'a1' }, caption: '注' };
    expect(block.safeParse({ type: 'component', name: 'gallery', props: { items: [item, { file: { id: 'a2' } }] } }).success).toBe(true);
    expect(block.safeParse({ type: 'component', name: 'gallery', props: { items: [item] } }).success).toBe(false);
    expect(block.safeParse({ type: 'component', name: 'link-card', props: { href: 'http://example.com', title: 't' } }).success).toBe(false);
    expect(block.safeParse({ type: 'component', name: 'unknown', props: {} }).success).toBe(false);
  });

  it('インラインのコンポーネント: 注は出典の ID が必須', () => {
    expect(block.safeParse({ type: 'paragraph', content: [{ component: 'cite', props: { id: 's1' } }] }).success).toBe(true);
    expect(block.safeParse({ type: 'paragraph', content: [{ component: 'cite' }] }).success).toBe(false);
  });

  it('リンク先: 許可する形だけ保存できる', () => {
    const linked = (href: string) => block.safeParse({ type: 'paragraph', content: [{ text: 'リンク', link: { href } }] }).success;
    expect(['https://example.com', 'http://example.com', 'mailto:info@example.com', '/rss.xml', '#cite-1'].map(linked)).toEqual([true, true, true, true, true]);
    expect(['javascript:alert(1)', ' javascript:alert(1)', 'data:text/html,x', '//example.com', 'example.com'].map(linked)).toEqual([false, false, false, false, false]);
  });

  it('文字のまま残った注の記法は注に変換', () => {
    expect(block.parse({ type: 'paragraph', content: ['呼びかけています。:cite{#a1}:cite{#_b-2}', { text: '強調', marks: ['strong'] }] })).toEqual({
      type: 'paragraph',
      content: ['呼びかけています。', { component: 'cite', props: { id: 'a1' } }, { component: 'cite', props: { id: '_b-2' } }, { text: '強調', marks: ['strong'] }],
    });
  });
});
