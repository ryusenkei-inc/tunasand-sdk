import { embedSrcOf, type EmbedProvider } from './embed.ts';
import { isSafeHref } from './href.ts';
import { MARK_HTML_TAGS, sortMarks } from './inline.ts';
import { isSafeCssValue } from './profile.ts';
import { type Block, type Body, type Cell, type ComponentBlock, type Inline, isTableCell, type Link, type List, type Rich, type TextStyle } from './types.ts';

/* 本文 → HTML: サイトがブロックの JSON を自分で解釈しなくて済むようにする描画（公開の SDK の @tunasand/sdk/rich-text）
   文字と属性: すべてエスケープ、リンク先は isSafeHref、色と大きさの値は isSafeCssValue を通ったものだけ
   色・背景・大きさ: 名前があれば options.named の対応、なければ元の値
   名前のついた装飾: class（options.styleClass、既定は名前のまま）
   埋め込み: 決まったサービスの https の URL だけを、制限つきの iframe で（iframe の HTML は本文に持たない）
   HTML のブロック: 既定は描画しない（allowHtml で生のまま、サイトが無害化に責任を持つとき）
   コンポーネント: options.component が文字列を返せばそれ、null なら既定（link-card・embed・gallery、ほかは描画しない） */

/** 画像の描画の値 */
export type RenderedImage = Readonly<{ url: string; width?: number; height?: number; alt?: string }>;

/** 描画の設定 */
export type RenderOptions<M> = Readonly<{
  /** 画像の URL と寸法（null は描画しない） */
  image(media: M): RenderedImage | null;
  /** ファイルの URL（なし・null は描画しない） */
  file?(media: M): Readonly<{ url: string }> | null;
  /** 名前に対応する CSS の値（undefined は元の値） */
  named?(kind: 'color' | 'background' | 'size', name: string): string | undefined;
  /** 名前のついた装飾の class */
  styleClass?(name: string): string;
  /** コンポーネントの描画（null は既定の描画） */
  component?(block: ComponentBlock, render: (body: Body<M>) => string): string | null;
  /** インラインのコンポーネントの描画（null は中の文字） */
  inlineComponent?(component: string, props: Readonly<Record<string, string>>, text: string): string | null;
  /** HTML のブロックを生のまま描画 */
  allowHtml?: boolean;
}>;

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
const attrs = (pairs: Readonly<Record<string, string | number | undefined | null | false>>): string =>
  Object.entries(pairs)
    .filter(([, v]) => v !== undefined && v !== null && v !== false && v !== '')
    .map(([k, v]) => ` ${k}="${esc(String(v))}"`)
    .join('');

const CSS_PROPERTY = { color: 'color', background: 'background-color', size: 'font-size' } as const;

/** iframe の許可（サービスの再生に要るものだけ） */
const EMBED_SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-presentation';
const EMBED_ALLOW = 'encrypted-media; picture-in-picture; fullscreen';

