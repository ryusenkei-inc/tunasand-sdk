import type { ComponentDef } from './components.ts';
import { isSafeHref, unsafeHrefMessage } from './href.ts';
import { richTextProblemText as text, guideText } from './problems.ts';
import { type Block, type Body, type Cell, type HeadingLevel, isTableCell, type List, type Mark, type Rich, STYLE_KINDS, type TextStyle } from './types.ts';

/* 本文の設定: 本文の項目で使用できるブロック・見出しの段階・装飾・コンポーネント
   用途: 同じ定義から作成
   - describeMarkdown: 書き手と AI への Markdown の説明
   - checkRichText: 保存の前の検査
   ブロックの項目がないもの: 使用不可（段落は常に使用可） */

/** 本文の設定 */
export type RichTextProfile = Readonly<{
  headings: readonly HeadingLevel[];
  marks: readonly Mark[];
  /** 装飾の重ね掛けと装飾つきのリンク（既定は可） */
  combine_marks?: boolean;
  /** リンクの rel（なしは rel なしのリンクだけ） */
  link_rels?: readonly string[];
  /** 装飾・リンク・インラインのコンポーネントを使用できない場所 */
  plain?: readonly ('heading' | 'table_head')[];
  /** リンクを別のタブで開く指定（既定は不可） */
  link_targets?: true;
  /** 文字の見た目（色・背景・大きさは名前の宣言、項目がないものは使用不可、styles は使える名前のついた装飾。一覧はプロジェクトに1つ、resolveProfile） */
  text_style?: Readonly<{ color?: readonly NamedValue[]; background?: readonly NamedValue[]; size?: readonly NamedValue[]; styles?: readonly NamedStyle[] }>;
  /** 段落と見出しの揃え */
  align?: true;
  list?: Readonly<{ ordered: boolean; nested: boolean; variants?: readonly string[] }>;
  quote?: Readonly<{ multiple: boolean; cite: boolean }>;
  /** コード（filename はファイル名、componentLangs はコンポーネントで書く言語とコンポーネントの名前、例: mermaid は図、その言語のフェンスだけのコードは不可） */
  code?: Readonly<{ caption: boolean; filename?: boolean; component_langs?: Readonly<Record<string, string>> }>;
  /** 画像（link は画像のリンク、align は横の位置） */
  image?: Readonly<{ variants?: readonly string[]; link?: boolean; align?: boolean }>;
  /** 表（cells は属性つきのセル: 見出しのセル・結合・揃え・複数の段落） */
  table?: Readonly<{ head: 'required' | 'optional'; caption: 'required' | 'optional' | 'none'; cells?: boolean }>;
  /** ファイル（実体の参照とリンクの文字） */
  file?: true;
  divider?: true;
  html?: true;
  /** 使用できるコンポーネントの名前（ブロック・インライン） */
  components: readonly string[];
}>;

/** 名前のついた値の宣言（label はワークスペースの表示名、value はサイトが対応を持たないときの既定の CSS の値） */
export type NamedValue = Readonly<{ name: string; label: string; value?: string }>;

/** 名前のついた装飾の宣言（見せ方はサイトが名前で決める） */
export type NamedStyle = Readonly<{ name: string; label: string }>;

/**
 * 保存する本文の設定（項目の定義の profile）
 * - text_style.styles は、プロジェクトの装飾の一覧（スキーマの text_styles）を使えるか（true）だけを持ち、項目ごとの一覧を持たない
 */
export type StoredRichTextProfile = Omit<RichTextProfile, 'text_style'> & Readonly<{ text_style?: Omit<NonNullable<RichTextProfile['text_style']>, 'styles'> & Readonly<{ styles?: true }> }>;

/** 保存する本文の設定を、プロジェクトの装飾の一覧で使う形に（本文の設定を読む側はこの関数を通す） */
export function resolveProfile(stored: StoredRichTextProfile, styles: readonly NamedStyle[] | undefined): RichTextProfile {
  const { text_style, ...rest } = stored;
  if (!text_style) return rest;
  const { styles: allowed, ...kinds } = text_style;
  return { ...rest, text_style: { ...kinds, ...(allowed && { styles: styles ?? [] }) } };
}

