import { richTextProblemText as text, componentText, guideText } from './problems.ts';
import { z } from 'zod';
import type { Attributes, ComponentDef } from './components.ts';
import { EMBED_PROVIDERS, type EmbedProvider } from './embed.ts';
import type { Body, Rich } from './types.ts';

/* 核のコンポーネントの集まり: 定義・Markdown の記法・props の検査
   導入先: 本文の設定 RichTextProfile の components で使用するものを選択（ここにない名前は保存で拒否）
   M: 画像の参照の型（検査では media の zod で指定、例: 保存は FileRef、プレビューは Media） */

/** グラフの項目と値 */
export type ChartDatum = Readonly<{ label: string; value: number }>;

/** グラフの色（テーマの系列の番号） */
export type ChartColor = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/**
 * グラフ（コンポーネント chart の props から caption を除いた形）
 * - bar: 横棒、pie: 割合
 * - line: 折れ線（series の values は labels と同じ長さ）
 * - heat: 濃淡の表（rows の values は cols と同じ長さ）
 */
export type Chart = Readonly<
  | { chart: 'bar'; data: readonly ChartDatum[]; unit: string; color?: ChartColor }
  | { chart: 'line'; labels: readonly string[]; series: readonly Readonly<{ name: string; values: readonly number[] }>[]; unit: string }
  | { chart: 'pie'; data: readonly ChartDatum[]; unit: string }
  | { chart: 'heat'; cols: readonly string[]; rows: readonly Readonly<{ label: string; values: readonly number[] }>[]; unit: string; color?: ChartColor }
>;

/** 核のコンポーネントの props（名前ごと、インラインは属性） */
export type ComponentProps<M> = Readonly<{
  cite: Readonly<{ id: string }>;
  pending: Readonly<Record<string, never>>;
  speech: Readonly<{ text: string }>;
  chart: Chart & Readonly<{ caption: string }>;
  diagram: Readonly<{ source: string; alt: string; caption: string }>;
  gallery: Readonly<{ items: readonly Readonly<{ file: M; caption?: string }>[] }>;
  /** 外のページは href と保存のときの OGP のコピー（fetchedAt は取得の日時）、中のコンテンツは ref（コレクションの id/レコードの ID、題名と画像は配信のときに参照先から） */
  'link-card': Readonly<{ href: `https://${string}`; title: string; site?: string; desc?: string; image?: M; fetchedAt?: string }> | Readonly<{ ref: string; title?: string; site?: string; desc?: string; image?: M }>;
  /** 外のサービスの埋め込み（id はサービスの中の ID、url は元の URL、start は開始の秒） */
  embed: Readonly<{ provider: EmbedProvider; id: string; url: `https://${string}`; width?: number; height?: number; start?: number; title?: string }>;
  links: Readonly<{ label?: string; items: readonly Readonly<{ href: `https://${string}`; title: string; site?: string }>[] }>;
}>;

/** 核のコンポーネントの名前 */
export type ComponentName = keyof ComponentProps<unknown>;

/** 核のコンポーネントの定義（props は検査、インラインは属性の検査） */
export type CoreComponent = ComponentDef<unknown> & Readonly<{ name: ComponentName; props: (media: z.ZodType) => z.ZodType }>;

/** 注のコンポーネントの名前（本文からの算出 citesOf が参照） */
export const CITE = 'cite';

const https = z.string().regex(/^https:\/\//, text('url_https')) as unknown as z.ZodType<`https://${string}`>;
const caption = z.string().min(1, text('caption_missing'));
const datum = z.object({ label: z.string(), value: z.number() });
const color = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7), z.literal(8)]);

const chart = z.union([
  z.object({ chart: z.literal('bar'), data: z.array(datum), unit: z.string(), color: color.optional(), caption }),
  z.object({ chart: z.literal('line'), labels: z.array(z.string()), series: z.array(z.object({ name: z.string(), values: z.array(z.number()) })), unit: z.string(), caption }),
  z.object({ chart: z.literal('pie'), data: z.array(datum), unit: z.string(), caption }),
  z.object({ chart: z.literal('heat'), cols: z.array(z.string()), rows: z.array(z.object({ label: z.string(), values: z.array(z.number()) })), unit: z.string(), color: color.optional(), caption }),
]);

type Props = Record<string, unknown>;
const optional = (attrs: Attributes, keys: readonly string[]) => Object.fromEntries(keys.filter((k) => attrs[k] !== undefined).map((k) => [k, attrs[k]]));
const plain = (rich: Rich): string => rich.map((i) => (typeof i === 'string' ? i : 'text' in i ? (i.text ?? '') : '')).join('');

