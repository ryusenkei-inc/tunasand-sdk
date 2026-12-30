import type { BlockContent, Code, Heading, List as MdList, ListItem as MdListItem, Paragraph, PhrasingContent, Root, RootContent, Table, TableRow } from 'mdast';
import type { ContainerDirective } from 'mdast-util-directive';
import { directiveFromMarkdown, directiveToMarkdown } from 'mdast-util-directive';
import { fromMarkdown as parse } from 'mdast-util-from-markdown';
import { gfmFromMarkdown, gfmToMarkdown } from 'mdast-util-gfm';
import { defaultHandlers, toMarkdown as stringify, type Handle } from 'mdast-util-to-markdown';
import { cjkFriendlyExtension } from 'micromark-extension-cjk-friendly';
import { directive } from 'micromark-extension-directive';
import { gfm } from 'micromark-extension-gfm';
import { jsonMarkdown, RESERVED_BLOCK_NAMES, RESERVED_INLINE_NAMES, type Attributes, type ComponentDef, type ComponentMarkdown } from './components.ts';
import { mergeStyle, sortMarks } from './inline.ts';
import { normalizeRich } from './normalize.ts';
import { type Align, type Block, type Body, type Cell, type HeadingLevel, type ImageAlign, type Inline, isTableCell, type Link, type List, type ListItem, type Mark, type Named, type Rich, type TextStyle } from './types.ts';

/* Markdown ⇄ 本文: mdast（Markdown の構文木）を経由、解析と出力のエスケープはライブラリ
   基本: CommonMark・GFM（表・取り消し線）
   日本語の太字・斜体: CJK の拡張で解析（CommonMark の規則では `**「太字」**の` を太字と認識しないため）
   - 出力: ライブラリが CommonMark のために文字参照にした日本語の文字を戻す（解析は CJK の拡張が前提）
   蛍光ペン・上付き・下付き・下線: `:mark[…]`・`:sup[…]`・`:sub[…]`・`:u[…]`
   文字の見た目: `:span[…]{color=… color-name=… bg=… bg-name=… size=… size-name=… styles="名前 名前"}`
   rel・target つきのリンク: `:link[…]{href=… rel=… target=_blank}`
   インラインのコンポーネント: `:名前[文字]{属性}`
   見出しの ID: `## 見出し {#id}`
   ブロックの属性: `:::block{…}` で1つのブロックを囲む
   - `#id`・`.表示の種類`
   - caption: 説明
   - cite・cite-href: 引用の出典
   - nohead: 見出しの行のない表
   - align: 段落と見出しの揃え、画像の横の位置
   - filename: コードのファイル名
   - href・rel・target: 画像のリンク
   属性つきのセルを持つ表: `:::table{caption=…}` の中に JSON のフェンス（GFM の表では結合などを表せないため）
   ファイル: `:::file{src=参照 label=…}`
   画像: `![代替テキスト](参照 "説明")` だけの段落
   HTML のブロック: コードのフェンス（言語は `=html`）
   コンポーネント: `:::名前{属性}` の囲み（内容は ComponentDef の markdown） */

/** マッパーの設定（media は画像の参照と Markdown の文字列の変換） */
export type MarkdownOptions<M> = Readonly<{
  media: Readonly<{ toSrc(media: M): string; fromSrc(src: string): M }>;
  components?: readonly ComponentDef<M>[];
}>;

const RAW_HTML = '=html';
const WRAPPER = 'block';
const INLINE_MARKS: Partial<Record<Mark, string>> = { mark: 'mark', sup: 'sup', sub: 'sub', underline: 'u' };
const SPAN = 'span';
const TABLE = 'table';
const FILE = 'file';
/** 文字の見た目の属性の名前（値・名前） */
const STYLE_ATTRS = { color: ['color', 'color-name'], background: ['bg', 'bg-name'], size: ['size', 'size-name'] } as const;

/** 文字の見た目を :span の属性に */
function styleAttributes(style: TextStyle): Attributes {
  const out: Record<string, string | undefined> = {};
  for (const [kind, [valueKey, nameKey]] of Object.entries(STYLE_ATTRS) as [keyof typeof STYLE_ATTRS, readonly [string, string]][]) {
    out[valueKey] = style[kind]?.value;
    out[nameKey] = style[kind]?.name;
  }
  if (style.styles?.length) out.styles = style.styles.join(' ');
  return compact(out);
}

