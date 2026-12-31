import type { ComputedKind } from './gen/app/types.gen.ts';
import type { Collection, FieldDef, ResolvedCollection, ResolvedField } from './internal/schemaDocument.ts';
import type { DeliveryClient } from './delivery/client.ts';
import { sitePathOf } from './cli/artifact/format/siteIndex.ts';
import type { Body } from './delivery/richTextHtml.ts';
import { excerptOf } from './delivery/richTextValues.ts';

/* 公開の SDK のエントリポイント seo: ページの head の実効の値（SEO のアプリ）
   - サイトのコード、ワークスペースの画面、公開の前のチェック、MCP のルートが同じ関数で同じ値を得る
   - 入力: レコード（配信の API の1件の値か、保存の値）、コレクションの検索の設定、サイトの設定、サイトのオリジン
     設定は SEO の配信のルート GET /v0/apps/seo/settings の collections の1件と site
   - 項目の解決: 題はコレクションの表示名のフィールド、説明・画像・Event の開始は SEO のアプリのコレクションごとの設定、
     検索に出さない・canonical・改稿日は固定の key の項目（SEO_FIELD_KEYS）
   - 本文から作る値（説明の既定の抜粋、内部リンク）は、サーバーが保存のときに作る本文の計算の項目の値。説明の既定は、抜粋の値がなければ（一覧で外した値、保存の前の値）本文から同じ規則の excerptOf で作る
   - ページのパスは、サーバーがスキーマから決めたレコードの _path（%符号化）を、サイトの正規の形（sitePathOf）にそろえた値
   - サイトは返した値を自分の head（title、meta、link、JSON-LD）に描く。Tunasand は HTML を書き換えない */

/** 構造化データの種類（none は出さない） */
export const SEO_SCHEMA_TYPES = ['Article', 'BlogPosting', 'NewsArticle', 'CollectionPage', 'Dataset', 'Event', 'ProfilePage', 'WebPage', 'none'] as const;
export type SeoSchemaType = (typeof SEO_SCHEMA_TYPES)[number];

/** 本文から作る計算の項目のうち、検索の設定が読む種類 */
export const SEO_COMPUTED_KINDS = ['excerpt', 'links'] as const satisfies readonly ComputedKind[];
export type SeoComputedKind = (typeof SEO_COMPUTED_KINDS)[number];

/** 記事の種類（題 headline、著者、発行者を持ち、OG の種類は article） */
export const SEO_ARTICLE_TYPES = ['Article', 'BlogPosting', 'NewsArticle'] as const satisfies readonly SeoSchemaType[];

/** 記事の種類か */
export const isArticleSchemaType = (type: SeoSchemaType): type is (typeof SEO_ARTICLE_TYPES)[number] => (SEO_ARTICLE_TYPES as readonly string[]).includes(type);

/** ページの head が読む項目（title は表示名、description は説明の入力、image はメインの画像、body は本文、start は Event の開始の日時） */
export const SEO_FIELDS = ['title', 'description', 'image', 'body', 'start', 'noindex', 'canonical', 'revised'] as const;
export type SeoField = (typeof SEO_FIELDS)[number];

/** 固定の key で読む任意の項目（型の合わない項目は読まない。noindex は真偽、canonical は URL、revised は日付か日時） */
export const SEO_FIELD_KEYS = { noindex: 'noindex', canonical: 'canonical', revised: 'revised_at' } as const satisfies Partial<Record<SeoField, string>>;

/**
 * 題の雛形の変数（{サイトの名前} はサイトの設定、{コレクションの名前} はコレクションの表示名、ほかの {key} はレコードのその key の項目の値）
 * - 値が空の変数は、前の変数との間の文字（区切りの記号と空白）と一緒に消す。前に残る変数がなければ、次の変数との間の文字を消す
 */
export const SEO_TEMPLATE_VARIABLES = { site: '{サイトの名前}', collection: '{コレクションの名前}' } as const;

/** 複数の値を持つ項目か（multiple を持たない型は単数） */
const isMultiple = (f: FieldDef): boolean => 'multiple' in f && f.multiple === true;

/** 題の雛形の変数にできる項目の型（文字と数の入力の項目） */
const TEMPLATE_FIELD_TYPES: readonly string[] = ['text', 'long_text', 'number', 'select', 'date'];

/** 題の雛形の変数にできる項目か */
export const isTemplateField = (f: FieldDef): boolean => TEMPLATE_FIELD_TYPES.includes(f.type) && !isMultiple(f);

