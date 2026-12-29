import { type CollectionSchema, type Collection, type FieldCondition, isSingleton } from './collection.ts';

/* サイトでの見え方の宣言: コレクションごとのページの URL・公開中の条件と、画像の項目の枠（コンテンツスキーマの一部で、DB の版に保存）
   ページ pages: 先頭から条件 when に合う宣言を使用（企画の種類ごとの階層など）、合う宣言がなければページなし
   - 雛形 path: {key} をレコードの値に置き換え（値が null・未定義ならページなし）
   - 公開中の条件 public: すべてを満たすときだけ公開中、なしは常に公開中
   - レコードのページ: 雛形が {key} を持つ宣言と、1件だけのコレクションの宣言。レコードごとのページで、検索の点検とサイトマップの対象
   - 一覧のページ: ほかの宣言（/faq など）。コレクションのすべてのレコードが、そのページに載る（下書きのプレビューはそのページを描く）
   - レコードの値: コレクションの項目とシステムの値（_slug、_status など）・被参照の件数（数え方は利用側）
   画像の枠 frames: 画像の項目の属性、同じく先頭から条件に合う枠
   使用: API のサーバー・ワークスペース・サイトの URL の組み立て */

/** ページのレコードの値（項目の key と値、表の列・集計の値も含む） */
export type PageRecord = Readonly<Record<string, unknown>>;

/**
 * 公開中の条件の1つ（key はレコードの値の key）
 * - in・not_in: 値の文字列が一覧にある・ない
 * - truthy: 値が真（公開のチェックなど）
 * - not_future: 値が空か、今の時刻以前（予約の公開日時）
 */
export type PageRule = Readonly<{ key: string } & ({ in: readonly string[] } | { not_in: readonly string[] } | { truthy: true } | { not_future: true })>;

/** ページの宣言（when は選択肢の項目による条件、path は {key} を含む雛形） */
export type PageDef = Readonly<{ when?: FieldCondition; path: string; public?: readonly PageRule[] }>;

/** 画像の枠（ratio は CSS の aspect-ratio の書式、size は推奨の寸法、label は画像の呼び名） */
export type ImageFrame = Readonly<{ ratio: string; size: Readonly<{ width: number; height: number }>; label: string }>;

/** 画像の枠の宣言（when は同じ階層にある選択肢の項目による条件） */
export type ImageFrameDef = ImageFrame & Readonly<{ when?: FieldCondition }>;

const matches = (when: FieldCondition | undefined, record: PageRecord) => !when || when.in.includes(String(record[when.key]));

const passes = (rule: PageRule, record: PageRecord, now: string): boolean => {
  const v = record[rule.key];
  if ('in' in rule) return rule.in.includes(String(v ?? ''));
  if ('not_in' in rule) return !rule.not_in.includes(String(v ?? ''));
  if ('truthy' in rule) return Boolean(v);
  return v === undefined || v === null || v === '' || String(v) <= now;
};

/** レコードに当てはまるページの宣言（なければ null） */
const pageOf = (collection: Collection, record: PageRecord): PageDef | null => collection.pages?.find((p) => matches(p.when, record)) ?? null;

const PATH_KEY = /\{([A-Za-z0-9_-]+)\}/g;

/** 雛形の {key} をレコードの値に置き換え（値がなければ null） */
const fill = (path: string, record: PageRecord): string | null => {
  let missing = false;
  const filled = path.replace(PATH_KEY, (_, key: string) => {
    const v = record[key];
    if (v === undefined || v === null) missing = true;
    return String(v ?? '');
  });
  return missing ? null : filled;
};

/** ページの宣言が読むレコードの値の key（条件 when、雛形 path の {key}、公開中の条件 public） */
export const pageKeysOf = (collection: Collection): string[] => [
  ...new Set((collection.pages ?? []).flatMap((p) => [...(p.when ? [p.when.key] : []), ...[...p.path.matchAll(PATH_KEY)].map((m) => m[1]!), ...(p.public ?? []).map((r) => r.key)])),
];

/** レコードのページの宣言か（ほかは一覧のページ） */
const isRecordPage = (collection: Collection, page: PageDef): boolean => isSingleton(collection) || [...page.path.matchAll(PATH_KEY)].length > 0;

/** コレクションがレコードのページを宣言するか（一覧のページだけのコレクションは false） */
export const hasRecordPages = (collection: Collection): boolean => (collection.pages ?? []).some((p) => isRecordPage(collection, p));

/** ページのパス（レコードのページか、レコードが載る一覧のページ。ページのないコレクション・レコードは null、公開の状態は見ない） */
export function pagePathOf(collection: Collection, record: PageRecord): string | null {
  const page = pageOf(collection, record);
  return page ? fill(page.path, record) : null;
}

/** レコードがサイトで公開中のページを持つか（雛形の値は見ない、作成前の入力にも使用、now は今の時刻の ISO 文字列） */
export function hasPublicPage(collection: Collection, record: PageRecord, now: string): boolean {
  const page = pageOf(collection, record);
  return page !== null && (page.public ?? []).every((r) => passes(r, record, now));
}

/** 公開中のページのパス（公開前・予約中・ページのないレコードは null、now は今の時刻の ISO 文字列） */
export function publicPathOf(collection: Collection, record: PageRecord, now: string): string | null {
  return hasPublicPage(collection, record, now) ? pagePathOf(collection, record) : null;
}

/** 公開中のレコードのページのパス（一覧のページに載るだけのレコードも null、now は今の時刻の ISO 文字列） */
export function publicRecordPathOf(collection: Collection, record: PageRecord, now: string): string | null {
  const page = pageOf(collection, record);
  return page && isRecordPage(collection, page) ? publicPathOf(collection, record, now) : null;
}

/** 画像の項目 key の枠（最上位の項目から、枠の宣言がなければ null） */
export function imageFrameOf(collection: Collection, key: string, record: PageRecord): ImageFrame | null {
  const field = collection.fields.find((f) => f.key === key);
  const frame = field?.type === 'file' ? field.frames?.find((f) => matches(f.when, record)) : undefined;
  if (!frame) return null;
  const { when: _w, ...rest } = frame;
  return rest;
}

/**
 * 保存済みでページの宣言がないコレクションに、最初の版の宣言を補う（宣言の導入より前に保存した版の読み込み）
 * - ページなしにするのは空の配列（補わない）
 */
export function withPagesFrom(first: CollectionSchema, stored: CollectionSchema): CollectionSchema {
  const collections = stored.collections.map((t) => {
    if (t.pages) return t;
    const pages = first.collections.find((x) => x.id === t.id)?.pages;
    return pages ? { ...t, pages } : t;
  });
  return { ...stored, collections };
}
