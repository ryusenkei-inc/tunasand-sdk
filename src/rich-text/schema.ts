import { richTextProblemText as problem } from './problems.ts';
import { z } from 'zod';
import { type DeclaredComponent, declaredPropsZod } from './declared.ts';
import { CITE, coreComponentOf } from './library.ts';
import { checkRichText, type RichTextProfile } from './profile.ts';
import { ALIGNS, type Block, type Inline, type List, type Rich, type TableCell } from './types.ts';

/* 本文の1ブロックの検査（zod）: 形・核のコンポーネントと導入先が宣言した部品の props・本文の設定
   形の外の値: 除去（zod の object の既定）
   文字のまま届いた注の記法: Markdown の変換を経ない経路（エディタへの貼り付けなど）で本文に入るとサイトに `:cite{#ID}` が出るため、注を使用できる設定では保存の時点で注に変換 */

const MARKS = ['strong', 'em', 'code', 'strike', 'mark', 'sup', 'sub', 'underline'] as const;
const CITE_TEXT = /:cite\{#([^\s}]+)\}/g;
const liftCites = (text: string): Inline[] => text.split(CITE_TEXT).flatMap((piece, i): Inline[] => (i % 2 ? [{ component: CITE, props: { id: piece } }] : piece ? [piece] : []));

const link = z.object({ href: z.string().min(1, problem('link_href_missing')), title: z.string().optional(), rel: z.string().optional(), target: z.literal('_blank').optional() });
const named = z.object({ name: z.string().min(1).optional(), value: z.string().min(1).optional() });
const text_style = z.object({ color: named.optional(), background: named.optional(), size: named.optional(), styles: z.array(z.string().min(1)).optional() });
const text = z.object({ text: z.string(), marks: z.array(z.enum(MARKS)).optional(), link: link.optional(), style: text_style.optional() });
const align = z.enum(ALIGNS).optional();
/** 部品の props の検査（名前で核のコンポーネント、なければ宣言した部品、どちらもないか種類が違えば null） */
function propsOf<M>(name: string, inline: boolean, media: z.ZodType<M>, declared: readonly DeclaredComponent[]): z.ZodType | null {
  const core = coreComponentOf(name);
  if (core) return Boolean(core.inline) === inline ? core.props(media) : null;
  const d = declared.find((c) => c.name === name);
  return d && Boolean(d.inline) === inline ? declaredPropsZod(d) : null;
}

const inlineComponentOf = (declared: readonly DeclaredComponent[]) =>
  z.object({ component: z.string().min(1), props: z.record(z.string(), z.string()).optional(), text: z.string().optional() }).superRefine((c, ctx) => {
    const props = propsOf(c.component, true, z.never(), declared);
    if (!props) return void ctx.addIssue({ code: 'custom', message: problem('inline_component_missing', { name: c.component }) });
    const r = props.safeParse(c.props ?? {});
    if (!r.success) for (const issue of r.error.issues) ctx.addIssue({ code: 'custom', message: issue.message, path: ['props', ...issue.path] });
  });
/** インラインの1要素（component を持つ要素は部品としてだけ検査、union で文字の形に落ちて部品の検査を素通りしないため） */
function inlineItemOf(declared: readonly DeclaredComponent[]): z.ZodType<Inline> {
  const component = inlineComponentOf(declared);
  const plain = z.union([z.string(), text]);
  return z.unknown().transform((value, ctx) => {
    const r = (typeof value === 'object' && value !== null && 'component' in value ? component : plain).safeParse(value);
    if (r.success) return r.data as Inline;
    for (const issue of r.error.issues) ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path });
    return z.NEVER;
  });
}
const richOf = (cites: boolean, declared: readonly DeclaredComponent[]) =>
  z.array(inlineItemOf(declared)).transform((items) => (cites ? items.flatMap((item) => (typeof item === 'string' ? liftCites(item) : [item])) : items));
const variant = z.string().optional();

/** 本文の1ブロックの検査（profile は本文の設定、media は画像の参照の検査、declared は導入先が宣言した部品） */
export function blockSchemaOf<M>(profile: RichTextProfile, media: z.ZodType<M>, declared: readonly DeclaredComponent[] = []): z.ZodType<Block<M>> {
  const rich = richOf(profile.components.includes(CITE), declared);
  // 入れ子のリストは子だけを遅延（コレクションの判別 type を discriminatedUnion が参照できるように、リスト自体は object）
  const list = z.object({ type: z.literal('list'), ordered: z.boolean().optional(), items: z.array(z.object({ content: rich, get children(): z.ZodOptional<z.ZodType<List>> { return (list as unknown as z.ZodType<List>).optional(); } })), variant });
  const heading = z.object({ type: z.literal('heading'), level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]), content: rich, id: z.string().optional(), align, variant });
  const span = z.number().int().min(1).max(1000).optional();
  const tableCell: z.ZodType<TableCell> = z.object({ content: z.array(rich), header: z.boolean().optional(), colspan: span, rowspan: span, align }) as unknown as z.ZodType<TableCell>;
  // セル: 配列は断片の列、オブジェクトは属性つきのセル
  const cell = z.unknown().transform((value, ctx) => {
    const r = (Array.isArray(value) ? rich : tableCell).safeParse(value);
    if (r.success) return r.data as Rich | TableCell;
    for (const issue of r.error.issues) ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path });
    return z.NEVER;
  });
  // type で判別（union は失敗の理由を Invalid input にまとめるため、ブロック内の問題の文を残す）
  const shape = z.discriminatedUnion('type', [
    z.object({ type: z.literal('paragraph'), content: rich, align, variant }),
    heading.refine((h) => h.content.some((i) => (typeof i === 'string' ? i.trim() : 'text' in i && i.text?.trim())), problem('heading_empty')),
    list,
    z.object({ type: z.literal('quote'), content: z.array(rich), cite: z.object({ label: z.string(), href: z.string().optional() }).optional(), variant }),
    z.object({ type: z.literal('code'), code: z.string(), lang: z.string().optional(), caption: z.string().optional(), filename: z.string().optional(), variant }),
    z.object({ type: z.literal('image'), file: media, alt: z.string().optional(), caption: z.string().optional(), link: link.optional(), align: z.enum(['left', 'center', 'right']).optional(), variant }),
    z.object({ type: z.literal('table'), head: z.array(rich).optional(), rows: z.array(z.array(cell)), caption: z.string().optional(), variant }),
    z.object({ type: z.literal('file'), file: media, label: z.string().optional() }),
    z.object({ type: z.literal('divider') }),
    z.object({ type: z.literal('html'), html: z.string() }),
    z.object({ type: z.literal('component'), name: z.string().min(1), props: z.unknown() }),
  ]);
  return shape.transform((block, ctx) => {
    let out = block as Block<M>;
    if (out.type === 'component') {
      const props = propsOf(out.name, false, media, declared);
      if (!props) {
        ctx.addIssue({ code: 'custom', message: problem('component_missing', { name: out.name }) });
        return z.NEVER;
      }
      const r = props.safeParse(out.props);
      if (!r.success) {
        for (const issue of r.error.issues) ctx.addIssue({ code: 'custom', message: issue.message, path: ['props', ...issue.path] });
        return z.NEVER;
      }
      out = { ...out, props: r.data };
    }
    for (const p of checkRichText([out], profile)) ctx.addIssue({ code: 'custom', message: p.message });
    return out;
  }) as unknown as z.ZodType<Block<M>>;
}