/** 題の雛形の既定（表示名のフィールドの値とサイトの名前。表示名のフィールドがなければコレクションの名前） */
export const seoTitleTemplateOf = (titleKey: string | null): string => `${titleKey === null ? SEO_TEMPLATE_VARIABLES.collection : `{${titleKey}}`} | ${SEO_TEMPLATE_VARIABLES.site}`;

/** 雛形の中の変数（{ と } で囲んだ部分） */
export const seoTemplateVariablesOf = (template: string): string[] => [...template.matchAll(/\{([^{}]+)\}/g)].map((m) => m[0]);

/** 長さの目安（全角を1、半角を0.5で数えた字数。検索結果の表示の幅からの目安で、Google の公式の値ではない）と、スラッグの上限 */
export const SEO_LENGTHS = { titleMax: 32, titleMin: 10, descriptionMax: 120, descriptionMin: 50, slugMax: 60 } as const satisfies Readonly<Record<string, number>>;

/**
 * コレクションごとの検索の設定（SEO のアプリの状態。なしは既定）
 * - title_template: 題の雛形（既定は seoTitleTemplateOf）
 * - description_field: 説明の入力の項目の key（文字か長い文字。なしは本文の導入から作る）
 * - image_field: メインの画像の項目の key（画像のファイル。なしはコレクションのサムネイルのフィールド）
 * - start_field: Event の開始の日時の項目の key（日付か日時。なしは開始を出さない）
 */
export type SeoCollectionConfig = Readonly<{ schema_type?: SeoSchemaType; title_template?: string; description_field?: string; image_field?: string; start_field?: string }>;

/**
 * コレクションの検索の設定
 * - fields: ページの head が読む項目の key（ないものは持たない）
 * - computed: 本文の項目から作る計算の項目の key（excerpt は抜粋、links はリンク先。ない種類は持たない）
 * - og: OG の画像のパスの雛形（コレクションの og）
 */
export type SeoCollection = Readonly<{
  id: string;
  slug: string;
  label: string;
  og: string | null;
  fields: Readonly<Partial<Record<SeoField, string>>>;
  computed: Readonly<Partial<Record<SeoComputedKind, string>>>;
  title_template: string;
  schema_type: SeoSchemaType;
}>;

/**
 * サイトの設定
 * - name: 題の雛形の {サイトの名前} と構造化データの発行者（記事の著者にも使う）
 * - default_image: OG の画像の最後の既定の URL、language: 構造化データの inLanguage の言語タグ（なしは出さない）
 */
export type SeoSite = Readonly<{ name: string; default_image: string | null; language?: string | null }>;

/** OG の画像の出どころ（既定値の順: コレクションの og の雛形、メインの画像の項目、サイトの既定の画像） */
export type SeoImageSource = 'og_template' | 'image' | 'default' | 'none';

/**
 * ページの head の実効の値
 * - path と url: ページのパスと絶対 URL（ページの宣言に合わないレコードとオリジンのないときは null）
 * - title: 題の雛形に値を当てた題。og.title は雛形から {サイトの名前} とその区切りを除いた題
 * - description: 説明の入力の項目か本文の導入から作った値を、どちらも meta description の長さ（descriptionOf）に切った値。入力の値は変えない
 * - description_source: field は説明の入力の項目、body は本文の導入から作った値、none は空
 * - canonical: 項目 canonical の入力、なければページの URL。noindex のページは null
 * - revised: 改稿日（項目 revised_at、なければ公開の日時。サイトマップの lastmod と dateModified）
 */
export type PageHead = Readonly<{
  path: string | null;
  url: string | null;
  title: string;
  description: string;
  description_source: 'field' | 'body' | 'none';
  canonical: string | null;
  robots: 'index' | 'noindex';
  og: Readonly<{ title: string; description: string; image: string | null; image_source: SeoImageSource; type: 'article' | 'website'; url: string | null }>;
  published: string | null;
  revised: string | null;
  json_ld: readonly Readonly<Record<string, unknown>>[];
}>;

/** レコードの値（配信の API の1件の値か保存の値。_slug、_published_at などのシステムの値を含む） */
export type SeoRecord = Readonly<Record<string, unknown>>;

const isImageField = (f: FieldDef): boolean => f.type === 'file' && !f.multiple && Boolean(f.accept?.includes('image'));
const isDateField = (f: FieldDef): boolean => (f.type === 'date' || f.type === 'datetime') && !isMultiple(f);
const isTextInput = (f: FieldDef, facts: ResolvedField): boolean => (f.type === 'text' || f.type === 'long_text') && !f.multiple && facts.input;

