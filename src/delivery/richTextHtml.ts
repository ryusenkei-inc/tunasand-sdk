import type { _Schema0 as List, TunasandRichText } from '../gen/rich-text.ts';

/* 本文 → HTML: サイトとアプリがブロックの JSON を自分で解釈しなくて済むようにする描画
   型: 本文の値の JSON Schema（@tunasand/spec の schemas/rich-text.schema.json）から生成した型
   文字と属性: すべてエスケープ、リンク先は許可する形だけ、色と大きさの値は CSS の値の形だけ
   色・背景・大きさ: 名前があれば options.named の対応、なければ元の値
   名前のついた装飾: class（options.styleClass、既定は名前のまま）
   埋め込み: 決まったサービスの https の URL だけを、制限つきの iframe で（iframe の HTML は本文に持たない）
   HTML のブロック: 既定は描画しない（allowHtml で生のまま、サイトが無害化に責任を持つとき）
   コンポーネント: options.component が文字列を返せばそれ、null なら既定（link-card・embed・gallery、ほかは描画しない） */

/** 本文の値（ブロックの並び） */
export type Body = TunasandRichText;
export type Block = Body[number];
export type ComponentBlock = Extract<Block, { type: 'component' }>;
/** 本文が指すファイル（保存の値は ID、配信の値は実体） */
export type BodyFile = Extract<Block, { type: 'image' }>['file'];
type Rich = Extract<Block, { type: 'paragraph' }>['content'];
type Inline = Rich[number];
type TextInline = Exclude<Inline, string | { component: string }>;
type Link = NonNullable<TextInline['link']>;
type TextStyle = NonNullable<TextInline['style']>;
type Cell = NonNullable<Extract<Block, { type: 'table' }>['rows']>[number][number];
type Mark = NonNullable<TextInline['marks']>[number];

/** 画像の描画の値 */
export type RenderedImage = Readonly<{ url: string; width?: number; height?: number; alt?: string }>;

/** 描画の設定 */
export type RenderOptions = Readonly<{
  /** 画像の URL と寸法（null は描画しない） */
  image(file: BodyFile): RenderedImage | null;
  /** ファイルの URL（なし・null は描画しない） */
  file?(file: BodyFile): Readonly<{ url: string }> | null;
  /** 名前に対応する CSS の値（undefined は元の値） */
  named?(kind: 'color' | 'background' | 'size', name: string): string | undefined;
  /** 名前のついた装飾の class */
  styleClass?(name: string): string;
  /** コンポーネントの描画（null は既定の描画） */
  component?(block: ComponentBlock, render: (body: Body) => string): string | null;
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

/** リンク先として描画する形（https://・http://・mailto:・サイト内のパス /…・ページ内 #…。// と /\ はほかのホスト） */
const SAFE_HREF = /^(?:https?:\/\/|mailto:|#|\/(?![/\\]))/i;
const isSafeHref = (href: string): boolean => SAFE_HREF.test(href);

const CSS_COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.%\s,/]+\)|hsla?\(\s*[\d.%\sdeg,/]+\)|[a-z]{3,20})$/i;
const CSS_SIZE = /^(\d{1,4}(\.\d{1,3})?(%|px|em|rem|pt)|xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)$/i;
const isSafeCssValue = (kind: 'color' | 'background' | 'size', value: string): boolean => (kind === 'size' ? CSS_SIZE : CSS_COLOR).test(value.trim());

const CSS_PROPERTY = { color: 'color', background: 'background-color', size: 'font-size' } as const;

/** 装飾の順序（外側から内側）と HTML の要素 */
const MARK_ORDER = ['strong', 'em', 'strike', 'underline', 'mark', 'sup', 'sub', 'code'] as const satisfies readonly Mark[];
const MARK_HTML_TAGS = { strong: 'strong', em: 'em', code: 'code', strike: 's', mark: 'mark', sup: 'sup', sub: 'sub', underline: 'u' } as const satisfies Record<Mark, string>;

