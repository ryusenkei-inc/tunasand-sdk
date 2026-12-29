import type { Body } from './types.ts';

/* カスタムコンポーネントの登録: 名前と Markdown の記法
   Markdown: `:::名前{属性}` の囲みの中を、コンポーネントが標準のブロックで定義（既定は props の JSON のコードブロック）
   予約の名前: block（ブロックの属性の囲み）と、インラインの mark・sup・sub・link */

/** 属性（Markdown の `{…}`、値は文字列） */
export type Attributes = Readonly<Record<string, string>>;

/** コンポーネントの Markdown の記法（to と from で往復して同じ props に戻ること） */
export type ComponentMarkdown<M> = Readonly<{
  to(props: unknown): Readonly<{ attributes?: Attributes; content?: Body<M> }>;
  from(attributes: Attributes, content: Body<M>): unknown;
}>;

/** カスタムコンポーネントの定義（inline はインラインのコンポーネント、description と example は Markdown の説明に使用） */
export type ComponentDef<M> = Readonly<{ name: string; inline?: boolean; description?: string; example?: string; markdown?: ComponentMarkdown<M> }>;

/** 予約の名前（ブロック） */
export const RESERVED_BLOCK_NAMES: ReadonlySet<string> = new Set(['block', 'table', 'file']);

/** 予約の名前（インライン） */
export const RESERVED_INLINE_NAMES: ReadonlySet<string> = new Set(['mark', 'sup', 'sub', 'link', 'u', 'span']);

/** JSON の整形: 最上位の項目は1行ずつ、配列は要素ごとに1行（グラフの値などを縦に長くしないため） */
function compactJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const items = (v: readonly unknown[], indent: string) => `[\n${v.map((x) => `${indent}  ${JSON.stringify(x)}`).join(',\n')}\n${indent}]`;
  if (Array.isArray(value)) return value.length ? items(value, '') : '[]';
  const field = (v: unknown) => (Array.isArray(v) && v.length ? items(v, '  ') : JSON.stringify(v));
  return `{\n${Object.entries(value).map(([k, v]) => `  ${JSON.stringify(k)}: ${field(v)}`).join(',\n')}\n}`;
}

/** 既定の記法: props を JSON のコードブロックに */
export const jsonMarkdown: ComponentMarkdown<never> = {
  to: (props) => ({ content: [{ type: 'code', lang: 'json', code: compactJson(props) }] }),
  from: (_, content) => {
    const code = content.length === 1 && content[0]!.type === 'code' ? content[0]!.code : null;
    if (code === null) throw new Error('component content must be a single JSON code block');
    return JSON.parse(code) as unknown;
  },
};