/** 項目の型の条件（設定と固定の key の項目は、条件に合わなければ読まない。facts は get_schema の resolved_collections の項目） */
export const SEO_FIELD_ACCEPTS = {
  description: isTextInput,
  image: isImageField,
  start: isDateField,
  noindex: (f, facts) => f.type === 'boolean' && facts.input,
  canonical: (f, facts) => (f.type === 'url' || f.type === 'text') && !isMultiple(f) && facts.input,
  revised: isDateField,
} as const satisfies Partial<Record<SeoField, (f: FieldDef, facts: ResolvedField) => boolean>>;

/** key の項目が条件に合えばその key */
function acceptedKey(collection: Collection, resolved: ResolvedCollection, key: string | undefined, accepts: (f: FieldDef, facts: ResolvedField) => boolean): string | undefined {
  const field = key === undefined ? undefined : collection.fields.find((f) => f.key === key);
  const facts = field && resolved.fields[field.key];
  return field && facts && accepts(field, facts) ? field.key : undefined;
}

/** コレクションの定義と、get_schema の resolved_collections のそのコレクションと、SEO のアプリの設定から検索の設定（種類の既定は WebPage） */
export function seoCollectionOf(collection: Collection, resolved: ResolvedCollection, config: SeoCollectionConfig = {}): SeoCollection {
  const title = resolved.title_field ?? undefined;
  const body = resolved.body_field ?? undefined;
  const accepted = (key: string | undefined, accepts: (f: FieldDef, facts: ResolvedField) => boolean) => acceptedKey(collection, resolved, key, accepts);
  const keys: Partial<Record<SeoField, string | undefined>> = {
    title,
    description: accepted(config.description_field, SEO_FIELD_ACCEPTS.description),
    image: accepted(config.image_field, SEO_FIELD_ACCEPTS.image) ?? resolved.image_field ?? undefined,
    body,
    start: accepted(config.start_field, SEO_FIELD_ACCEPTS.start),
    noindex: accepted(SEO_FIELD_KEYS.noindex, SEO_FIELD_ACCEPTS.noindex),
    canonical: accepted(SEO_FIELD_KEYS.canonical, SEO_FIELD_ACCEPTS.canonical),
    revised: accepted(SEO_FIELD_KEYS.revised, SEO_FIELD_ACCEPTS.revised),
  };
  const computed = Object.fromEntries(SEO_COMPUTED_KINDS.flatMap((kind) => {
    const field = body && collection.fields.find((f) => f.computed?.kind === kind && f.computed.from === body);
    return field ? [[kind, field.key]] : [];
  }));
  return {
    id: collection.id,
    slug: collection.slug,
    label: collection.label,
    og: collection.og ?? null,
    fields: Object.fromEntries(Object.entries(keys).filter((e): e is [SeoField, string] => e[1] !== undefined)),
    computed,
    title_template: config.title_template || seoTitleTemplateOf(title ?? null),
    schema_type: config.schema_type ?? 'WebPage',
  };
}

/** SEO の配信のルート（配信 API の基点 /v0 の下） */
export const SEO_DELIVERY_PATHS = { settings: '/apps/seo/settings', pages: '/apps/seo/pages' } as const;

/** 配信の設定（GET /settings。サイトはコレクションの1件と site を pageHeadOf に渡す） */
export type SeoDeliverySettings = Readonly<{ site: SeoSite; collections: readonly SeoCollection[] }>;

/** サイトマップの1ページ（path は相対のパス、lastmod は改稿日か公開の日時） */
export type SeoSitemapPage = Readonly<{ path: string; lastmod: string | null }>;

/** サイトマップの1ページの絶対 URL（loc）と lastmod */
export type SeoSitemapEntry = Readonly<{ loc: string; lastmod: string | null }>;

/**
 * サイトマップの全ページ（検索の対象のコレクションごとに GET /pages を next_cursor の終わりまで読む）
 * - 公開中で noindex でないページだけ。資格の届かないコレクションは含まない
 * - origin: サイトの公開のオリジン（https://example.com）。失敗は client の DeliveryError
 */
export async function seoSitemapOf(client: Pick<DeliveryClient, 'get'>, origin: string): Promise<SeoSitemapEntry[]> {
  const { collections } = await client.get<SeoDeliverySettings>(SEO_DELIVERY_PATHS.settings);
  const entries: SeoSitemapEntry[] = [];
  for (const collection of collections) {
    let cursor: string | null = null;
    do {
      const page: SeoSitemapPages = await client.get<SeoSitemapPages>(SEO_DELIVERY_PATHS.pages, { collection: collection.id, ...(cursor && { cursor }) });
      entries.push(...page.data.flatMap((p) => {
        const path = sitePathOf(p.path, '/');
        return path === null ? [] : [{ loc: new URL(path, origin).href, lastmod: p.lastmod }];
      }));
      cursor = page.next_cursor;
    } while (cursor);
  }
  return entries;
}