/** :span の属性を文字の見た目に（なければ undefined） */
function styleOf(attrs: Attributes): TextStyle | undefined {
  const named = (valueKey: string, nameKey: string): Named | undefined => (attrs[valueKey] || attrs[nameKey] ? { ...(attrs[nameKey] ? { name: attrs[nameKey] } : {}), ...(attrs[valueKey] ? { value: attrs[valueKey] } : {}) } : undefined);
  const style: Record<string, unknown> = {};
  for (const [kind, [valueKey, nameKey]] of Object.entries(STYLE_ATTRS)) {
    const v = named(valueKey, nameKey);
    if (v) style[kind] = v;
  }
  const styles = attrs.styles?.split(/\s+/).filter(Boolean);
  if (styles?.length) style.styles = styles;
  return Object.keys(style).length ? (style as TextStyle) : undefined;
}

const markdownOf = <M>(options: MarkdownOptions<M>, name: string): ComponentMarkdown<M> =>
  options.components?.find((c) => c.name === name)?.markdown ?? (jsonMarkdown as ComponentMarkdown<M>);

const compact = (attrs: Record<string, string | undefined>): Attributes => Object.fromEntries(Object.entries(attrs).filter((e): e is [string, string] => e[1] !== undefined));

// 本文 → mdast

function textNodes(text: string): PhrasingContent[] {
  return text.split('\n').flatMap((part, i): PhrasingContent[] => [...(i ? [{ type: 'break' } as const] : []), ...(part ? [{ type: 'text', value: part } as const] : [])]);
}

function inlineToMd(inline: Inline): PhrasingContent[] {
  if (typeof inline === 'string') return textNodes(inline);
  if ('component' in inline) {
    if (RESERVED_INLINE_NAMES.has(inline.component)) throw new TypeError('reserved_name');
    return [{ type: 'textDirective', name: inline.component, attributes: { ...inline.props }, children: inline.text ? textNodes(inline.text) : [] }];
  }
  const marks = sortMarks(inline.marks);
  let nodes: PhrasingContent[] = marks.includes('code') ? [{ type: 'inlineCode', value: inline.text }] : textNodes(inline.text);
  // 内側から外側へ: 取り消し線・斜体・太字・蛍光ペンなど
  for (const mark of [...marks].reverse()) {
    if (mark === 'code') continue;
    const directiveName = INLINE_MARKS[mark];
    if (directiveName) nodes = [{ type: 'textDirective', name: directiveName, attributes: {}, children: nodes }];
    else nodes = [{ type: mark === 'strike' ? 'delete' : mark === 'em' ? 'emphasis' : 'strong', children: nodes } as PhrasingContent];
  }
  if (inline.style) nodes = [{ type: 'textDirective', name: SPAN, attributes: { ...styleAttributes(inline.style) }, children: nodes }];
  const link = inline.link;
  if (!link) return nodes;
  if (link.rel || link.target) return [{ type: 'textDirective', name: 'link', attributes: compact({ href: link.href, title: link.title, rel: link.rel, target: link.target }), children: nodes }];
  return [{ type: 'link', url: link.href, title: link.title ?? null, children: nodes }];
}

const richToMd = (rich: Rich): PhrasingContent[] => rich.flatMap(inlineToMd);

const wrap = (node: BlockContent, attrs: Record<string, string | undefined>): BlockContent => {
  const attributes = compact(attrs);
  return Object.keys(attributes).length ? ({ type: 'containerDirective', name: WRAPPER, attributes, children: [node] } satisfies ContainerDirective) : node;
};

function listToMd(list: List): MdList {
  return {
    type: 'list',
    ordered: Boolean(list.ordered),
    spread: false,
    children: list.items.map((item): MdListItem => ({ type: 'listItem', spread: false, children: [{ type: 'paragraph', children: richToMd(item.content) }, ...(item.children ? [listToMd(item.children)] : [])] })),
  };
}

