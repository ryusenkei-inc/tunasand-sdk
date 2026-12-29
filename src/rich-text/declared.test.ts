import { ja } from './test/ja.ts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { type DeclaredComponent, declaredComponentsSchema } from './declared.ts';
import { blockSchemaOf } from './schema.ts';
import { richTextFromMarkdown, richTextToMarkdown, markdownGuide, type MediaSyntax } from './standard.ts';
import type { RichTextProfile } from './profile.ts';

const JUDGE: DeclaredComponent = {
  name: 'UsecaseJudge',
  label: '用途の判定',
  description: '用途ごとに動く・快適を判定',
  props: { type: 'object', properties: { usecase: { type: 'string', title: '用途', enum: ['stream', 'llm'] }, workloads: { type: 'array', items: { type: 'string' } }, budget: { type: 'integer', title: '予算' } }, required: ['usecase'] },
};
const TERM: DeclaredComponent = { name: 'Term', label: '用語', inline: true, props: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } };
const DECLARED = [JUDGE, TERM];
const PROFILE: RichTextProfile = { headings: [2], marks: ['strong'], components: ['UsecaseJudge', 'Term'] };
const MEDIA: MediaSyntax<{ id: string }> = { example: 'file/ID', toSrc: (m) => `file/${m.id}`, fromSrc: (src) => ({ id: src.replace(/^file\//, '') }) };
const block = blockSchemaOf(PROFILE, z.object({ id: z.string() }), DECLARED);

describe('導入先が宣言する本文の部品', () => {
  it('宣言の検査: 名前の形・コアの部品との重複・必須の引数・インラインは文字列だけ・名前の重複', () => {
    expect(declaredComponentsSchema.safeParse(DECLARED).success).toBe(true);
    const issues = (list: unknown) => (declaredComponentsSchema.safeParse(list).error?.issues ?? []).map((i) => ja(i.message));
    expect(issues([{ ...JUDGE, name: '1st' }])).toEqual(['部品の名前は英字で始まる英数字とハイフン']);
    expect(issues([{ ...JUDGE, name: 'gallery' }])).toEqual(['部品の名前 gallery はコアの部品・予約の名前と重複']);
    expect(issues([{ ...JUDGE, props: { type: 'object', properties: {}, required: ['x'] } }])).toEqual(['必須の引数 x が properties にない']);
    expect(issues([{ ...TERM, props: { type: 'object', properties: { n: { type: 'number' } } } }])).toEqual(['インラインの部品の引数は文字列だけ: n']);
    expect(issues([{ ...JUDGE, props: { type: 'object', properties: { a: { type: 'number', enum: ['x'] } } } }])).toEqual(['選択肢 enum は文字列の引数だけ']);
    expect(issues([JUDGE, JUDGE])).toEqual(['部品の名前 UsecaseJudge が重複']);
  });

  it('保存の検査: 宣言の形で引数を検査し、宣言にない引数は除去、宣言のない名前・種類の違いは拒否', () => {
    expect(block.parse({ type: 'component', name: 'UsecaseJudge', props: { usecase: 'llm', budget: 200000, extra: 1 } })).toEqual({ type: 'component', name: 'UsecaseJudge', props: { usecase: 'llm', budget: 200000 } });
    const messages = (value: unknown) => block.safeParse(value).error?.issues.map((i) => ja(i.message));
    expect(messages({ type: 'component', name: 'UsecaseJudge', props: {} })).toEqual(['用途が未入力']);
    expect(messages({ type: 'component', name: 'UsecaseJudge', props: { usecase: 'game' } })).toEqual(['用途の形が不正']);
    expect(messages({ type: 'component', name: 'UsecaseJudge', props: { usecase: 'llm', budget: 1.5 } })).toEqual(['予算は整数']);
    expect(messages({ type: 'component', name: 'Unknown', props: {} })).toEqual(['コンポーネント Unknown はない']);
    expect(messages({ type: 'component', name: 'Term', props: { id: 'x' } })).toEqual(['コンポーネント Term はない']);
  });

  it('インラインの部品: 本文の文字と文字列の引数、必須の引数がなければ拒否', () => {
    const paragraph = (props: Record<string, string>) => ({ type: 'paragraph', content: ['GPU の ', { component: 'Term', props, text: 'VRAM' }] });
    expect(block.parse(paragraph({ id: 'vram' }))).toEqual(paragraph({ id: 'vram' }));
    expect(block.safeParse(paragraph({})).error?.issues.map((i) => ja(i.message))).toEqual(['idが未入力']);
  });

  it('Markdown: ブロックは JSON のコードブロック、インラインは :Term[文字]{id="…"} で往復、説明に宣言と例', () => {
    const md = ':::UsecaseJudge\n```json\n{"usecase":"stream"}\n```\n:::\n\n:Term[VRAM]{id="vram"} の容量';
    const result = richTextFromMarkdown(md, PROFILE, MEDIA, DECLARED);
    expect(result).toEqual({ body: [{ type: 'component', name: 'UsecaseJudge', props: { usecase: 'stream' } }, { type: 'paragraph', content: [{ component: 'Term', props: { id: 'vram' }, text: 'VRAM' }, ' の容量'] }] });
    if (!('body' in result)) throw new Error('解析の失敗');
    expect(richTextFromMarkdown(richTextToMarkdown(result.body, MEDIA, DECLARED), PROFILE, MEDIA, DECLARED)).toEqual(result);
    const guide = markdownGuide(PROFILE, MEDIA, DECLARED);
    expect(guide).toContain('コンポーネント UsecaseJudge: 用途の判定。用途ごとに動く・快適を判定。引数: usecase（必須）: stream|llm 用途');
    expect(guide).toContain(':::UsecaseJudge\n  ```json\n  {"usecase":"stream"}');
    expect(guide).toContain('インラインのコンポーネント Term: 用語。引数: id（必須）: string\n  例: :Term[文字]{id="…"}');
  });
});