type SeoSitemapPages = Readonly<{ data: readonly SeoSitemapPage[]; next_cursor: string | null }>;

/** 全角を1、半角（ASCII と半角カナ）を0.5で数えた字数 */
export const displayLengthOf = (text: string): number => [...text].reduce((n, c) => n + (/^[ -~｡-ﾟ]$/.test(c) ? 0.5 : 1), 0);

/**
 * 説明を meta description の長さ（SEO_LENGTHS.descriptionMax）に調整
 * - 上限を超える場合: 上限までの最後の句点まで
 * - 句点がない場合: 上限で切って省略の記号
 */
function descriptionOf(text: string): string {
  const max = SEO_LENGTHS.descriptionMax;
  if ([...text].length <= max) return text;
  const head = [...text].slice(0, max).join('');
  const end = head.lastIndexOf('。');
  return end > 0 ? head.slice(0, end + 1) : `${[...head].slice(0, max - 1).join('')}…`;
}

const trimmedOf = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** 雛形の変数に当てる値（文字は前後の空白を除き、数はそのまま文字に） */
const templateTextOf = (v: unknown): string => (typeof v === 'number' && Number.isFinite(v) ? String(v) : trimmedOf(v));

/** ファイルの項目の配信の URL（配信の API の値の url。保存の値の参照は URL がないので null） */
const fileUrlOf = (v: unknown): string | null => (v && typeof v === 'object' && typeof (v as { url?: unknown }).url === 'string' ? (v as { url: string }).url : null);

/** ファイルの項目に値があるか */
const hasFile = (v: unknown): boolean => Boolean(v && typeof v === 'object' && typeof (v as { id?: unknown }).id === 'string');

/** 雛形のパスにレコードの値を当てた、サイトのファイルの正規の形のパス（値は1つの区間。値がないか、パスにならなければ null） */
const filledPath = (path: string, record: SeoRecord): string | null => {
  let missing = false;
  const filled = path.replace(/\{([A-Za-z0-9_-]+)\}/g, (_, key: string) => {
    const v = record[key];
    if (v === undefined || v === null) missing = true;
    return encodeURIComponent(String(v ?? ''));
  });
  return missing ? null : sitePathOf(filled);
};

const absolute = (origin: string | null, path: string | null): string | null => (origin && path ? new URL(path, origin).href : null);

/** 本文の導入から作った説明（計算の項目の抜粋に値があればその値、なければ本文から excerptOf で。どちらもなければ空） */
function bodyDescriptionOf(record: SeoRecord, collection: SeoCollection): string {
  const excerpt = collection.computed.excerpt === undefined ? undefined : record[collection.computed.excerpt];
  if (typeof excerpt === 'string') return descriptionOf(excerpt);
  const body = collection.fields.body === undefined ? undefined : record[collection.fields.body];
  return Array.isArray(body) ? descriptionOf(excerptOf(body as Body)) : '';
}

/** 変数ごとの値（{サイトの名前}、{コレクションの名前}、{key}） */
type TemplateValueOf = (variable: string) => string;

/** 雛形の部品（変数と、変数の間の文字が交互に並ぶ。値が空の変数はその区切りと一緒に除いた並び） */
function templatePartsOf(template: string, valueOf: TemplateValueOf): string[] {
  const parts = template.split(/(\{[^{}]+\})/);
  let kept = false;
  // 奇数の位置が変数
  for (let i = 1; i < parts.length; i += 2) {
    const value = valueOf(parts[i]!);
    if (value) {
      parts[i] = value;
      kept = true;
      continue;
    }
    parts[i] = '';
    parts[kept ? i - 1 : i + 1] = '';
  }
  return parts;
}

/** 題の雛形に値を当てた題 */
const titleFrom = (template: string, valueOf: TemplateValueOf): string => templatePartsOf(template, valueOf).join('').trim();

/**
 * ページの head の実効の値（純粋な関数）
 * - site.origin はサイトの公開のオリジン（https://example.com）。null なら URL と canonical の既定を出さない
 */