function blockToMd<M>(block: Block<M>, options: MarkdownOptions<M>): BlockContent {
  switch (block.type) {
    case 'paragraph':
      return wrap({ type: 'paragraph', children: richToMd(block.content) }, { class: block.variant, align: block.align });
    case 'heading':
      return wrap({ type: 'heading', depth: block.level, children: richToMd(block.content), data: { id: block.id } }, { class: block.variant, align: block.align });
    case 'list':
      return wrap(listToMd(block), { class: block.variant });
    case 'quote':
      return wrap({ type: 'blockquote', children: block.content.map((rich): Paragraph => ({ type: 'paragraph', children: richToMd(rich) })) }, { class: block.variant, cite: block.cite?.label, 'cite-href': block.cite?.href });
    case 'code':
      return wrap({ type: 'code', lang: block.lang ?? null, value: block.code }, { class: block.variant, caption: block.caption, filename: block.filename });
    case 'image':
      return wrap({ type: 'paragraph', children: [{ type: 'image', url: options.media.toSrc(block.file), alt: block.alt ?? '', title: block.caption ?? null }] }, { class: block.variant, align: block.align, href: block.link?.href, rel: block.link?.rel, target: block.link?.target, title: block.link?.title });
    case 'table': {
      if (block.rows.some((r) => r.some(isTableCell))) {
        const json = JSON.stringify({ ...(block.head ? { head: block.head } : {}), rows: block.rows }, null, 1);
        return { type: 'containerDirective', name: TABLE, attributes: compact({ class: block.variant, caption: block.caption }), children: [{ type: 'code', lang: 'json', value: json }] } satisfies ContainerDirective;
      }
      const rows = block.rows as readonly (readonly Rich[])[];
      const width = Math.max(block.head?.length ?? 0, ...rows.map((r) => r.length));
      const row = (cells: readonly Rich[]): TableRow => ({ type: 'tableRow', children: Array.from({ length: width }, (_, i) => ({ type: 'tableCell', children: richToMd(cells[i] ?? []) })) });
      const table: Table = { type: 'table', align: [], children: [row(block.head ?? []), ...rows.map(row)] };
      return wrap(table, { class: block.variant, caption: block.caption, nohead: block.head ? undefined : '' });
    }
    case 'file':
      return { type: 'containerDirective', name: FILE, attributes: compact({ src: options.media.toSrc(block.file), label: block.label }), children: [] } satisfies ContainerDirective;
    case 'divider':
      return { type: 'thematicBreak' };
    case 'html':
      return { type: 'code', lang: RAW_HTML, value: block.html };
    case 'component': {
      if (RESERVED_BLOCK_NAMES.has(block.name)) throw Object.assign(new TypeError('reserved_name'), { code: block.name });
      const { attributes, content } = markdownOf(options, block.name).to(block.props);
      return { type: 'containerDirective', name: block.name, attributes: { ...attributes }, children: (content ?? []).map((b) => blockToMd(b, options)) };
    }
    default:
      throw Object.assign(new TypeError('unknown_block_type'), { code: (block as { type?: unknown }).type });
  }
}