/** 本文を HTML に */
export function richTextToHtml<M>(body: Body<M>, options: RenderOptions<M>): string {
  const styleAttr = (style: TextStyle): string => {
    const decls = (Object.keys(CSS_PROPERTY) as (keyof typeof CSS_PROPERTY)[]).flatMap((kind) => {
      const v = style[kind];
      if (!v) return [];
      const value = (v.name ? options.named?.(kind, v.name) : undefined) ?? v.value;
      return value && isSafeCssValue(kind, value) ? [`${CSS_PROPERTY[kind]}: ${value}`] : [];
    });
    const classes = (style.styles ?? []).map((n) => options.styleClass?.(n) ?? n);
    return attrs({ class: classes.join(' '), style: decls.join('; ') });
  };

  const linkOpen = (link: Link): string | null =>
    isSafeHref(link.href) ? `<a${attrs({ href: link.href, title: link.title, target: link.target, rel: link.target ? [...new Set([...(link.rel?.split(/\s+/) ?? []), 'noopener'])].join(' ') : link.rel })}>` : null;

  const inline = (i: Inline): string => {
    if (typeof i === 'string') return esc(i).replaceAll('\n', '<br>');
    if ('component' in i) {
      const custom = options.inlineComponent?.(i.component, i.props ?? {}, i.text ?? '');
      return custom ?? esc(i.text ?? '');
    }
    let html = esc(i.text).replaceAll('\n', '<br>');
    for (const m of sortMarks(i.marks).reverse()) html = `<${MARK_HTML_TAGS[m]}>${html}</${MARK_HTML_TAGS[m]}>`;
    if (i.style) {
      const a = styleAttr(i.style);
      if (a) html = `<span${a}>${html}</span>`;
    }
    if (i.link) {
      const open = linkOpen(i.link);
      if (open) html = `${open}${html}</a>`;
    }
    return html;
  };
  const rich = (r: Rich): string => r.map(inline).join('');

  const list = (l: List): string => {
    const tag = l.ordered ? 'ol' : 'ul';
    return `<${tag}${attrs({ class: l.variant })}>${l.items.map((item) => `<li>${rich(item.content)}${item.children ? list(item.children) : ''}</li>`).join('')}</${tag}>`;
  };

  const cell = (c: Cell, header: boolean): string => {
    if (!isTableCell(c)) return `<${header ? 'th' : 'td'}>${rich(c)}</${header ? 'th' : 'td'}>`;
    const tag = c.header || header ? 'th' : 'td';
    const content = c.content.length > 1 ? c.content.map((p) => `<p>${rich(p)}</p>`).join('') : rich(c.content[0] ?? []);
    return `<${tag}${attrs({ colspan: c.colspan, rowspan: c.rowspan, style: c.align ? `text-align: ${c.align}` : undefined })}>${content}</${tag}>`;
  };

  const imageHtml = (media: M, alt: string | undefined): string | null => {
    const img = options.image(media);
    if (!img || !isSafeHref(img.url)) return null;
    return `<img${attrs({ src: img.url, width: img.width, height: img.height, alt: alt ?? img.alt ?? '', loading: 'lazy' })}>`;
  };

  const component = (b: ComponentBlock): string => {
    const custom = options.component?.(b, render);
    if (custom !== null && custom !== undefined) return custom;
    const p = (b.props ?? {}) as Record<string, unknown>;
    switch (b.name) {
      case 'embed': {
        const provider = p.provider as EmbedProvider;
        const id = typeof p.id === 'string' ? p.id : '';
        if (!id) return '';
        const src = embedSrcOf({ provider, id, ...(typeof p.start === 'number' ? { start: p.start } : {}) });
        return `<div${attrs({ class: 'embed', 'data-provider': provider })}><iframe${attrs({ src, title: typeof p.title === 'string' ? p.title : provider, width: p.width as number | undefined, height: p.height as number | undefined, loading: 'lazy', sandbox: EMBED_SANDBOX, allow: EMBED_ALLOW, referrerpolicy: 'strict-origin-when-cross-origin' })}></iframe></div>`;
      }
      case 'link-card': {
        const href = typeof p.href === 'string' ? p.href : undefined;
        if (!href || !isSafeHref(href)) return '';
        const image = p.image ? imageHtml(p.image as M, '') : null;
        const text = (cls: string, v: unknown) => (typeof v === 'string' && v ? `<span${attrs({ class: cls })}>${esc(v)}</span>` : '');
        return `<a${attrs({ class: 'link-card', href })}>${image ?? ''}${text('link-card-title', p.title)}${text('link-card-desc', p.desc)}${text('link-card-site', p.site)}</a>`;
      }
      case 'gallery': {
        const items = Array.isArray(p.items) ? (p.items as { file: M; caption?: string }[]) : [];
        return `<div class="gallery">${items.map((i) => `<figure>${imageHtml(i.file, undefined) ?? ''}${i.caption ? `<figcaption>${esc(i.caption)}</figcaption>` : ''}</figure>`).join('')}</div>`;
      }
      default:
        return '';
    }
  };

  const block = (b: Block<M>): string => {
    switch (b.type) {
      case 'paragraph':
        return `<p${attrs({ class: b.variant, style: b.align ? `text-align: ${b.align}` : undefined })}>${rich(b.content)}</p>`;
      case 'heading':
        return `<h${b.level}${attrs({ id: b.id, class: b.variant, style: b.align ? `text-align: ${b.align}` : undefined })}>${rich(b.content)}</h${b.level}>`;
      case 'list':
        return list(b);
      case 'quote': {
        const cite = b.cite ? `<cite>${b.cite.href && isSafeHref(b.cite.href) ? `<a${attrs({ href: b.cite.href })}>${esc(b.cite.label)}</a>` : esc(b.cite.label)}</cite>` : '';
        return `<blockquote${attrs({ class: b.variant })}>${b.content.map((p) => `<p>${rich(p)}</p>`).join('')}${cite}</blockquote>`;
      }
      case 'code': {
        const pre = `<pre${attrs({ 'data-filename': b.filename })}><code${attrs({ class: b.lang ? `language-${b.lang}` : undefined })}>${esc(b.code)}</code></pre>`;
        return b.caption ? `<figure${attrs({ class: b.variant })}>${pre}<figcaption>${esc(b.caption)}</figcaption></figure>` : pre;
      }
      case 'image': {
        const img = imageHtml(b.file, b.alt);
        if (!img) return '';
        const open = b.link ? linkOpen(b.link) : null;
        return `<figure${attrs({ class: b.variant, style: b.align ? `text-align: ${b.align}` : undefined })}>${open ? `${open}${img}</a>` : img}${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`;
      }
      case 'table': {
        const head = b.head ? `<thead><tr>${b.head.map((h) => cell(h, true)).join('')}</tr></thead>` : '';
        const rows = `<tbody>${b.rows.map((r) => `<tr>${r.map((c) => cell(c, false)).join('')}</tr>`).join('')}</tbody>`;
        return `<table${attrs({ class: b.variant })}>${b.caption ? `<caption>${esc(b.caption)}</caption>` : ''}${head}${rows}</table>`;
      }
      case 'file': {
        const f = options.file?.(b.file);
        if (!f || !isSafeHref(f.url)) return '';
        return `<p class="file"><a${attrs({ href: f.url })}>${esc(b.label ?? f.url)}</a></p>`;
      }
      case 'divider':
        return '<hr>';
      case 'html':
        return options.allowHtml ? b.html : '';
      case 'component':
        return component(b);
    }
  };

  const render = (blocks: Body<M>): string => blocks.map(block).join('');
  return render(body);
}