/** 本文の設定に合わない箇所（index は本文のブロックの位置、0から） */
type RichTextProblem = Readonly<{ index: number; message: string }>;

const MARKS: readonly Mark[] = ['strong', 'em', 'code', 'strike', 'mark', 'sup', 'sub', 'underline'];

/* 元の CSS の値: 描画で style 属性に入るため、色と大きさの形だけを許す（式・`url()`・区切りの記号を通さない） */
const CSS_COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.%\s,/]+\)|hsla?\(\s*[\d.%\sdeg,/]+\)|[a-z]{3,20})$/i;
const CSS_SIZE = /^(\d{1,4}(\.\d{1,3})?(%|px|em|rem|pt)|xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)$/i;

/** 元の CSS の値として描画してよいか（kind は色か大きさ） */
export const isSafeCssValue = (kind: 'color' | 'background' | 'size', value: string): boolean => (kind === 'size' ? CSS_SIZE : CSS_COLOR).test(value.trim());

/** 本文を設定で検査（合わない箇所をすべて返却） */
export function checkRichText<M>(body: Body<M>, profile: RichTextProfile): RichTextProblem[] {
  const problems: RichTextProblem[] = [];
  const allowedMarks = new Set(profile.marks);
  body.forEach((block, index) => {
    const add = (message: string) => problems.push({ index, message });
    const rich = (r: Rich, plain = false) => {
      for (const inline of r) {
        if (typeof inline === 'string') continue;
        if ('component' in inline) {
          if (plain) add(text('inline_component_here'));
          else if (!profile.components.includes(inline.component)) add(text('inline_component_unavailable', { name: inline.component }));
          continue;
        }
        if (plain && (inline.marks?.length || inline.link)) add(text('marks_here'));
        for (const m of inline.marks ?? []) if (!allowedMarks.has(m)) add(text('mark_unavailable', { mark: m }));
        if (profile.combine_marks === false && (inline.marks?.length ?? 0) + (inline.link ? 1 : 0) > 1) add(text('marks_combined'));
        if (inline.link?.rel && !profile.link_rels?.includes(inline.link.rel)) add(text('link_rel_unavailable', { rel: inline.link.rel }));
        if (inline.link?.target && !profile.link_targets) add(text('link_target_unavailable'));
        if (inline.link && !isSafeHref(inline.link.href)) add(unsafeHrefMessage(inline.link.href));
        if (inline.style) textStyle(inline.style, plain);
      }
    };
    const textStyle = (style: TextStyle, plain: boolean) => {
      if (plain) add(text('text_style_here'));
      for (const kind of STYLE_KINDS) {
        const v = style[kind];
        if (!v) continue;
        const declared = profile.text_style?.[kind];
        if (!declared) add(text('style_unavailable', { kind }));
        else if (v.name && !declared.some((d) => d.name === v.name)) add(text('style_name_unknown', { kind, name: v.name }));
        if (!v.name && !v.value) add(text('style_empty', { kind }));
        if (v.value && !isSafeCssValue(kind, v.value)) add(text('style_value_unsafe', { kind, value: v.value }));
      }
      for (const name of style.styles ?? []) if (!profile.text_style?.styles?.some((d) => d.name === name)) add(text('named_style_unknown', { name }));
    };
    const align = (a: string | undefined) => {
      if (a && !profile.align) add(text('align_unavailable'));
    };
    const cell = (c: Cell, head: boolean) => {
      if (isTableCell(c)) {
        if (!profile.table?.cells) add(text('table_cells_unavailable'));
        if ((c.colspan ?? 1) < 1 || (c.rowspan ?? 1) < 1) add(text('table_span_invalid'));
        c.content.forEach((r) => rich(r, (head || Boolean(c.header)) && profile.plain?.includes('table_head')));
      } else rich(c, head && profile.plain?.includes('table_head'));
    };
    const variant = (v: string | undefined, allowed: readonly string[] = []) => {
      if (v && !allowed.includes(v)) add(text('variant_unavailable', { variant: v }));
    };
    const b = block as Block<M>;
    switch (b.type) {
      case 'paragraph':
        variant(b.variant);
        align(b.align);
        rich(b.content);
        break;
      case 'heading':
        if (!profile.headings.includes(b.level)) add(text('heading_unavailable', { level: b.level, levels: profile.headings.join(', ') }));
        variant(b.variant);
        align(b.align);
        rich(b.content, profile.plain?.includes('heading'));
        break;
      case 'list': {
        const p = profile.list;
        if (!p) {
          add(text('list_unavailable'));
          break;
        }
        if (!p.nested && b.items.some((i) => i.children)) add(text('list_nested_unavailable'));
        const list = (l: List) => {
          if (l.ordered && !p.ordered) add(text('list_ordered_unavailable'));
          variant(l.variant, p.variants);
          l.items.forEach((i) => {
            rich(i.content);
            if (i.children) list(i.children);
          });
        };
        list(b);
        break;
      }
      case 'quote': {
        const p = profile.quote;
        if (!p) {
          add(text('quote_unavailable'));
          break;
        }
        if (!p.multiple && b.content.length > 1) add(text('quote_single'));
        if (!p.cite && b.cite) add(text('quote_cite_unavailable'));
        if (b.cite?.href && !isSafeHref(b.cite.href)) add(unsafeHrefMessage(b.cite.href));
        variant(b.variant);
        b.content.forEach((r) => rich(r));
        break;
      }
      case 'code':
        if (!profile.code) add(text('code_unavailable'));
        else if (!profile.code.caption && b.caption) add(text('code_caption_unavailable'));
        else if (!profile.code.filename && b.filename) add(text('code_filename_unavailable'));
        else if (b.lang && profile.code.component_langs?.[b.lang]) add(text('code_component_lang', { lang: b.lang, component: profile.code.component_langs[b.lang]! }));
        variant(b.variant);
        break;
      case 'image':
        if (!profile.image) add(text('image_unavailable'));
        else {
          if (b.link && !profile.image.link) add(text('image_link_unavailable'));
          if (b.link && !isSafeHref(b.link.href)) add(unsafeHrefMessage(b.link.href));
          if (b.align && !profile.image.align) add(text('image_align_unavailable'));
        }
        variant(b.variant, profile.image?.variants);
        break;
      case 'file':
        if (!profile.file) add(text('file_unavailable'));
        break;
      case 'table': {
        const p = profile.table;
        if (!p) {
          add(text('table_unavailable'));
          break;
        }
        if (p.head === 'required' && !b.head) add(text('table_head_required'));
        if (p.caption === 'required' && !b.caption) add(text('table_caption_required'));
        if (p.caption === 'none' && b.caption) add(text('table_caption_unavailable'));
        variant(b.variant);
        b.head?.forEach((r) => rich(r, profile.plain?.includes('table_head')));
        b.rows.forEach((row) => row.forEach((c) => cell(c, false)));
        break;
      }
      case 'divider':
        if (!profile.divider) add(text('divider_unavailable'));
        break;
      case 'html':
        if (!profile.html) add(text('html_unavailable'));
        break;
      case 'component':
        if (!profile.components.includes(b.name)) add(text('component_unavailable', { name: b.name }));
        break;
    }
  });
  return problems;
}