/** 埋め込みの iframe の URL（サービスと ID から組み立てる、X と Instagram は埋め込みのページ。知らないサービスは null） */
function embedSrcOf(provider: unknown, id: string, start: number | undefined): `https://${string}` | null {
  const path = encodeURIComponent(id).replaceAll('%2F', '/');
  switch (provider) {
    case 'youtube':
      return `https://www.youtube-nocookie.com/embed/${path}${start ? `?start=${start}` : ''}`;
    case 'vimeo':
      return `https://player.vimeo.com/video/${path}${start ? `#t=${start}s` : ''}`;
    case 'x':
      return `https://platform.twitter.com/embed/Tweet.html?id=${path}`;
    case 'instagram':
      return `https://www.instagram.com/p/${path}/embed`;
    case 'spotify':
      return `https://open.spotify.com/embed/${path}`;
    case 'apple-podcasts': {
      const [show, episode] = id.split('-');
      return `https://embed.podcasts.apple.com/podcast/${encodeURIComponent(show ?? '')}${episode ? `?i=${encodeURIComponent(episode)}` : ''}`;
    }
    default:
      return null;
  }
}

/** iframe の許可（サービスの再生に要るものだけ） */
const EMBED_SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-presentation';
const EMBED_ALLOW = 'encrypted-media; picture-in-picture; fullscreen';

/** 本文を HTML に */
export function richTextToHtml(body: Body, options: RenderOptions): string {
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
    for (const m of MARK_ORDER.filter((m) => i.marks?.includes(m)).reverse()) html = `<${MARK_HTML_TAGS[m]}>${html}</${MARK_HTML_TAGS[m]}>`;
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

  const cell = (c: Cell | Rich, header: boolean): string => {
    if (Array.isArray(c)) return `<${header ? 'th' : 'td'}>${rich(c)}</${header ? 'th' : 'td'}>`;
    const tag = c.header || header ? 'th' : 'td';
    const content = c.content.length > 1 ? c.content.map((p) => `<p>${rich(p)}</p>`).join('') : rich(c.content[0] ?? []);
    return `<${tag}${attrs({ colspan: c.colspan, rowspan: c.rowspan, style: c.align ? `text-align: ${c.align}` : undefined })}>${content}</${tag}>`;
  };

  const imageHtml = (file: BodyFile, alt: string | undefined): string | null => {
    const img = options.image(file);
    if (!img || !isSafeHref(img.url)) return null;
    return `<img${attrs({ src: img.url, width: img.width, height: img.height, alt: alt ?? img.alt ?? '', loading: 'lazy' })}>`;
  };

  const component = (b: ComponentBlock): string => {
    const custom = options.component?.(b, render);
    if (custom !== null && custom !== undefined) return custom;
    const p = (b.props ?? {}) as Record<string, unknown>;
    switch (b.name) {
      case 'embed': {
        const id = typeof p.id === 'string' ? p.id : '';
        const src = id ? embedSrcOf(p.provider, id, typeof p.start === 'number' ? p.start : undefined) : null;
        if (!src) return '';
        const provider = String(p.provider);
        return `<div${attrs({ class: 'embed', 'data-provider': provider })}><iframe${attrs({ src, title: typeof p.title === 'string' ? p.title : provider, width: p.width as number | undefined, height: p.height as number | undefined, loading: 'lazy', sandbox: EMBED_SANDBOX, allow: EMBED_ALLOW, referrerpolicy: 'strict-origin-when-cross-origin' })}></iframe></div>`;
      }
      case 'link-card': {
        const href = typeof p.href === 'string' ? p.href : undefined;
        if (!href || !isSafeHref(href)) return '';
        const image = p.image ? imageHtml(p.image as BodyFile, '') : null;
        const text = (cls: string, v: unknown) => (typeof v === 'string' && v ? `<span${attrs({ class: cls })}>${esc(v)}</span>` : '');
        return `<a${attrs({ class: 'link-card', href })}>${image ?? ''}${text('link-card-title', p.title)}${text('link-card-desc', p.desc)}${text('link-card-site', p.site)}</a>`;
      }
      case 'gallery': {
        const items = Array.isArray(p.items) ? (p.items as { file: BodyFile; caption?: string }[]) : [];
        return `<div class="gallery">${items.map((i) => `<figure>${imageHtml(i.file, undefined) ?? ''}${i.caption ? `<figcaption>${esc(i.caption)}</figcaption>` : ''}</figure>`).join('')}</div>`;
      }
      default:
        return '';
    }
  };

  const block = (b: Block): string => {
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

  const render = (blocks: Body): string => blocks.map(block).join('');
  return render(body);
}