const HEADING_ID = /\s*\{#([\w-]+)\}\s*$/;

const heading: Handle = (node: Heading & { data?: { id?: string } }, parent, state, info) => {
  const out = defaultHandlers.heading(node, parent, state, info);
  return node.data?.id ? `${out} {#${node.data.id}}` : out;
};

/** 本文を Markdown に（保存の形と違う値は TypeError） */
export function toMarkdown<M>(body: Body<M>, options: MarkdownOptions<M>): string {
  const root: Root = { type: 'root', children: body.map((b) => blockToMd(b, options)) };
  const markdown = stringify(root, { extensions: [gfmToMarkdown(), directiveToMarkdown()], handlers: { heading }, bullet: '-', emphasis: '*', strong: '*', fences: true, rule: '-', listItemIndent: 'one' });
  return markdown.replace(/&#x([0-9A-F]+);/g, (ref, hex: string) => (Number.parseInt(hex, 16) > 0x7f ? String.fromCodePoint(Number.parseInt(hex, 16)) : ref));
}

// mdast → 本文

const attributesOf = (node: { attributes?: Record<string, string | null | undefined> | null }): Attributes =>
  Object.fromEntries(Object.entries(node.attributes ?? {}).map(([k, v]) => [k, v ?? '']));

const plainText = (nodes: readonly PhrasingContent[]): string =>
  nodes.map((n) => ('value' in n ? n.value : n.type === 'break' ? '\n' : 'children' in n ? plainText(n.children as PhrasingContent[]) : '')).join('');

function mdToInline(nodes: readonly PhrasingContent[], marks: readonly Mark[] = [], link?: Link, style?: TextStyle): Inline[] {
  const extra = { ...(link ? { link } : {}), ...(style ? { style } : {}) };
  const text = (value: string): Inline => (marks.length || link || style ? { text: value, ...(marks.length ? { marks: sortMarks(marks) } : {}), ...extra } : value);
  return nodes.flatMap((node): Inline[] => {
    switch (node.type) {
      case 'text':
        return [text(node.value)];
      case 'break':
        return [text('\n')];
      case 'inlineCode':
        return [{ text: node.value, marks: sortMarks([...marks, 'code']), ...extra }];
      case 'strong':
        return mdToInline(node.children, [...marks, 'strong'], link, style);
      case 'emphasis':
        return mdToInline(node.children, [...marks, 'em'], link, style);
      case 'delete':
        return mdToInline(node.children, [...marks, 'strike'], link, style);
      case 'link':
        return mdToInline(node.children, marks, { href: node.url, ...(node.title ? { title: node.title } : {}) }, style);
      case 'textDirective': {
        const attrs = attributesOf(node);
        const mark = (Object.entries(INLINE_MARKS) as [Mark, string][]).find(([, name]) => name === node.name)?.[0];
        if (mark) return mdToInline(node.children, [...marks, mark], link, style);
        if (node.name === SPAN) return mdToInline(node.children, marks, link, mergeStyle(style, styleOf(attrs)));
        if (node.name === 'link') return mdToInline(node.children, marks, { href: attrs.href ?? '', ...(attrs.title ? { title: attrs.title } : {}), ...(attrs.rel ? { rel: attrs.rel } : {}), ...(attrs.target === '_blank' ? { target: '_blank' as const } : {}) }, style);
        const content = plainText(node.children);
        return [{ component: node.name, ...(Object.keys(attrs).length ? { props: attrs } : {}), ...(content ? { text: content } : {}) }];
      }
      case 'html':
        return [text(node.value)];
      default:
        return [text(plainText([node]))];
    }
  });
}

const mdToRich = (nodes: readonly PhrasingContent[]): Rich => normalizeRich(mdToInline(nodes));

function mdToList(node: MdList): List {
  const items = node.children.map((item): ListItem => {
    const paragraphs = item.children.filter((c): c is Paragraph => c.type === 'paragraph');
    const nested = item.children.find((c): c is MdList => c.type === 'list');
    const content = normalizeRich(paragraphs.flatMap((p, i) => [...(i ? ['\n'] : []), ...mdToInline(p.children)]));
    return { content, ...(nested ? { children: mdToList(nested) } : {}) };
  });
  return { type: 'list', ...(node.ordered ? { ordered: true } : {}), items };
}

function withAttributes<M>(block: Block<M>, attrs: Attributes): Block<M> {
  const variant = attrs.class ? { variant: attrs.class } : {};
  const align = attrs.align ? { align: attrs.align as Align } : {};
  switch (block.type) {
    case 'paragraph':
      return { ...block, ...variant, ...align };
    case 'list':
      return { ...block, ...variant };
    case 'heading':
      return { ...block, ...(attrs.id ? { id: attrs.id } : {}), ...variant, ...align };
    case 'quote':
      return { ...block, ...variant, ...(attrs.cite !== undefined ? { cite: { label: attrs.cite, ...(attrs['cite-href'] ? { href: attrs['cite-href'] } : {}) } } : {}) };
    case 'code':
      return { ...block, ...variant, ...(attrs.caption !== undefined ? { caption: attrs.caption } : {}), ...(attrs.filename !== undefined ? { filename: attrs.filename } : {}) };
    case 'image': {
      const link: Link | undefined = attrs.href ? { href: attrs.href, ...(attrs.title ? { title: attrs.title } : {}), ...(attrs.rel ? { rel: attrs.rel } : {}), ...(attrs.target === '_blank' ? { target: '_blank' as const } : {}) } : undefined;
      return { ...block, ...variant, ...(attrs.align ? { align: attrs.align as ImageAlign } : {}), ...(link ? { link } : {}) };
    }
    case 'table': {
      // 見出しの行なし: Markdown の表は見出しの行が必須のため、空の見出しの行を出力して解析で除去
      const { head: _, ...rest } = block;
      return { ...(attrs.nohead !== undefined ? rest : block), ...variant, ...(attrs.caption !== undefined ? { caption: attrs.caption } : {}) };
    }
    default:
      return block;
  }
}

function mdToBlock<M>(node: RootContent, options: MarkdownOptions<M>): Block<M> | null {
  switch (node.type) {
    case 'paragraph': {
      const [only] = node.children;
      if (node.children.length === 1 && only?.type === 'image') return { type: 'image', file: options.media.fromSrc(only.url), ...(only.alt ? { alt: only.alt } : {}), ...(only.title ? { caption: only.title } : {}) };
      return { type: 'paragraph', content: mdToRich(node.children) };
    }
    case 'heading': {
      const last = node.children.at(-1);
      const id = last?.type === 'text' ? last.value.match(HEADING_ID)?.[1] : undefined;
      const children = id && last?.type === 'text' ? [...node.children.slice(0, -1), { ...last, value: last.value.replace(HEADING_ID, '') }] : node.children;
      return { type: 'heading', level: node.depth as HeadingLevel, content: mdToRich(children), ...(id ? { id } : {}) };
    }
    case 'list':
      return mdToList(node);
    case 'blockquote':
      return { type: 'quote', content: node.children.filter((c): c is Paragraph => c.type === 'paragraph').map((p) => mdToRich(p.children)) };
    case 'code': {
      const code = node as Code;
      if (code.lang === RAW_HTML) return { type: 'html', html: code.value };
      return { type: 'code', code: code.value, ...(code.lang ? { lang: code.lang } : {}) };
    }
    case 'table': {
      const [head, ...rows] = node.children.map((row) => row.children.map((cell) => mdToRich(cell.children)));
      return { type: 'table', head: head ?? [], rows };
    }
    case 'thematicBreak':
      return { type: 'divider' };
    case 'html':
      return { type: 'html', html: node.value };
    case 'containerDirective':
    case 'leafDirective': {
      const attrs = attributesOf(node);
      if (node.name === TABLE && node.type === 'containerDirective') {
        const fence = node.children.find((c): c is Code => c.type === 'code');
        if (!fence) throw new Error('markdown_table_without_json');
        const parsed = JSON.parse(fence.value) as { head?: readonly Rich[]; rows?: readonly (readonly Cell[])[] };
        if (!Array.isArray(parsed.rows)) throw new Error('markdown_table_without_rows');
        return { type: 'table', ...(parsed.head ? { head: parsed.head } : {}), rows: parsed.rows.map((r: readonly Cell[]) => r.map((c: Cell): Cell => (isTableCell(c) ? c : normalizeRich(c)))), ...(attrs.caption !== undefined ? { caption: attrs.caption } : {}), ...(attrs.class ? { variant: attrs.class } : {}) };
      }
      if (node.name === FILE) {
        if (!attrs.src) throw new Error('markdown_file_without_src');
        return { type: 'file', file: options.media.fromSrc(attrs.src), ...(attrs.label ? { label: attrs.label } : {}) };
      }
      const children = node.type === 'containerDirective' ? node.children.map((c) => mdToBlock(c, options)).filter((b): b is Block<M> => b !== null) : [];
      if (node.name === WRAPPER) {
        if (children.length !== 1) throw new Error('markdown_wrapper_not_single');
        return withAttributes(children[0]!, attrs);
      }
      return { type: 'component', name: node.name, props: markdownOf(options, node.name).from(attrs, children) };
    }
    case 'definition':
      return null;
    default:
      throw Object.assign(new Error('markdown_unsupported'), { code: node.type });
  }
}

/** Markdown を本文に（解析できない構文は例外） */
export function fromMarkdown<M>(markdown: string, options: MarkdownOptions<M>): Body<M> {
  const root = parse(markdown, { extensions: [gfm(), directive(), cjkFriendlyExtension()], mdastExtensions: [gfmFromMarkdown(), directiveFromMarkdown()] });
  return root.children.map((n) => mdToBlock(n, options)).filter((b): b is Block<M> => b !== null);
}