/** 核のコンポーネント（chart の Markdown は既定の JSON） */
export const CORE_COMPONENTS: readonly CoreComponent[] = [
  {
    name: CITE,
    inline: true,
    description: componentText('citeDescription'),
    example: componentText('citeExample'),
    props: () => z.object({ id: z.string().min(1, text('cite_source_missing')) }),
  },
  {
    name: 'pending',
    inline: true,
    description: componentText('pendingDescription'),
    example: componentText('pendingExample'),
    props: () => z.object({}),
  },
  {
    name: 'speech',
    description: componentText('speechDescription'),
    example: componentText('speechExample'),
    markdown: {
      to: (p) => ({ content: [{ type: 'paragraph', content: [(p as Props).text as string] }] }),
      from: (_, content) => ({ text: content[0]?.type === 'paragraph' ? plain(content[0].content) : '' }),
    },
    props: () => z.object({ text: z.string().min(1, text('speech_missing')) }),
  },
  {
    name: 'chart',
    description: componentText('chartDescription'),
    example: componentText('chartExample'),
    props: () => chart,
  },
  {
    name: 'diagram',
    description: componentText('diagramDescription'),
    example: componentText('diagramExample'),
    markdown: {
      to: (p) => ({ attributes: { alt: (p as Props).alt as string, caption: (p as Props).caption as string }, content: [{ type: 'code', lang: 'mermaid', code: (p as Props).source as string }] }),
      from: (attrs, content) => ({ source: content[0]?.type === 'code' ? content[0].code : '', alt: attrs.alt ?? '', caption: attrs.caption ?? '' }),
    },
    props: () => z.object({ source: z.string().min(1, text('diagram_source_missing')), alt: z.string().min(1, text('diagram_alt_missing')), caption }),
  },
  {
    name: 'gallery',
    description: componentText('galleryDescription'),
    example: componentText('galleryExample'),
    markdown: {
      to: (p) => ({ content: ((p as Props).items as { file: unknown; caption?: string }[]).map((i) => ({ type: 'image' as const, file: i.file, ...(i.caption ? { caption: i.caption } : {}) })) }),
      from: (_, content) => ({ items: content.flatMap((b) => (b.type === 'image' ? [{ file: b.file, ...(b.caption ? { caption: b.caption } : {}) }] : [])) }),
    },
    props: (media) => z.object({ items: z.array(z.object({ file: media, caption: z.string().optional() })).min(2, text('gallery_min')) }),
  },
  {
    name: 'link-card',
    description: componentText('linkCardDescription'),
    example: componentText('linkCardExample'),
    markdown: {
      to: (p) => {
        const { href, ref, title, site, desc, image, fetchedAt } = p as Props;
        const attributes = Object.fromEntries(Object.entries({ href, ref, title, site, desc, 'fetched-at': fetchedAt }).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== ''));
        return { attributes, content: image ? [{ type: 'image', file: image }] : [] };
      },
      from: (attrs, content) => ({ ...optional(attrs, ['href', 'ref', 'title', 'site', 'desc']), ...(attrs['fetched-at'] ? { fetchedAt: attrs['fetched-at'] } : {}), ...(content[0]?.type === 'image' ? { image: content[0].file } : {}) }),
    },
    props: (media) =>
      z.union([
        z.object({ href: https, title: z.string().min(1, text('link_title_missing')), site: z.string().optional(), desc: z.string().optional(), image: media.optional(), fetchedAt: z.string().optional() }),
        z.object({ ref: z.string().regex(/^[\w-]+\/[\w-]+$/, text('link_ref_format')), title: z.string().optional(), site: z.string().optional(), desc: z.string().optional(), image: media.optional() }),
      ]),
  },
  {
    name: 'embed',
    description: componentText('embedDescription', { providers: EMBED_PROVIDERS.join(guideText('separator')) }),
    example: ':::embed{provider=youtube id="xxxxxxxxxxx" url="https://www.youtube.com/watch?v=xxxxxxxxxxx"}\n:::',
    markdown: {
      to: (p) => {
        const { provider, id, url, width, height, start, title } = p as Props;
        return { attributes: Object.fromEntries(Object.entries({ provider, id, url, width, height, start, title }).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])) };
      },
      from: (attrs) => {
        const num = (k: string) => (attrs[k] !== undefined && attrs[k] !== '' ? { [k]: Number(attrs[k]) } : {});
        return { provider: attrs.provider, id: attrs.id, url: attrs.url, ...num('width'), ...num('height'), ...num('start'), ...optional(attrs, ['title']) };
      },
    },
    props: () =>
      z.object({
        provider: z.enum(EMBED_PROVIDERS),
        id: z.string().regex(/^[\w-]+(\/[\w-]+)?$/, text('embed_id_invalid')),
        url: https,
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
        start: z.number().int().nonnegative().optional(),
        title: z.string().optional(),
      }),
  },
  {
    name: 'links',
    description: componentText('linksDescription'),
    example: componentText('linksExample'),
    markdown: {
      to: (p) => {
        const { label, items } = p as { label?: string; items: { href: string; title: string; site?: string }[] };
        const content: Body<unknown> = [{ type: 'list', items: items.map((i) => ({ content: [{ text: i.title, link: { href: i.href, ...(i.site ? { title: i.site } : {}) } }] })) }];
        return { attributes: label ? { label } : undefined, content };
      },
      from: (attrs, content) => ({
        ...optional(attrs, ['label']),
        items: content[0]?.type === 'list' ? content[0].items.flatMap((i) => i.content.flatMap((x) => (typeof x !== 'string' && 'link' in x && x.link ? [{ href: x.link.href, title: x.text, ...(x.link.title ? { site: x.link.title } : {}) }] : []))) : [],
      }),
    },
    props: () => z.object({ label: z.string().optional(), items: z.array(z.object({ href: https, title: z.string().min(1, text('link_title_missing')), site: z.string().optional() })) }),
  },
];

/** 名前から核のコンポーネント（なければ undefined） */
export const coreComponentOf = (name: string): CoreComponent | undefined => CORE_COMPONENTS.find((c) => c.name === name);