/** 書き手と AI への Markdown の説明（使用できるものを記法の例つきで列挙し、使用できないものは末尾、mediaExample は画像の参照の例） */
export function describeMarkdown<M>(profile: RichTextProfile, components: readonly ComponentDef<M>[] = [], mediaExample: string = guideText('imageSource')): string {
  const sep = guideText('separator');
  const yes = (v: unknown) => (v ? 'yes' : 'no');
  const plain = (where: 'heading' | 'table_head') => yes(profile.plain?.includes(where));
  const variants = (v?: readonly string[]) => (v?.length ? guideText('variants', { syntax: v.map((x) => `:::block{.${x}}`).join(sep) }) : '');
  const lines: string[] = [guideText('title')];
  lines.push(guideText('heading', { examples: profile.headings.map((level) => guideText('headingExample', { hashes: '#'.repeat(level), level })).join(sep), plain: plain('heading') }));
  lines.push(guideText('paragraph'));
  if (profile.list) lines.push(guideText('list', { ordered: yes(profile.list.ordered), nested: yes(profile.list.nested), variants: variants(profile.list.variants) }));
  if (profile.quote) lines.push(guideText('quote', { multiple: yes(profile.quote.multiple), cite: yes(profile.quote.cite) }));
  if (profile.code) lines.push(guideText('code', { caption: yes(profile.code.caption) }));
  for (const [lang, component] of Object.entries(profile.code?.component_langs ?? {})) lines.push(guideText('codeComponentLang', { lang, component }));
  if (profile.image) lines.push(guideText('image', { source: mediaExample, variants: variants(profile.image.variants) }));
  if (profile.table) lines.push(guideText('table', { head: profile.table.head === 'required' ? 'required' : 'optional', plain: plain('table_head'), caption: profile.table.caption }));
  if (profile.table?.cells) lines.push(guideText('tableCells'));
  if (profile.image?.link || profile.image?.align) {
    const attrs = [profile.image.link ? 'href="https://…"' : '', profile.image.align ? 'align=left|center|right' : ''].filter(Boolean).join(' ');
    lines.push(guideText('imageAttrs', { what: profile.image.link && profile.image.align ? 'both' : profile.image.link ? 'link' : 'align', attrs }));
  }
  if (profile.code?.filename) lines.push(guideText('codeFilename'));
  if (profile.file) lines.push(guideText('file'));
  if (profile.align) lines.push(guideText('align'));
  if (profile.divider) lines.push(guideText('divider'));
  if (profile.html) lines.push(guideText('html'));
  const combine = profile.combine_marks === false ? 'no' : 'yes';
  lines.push(guideText('marks', { syntax: profile.marks.map((mark) => guideText('markSyntax', { mark })).join(sep), combine }));
  const ts = profile.text_style;
  if (ts) {
    const names = (kind: 'color' | 'background' | 'size', key: string) => (ts[kind] ? `${guideText('styleValue', { key })}${ts[kind]!.length ? `${sep}${key}-name=${ts[kind]!.map((d) => d.name).join('|')}` : ''}` : '');
    const attrs = [names('color', 'color'), names('background', 'bg'), names('size', 'size'), ts.styles?.length ? guideText('styleNames', { names: ts.styles.map((d) => d.name).join(' ') }) : ''].filter(Boolean);
    lines.push(guideText('text_style', { attrs: attrs.join(guideText('listSeparator')) }));
  }
  lines.push(guideText('link', { rels: profile.link_rels?.length ? profile.link_rels.join('|') : 'none', target: yes(profile.link_targets), combine }));
  for (const c of components.filter((c) => profile.components.includes(c.name))) {
    const example = c.example ? `\n${guideText('componentExample', { example: c.example.replaceAll('\n', '\n  ') })}` : '';
    lines.push(guideText('component', { inline: yes(c.inline), name: c.name, description: c.description ?? '' }) + example);
  }
  const unused = [
    ...([1, 2, 3, 4, 5, 6] as const).filter((level) => !profile.headings.includes(level)).map((level) => guideText('unusedHeading', { level })),
    ...MARKS.filter((m) => !profile.marks.includes(m)).map((mark) => guideText('mark', { mark })),
    ...(['list', 'quote', 'code', 'image', 'table', 'divider', 'html'] as const).filter((block) => !profile[block]).map((block) => guideText('unusedBlock', { block })),
  ];
  if (unused.length) lines.push(guideText('unused', { items: unused.join(sep) }));
  return lines.join('\n');
}