export function pageHeadOf(record: SeoRecord, collection: SeoCollection, settings: SeoSite, site: Readonly<{ origin: string | null }>): PageHead {
  const value = (field: SeoField): unknown => (collection.fields[field] === undefined ? undefined : record[collection.fields[field]]);
  const path = typeof record._path === 'string' ? sitePathOf(record._path, '/') : null;
  const url = absolute(site.origin, path);
  const name = trimmedOf(value('title'));
  const valueOf = (siteName: string): TemplateValueOf => (variable) =>
    variable === SEO_TEMPLATE_VARIABLES.site ? siteName : variable === SEO_TEMPLATE_VARIABLES.collection ? collection.label : templateTextOf(record[variable.slice(1, -1)]);
  const title = titleFrom(collection.title_template, valueOf(settings.name));
  const input = trimmedOf(value('description'));
  const description = input ? descriptionOf(input) : bodyDescriptionOf(record, collection);
  const noindex = value('noindex') === true;
  const canonical = noindex ? null : trimmedOf(value('canonical')) || url;
  const ogPath = collection.og ? filledPath(collection.og, record) : null;
  const image = ogPath
    ? { image: absolute(site.origin, ogPath), image_source: 'og_template' as const }
    : hasFile(value('image'))
      ? { image: fileUrlOf(value('image')), image_source: 'image' as const }
      : settings.default_image
        ? { image: settings.default_image, image_source: 'default' as const }
        : { image: null, image_source: 'none' as const };
  const published = typeof record._published_at === 'string' ? record._published_at : null;
  const revisedValue = value('revised');
  const revised = typeof revisedValue === 'string' && revisedValue ? revisedValue : published;
  const startValue = value('start');
  const jsonLd =
    collection.schema_type === 'none' || noindex || !url
      ? []
      : [
          jsonLdOf(collection.schema_type, {
            name: name || title,
            description,
            url,
            image: image.image,
            published,
            revised,
            start: typeof startValue === 'string' && startValue ? startValue : null,
            publisher: settings.name ? { '@type': 'Organization', name: settings.name, ...(site.origin && { url: new URL(site.origin).origin }) } : null,
            language: settings.language || null,
          }),
        ];
  return {
    path,
    url,
    title,
    description,
    description_source: input ? 'field' : description ? 'body' : 'none',
    canonical,
    robots: noindex ? 'noindex' : 'index',
    og: { title: titleFrom(collection.title_template, valueOf('')), description, ...image, type: isArticleSchemaType(collection.schema_type) ? 'article' : 'website', url: canonical ?? url },
    published,
    revised,
    json_ld: jsonLd,
  };
}

/** 構造化データの値（start は Event の開始、publisher は発行者の Organization） */
type JsonLdInput = Readonly<{
  name: string;
  description: string;
  url: string;
  image: string | null;
  published: string | null;
  revised: string | null;
  start: string | null;
  publisher: Readonly<Record<string, unknown>> | null;
  language: string | null;
}>;

/**
 * 構造化データの1件（種類ごとの形）
 * - 記事の種類: headline、日付、著者と発行者（どちらも発行者）
 * - ProfilePage: 人（mainEntity）の名前、説明、画像。Dataset: 作成者（発行者）。Event: 開始と主催者（発行者）
 * - CollectionPage と WebPage: 名前と日付
 */
function jsonLdOf(type: Exclude<SeoSchemaType, 'none'>, v: JsonLdInput): Readonly<Record<string, unknown>> {
  const description = v.description ? { description: v.description } : {};
  const image = v.image ? { image: [v.image] } : {};
  const language = v.language ? { inLanguage: v.language } : {};
  const dates = { ...(v.published && { datePublished: v.published }), ...(v.revised && { dateModified: v.revised }) };
  const author = v.publisher;
  const head = { '@context': 'https://schema.org', '@type': type, url: v.url };
  if (isArticleSchemaType(type)) return { ...head, headline: v.name, mainEntityOfPage: v.url, ...description, ...image, ...dates, ...(author && { author }), ...(v.publisher && { publisher: v.publisher }), ...language };
  if (type === 'ProfilePage') return { ...head, ...(v.published && { dateCreated: v.published }), ...(v.revised && { dateModified: v.revised }), ...language, mainEntity: { '@type': 'Person', name: v.name, ...description, ...image } };
  if (type === 'Dataset') return { ...head, name: v.name, ...description, ...dates, ...(author && { creator: author }), ...language };
  if (type === 'Event') return { ...head, name: v.name, ...description, ...image, ...(v.start && { startDate: v.start }), ...(v.publisher && { organizer: v.publisher }), ...language };
  return { ...head, name: v.name, ...description, ...image, ...dates, ...language };
}
