import { SIGNATURE_PARAM, signatureScopeOf } from './fileSignature.ts';

/* ファイルの配信の URL: 配信の Worker（apps/file-delivery）・配信 API・SDK で共通
   オリジン: プロジェクトごとに1つのホスト名。設定はひな形で、{project} をプロジェクトの ID（base32）に置き換える（https://{project}.tunasandusercontent.com）
   パス: /<ファイルの ID>（UUID）だけ。種類・寸法・拡張子・名前を含めない（寸法は配信 API の応答）
   - 変換とダウンロードはクエリ（ImageParams、download）。知らないクエリは無視
   - /<ID>/_/ は派生のための予約、/<ID>/<名前> は任意の名前のために空けておく（どちらも今はない）
   保存先のキー: <プロジェクト>/<ID>（提供の範囲と公開の状態によらない）
   公開の URL（署名なし）: 公開の印 <プロジェクト>/.published/<ID> がある実体だけを配信（印を置くのは本番のプロジェクトの公開だけ）
   署名つきの URL: クエリ sig を付けた URL は、印によらず配信（fileSignature.ts） */

/** 配信する形式と拡張子 */
const EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/webm': 'weba',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
} as const;

/** 配信する形式の一覧 */
export const DELIVERED_TYPES: readonly string[] = Object.keys(EXTENSIONS);

/** 実体の種類 */
export type FileKind = 'image' | 'video' | 'other';

/** 形式の実体の種類 */
export const mediaKindOf = (mimeType: string): FileKind => (mimeType.startsWith('image/') ? 'image' : mimeType.startsWith('video/') ? 'video' : 'other');

type MediaMime = keyof typeof EXTENSIONS;

/** 形式の拡張子（配信しない形式は null） */
export const mediaExtOf = (mimeType: string): string | null => EXTENSIONS[mimeType as MediaMime] ?? null;

const SEGMENT = /^[A-Za-z0-9_-]+$/;

/** 実体の ID の形か（サーバーの /media、保存先のほかのキーを ID として読ませない） */
export const isMediaId = (id: string): boolean => SEGMENT.test(id);

const PROJECT_SLOT = '{project}';

/** 配信のオリジンのひな形から、プロジェクトの配信のオリジン（project は基盤の ID（base32）、ひな形に {project} がなければ null） */
export function mediaOriginOf(template: string, project: string): string | null {
  if (!template.includes(PROJECT_SLOT) || !SEGMENT.test(project)) return null;
  const origin = template.replace(PROJECT_SLOT, project.toLowerCase());
  return URL.canParse(origin) ? new URL(origin).origin : null;
}

/** 実体の配信の URL（オリジンか ID の形が違えば null） */
export function mediaUrlIn(template: string, project: string, id: string): string | null {
  const origin = isMediaId(id) ? mediaOriginOf(template, project) : null;
  return origin && `${origin}${mediaPathOf(id)}`;
}

/** 配信のパスの URL（path は mediaPathOf の形。オリジンか形が違えば null） */
export function mediaUrlAt(template: string, project: string, path: string): string | null {
  const id = parseMediaPath(path)?.id;
  return id ? mediaUrlIn(template, project, id) : null;
}

/** 配信 URL のパスの要素 */
export type MediaPath = Readonly<{ id: string }>;

/** 実体の配信 URL のパス */
export const mediaPathOf = (id: string): string => `/${id}`;

const FILE_PATH = /^\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** 配信 URL のパスを解析（実体の UUID だけのパスのほかは null） */
export function parseMediaPath(pathname: string): MediaPath | null {
  const id = FILE_PATH.exec(pathname)?.[1];
  return id ? { id } : null;
}

/** 保存先のキー（プロジェクトの接頭辞の後） */
export const fileBlobKeyOf = (id: string): string => id;

/** 公開の印の接頭辞（プロジェクトの接頭辞の後、配信 URL の ID の形にない「.」で始め、パスから届かない） */
export const FILE_PUBLISHED_PREFIX = '.published/';

/** 公開の印のキー（プロジェクトの接頭辞の後） */
export const filePublishedKeyOf = (id: string): string => `${FILE_PUBLISHED_PREFIX}${id}`;

/** 公開の印の中身（JSON。name は公開中の表示名で、配信の Worker がダウンロードのファイル名に使う。表示名なしは空のオブジェクト） */
export const filePublishedMarkOf = (name: string | null): Uint8Array => new TextEncoder().encode(JSON.stringify(name ? { name } : {}));

/** 公開の印の中身の表示名（空の印、形の違い、表示名なしは null） */
export function publishedNameOf(text: string): string | null {
  try {
    const value = JSON.parse(text) as unknown;
    return typeof value === 'object' && value !== null && 'name' in value && typeof value.name === 'string' && value.name !== '' ? value.name : null;
  } catch {
    return null;
  }
}

/** 非公開のメディアの署名の鍵の保存先のキー（プロジェクトの接頭辞の後、配信 URL の ID の形にない「.」で始め、パスから届かない） */
export const MEDIA_SIGNING_KEY_BLOB = '.media-signing';

/** 署名の鍵の封印の場所（AAD の表、レコード、列。プロジェクトを足してサーバーと配信の Worker が同じ場所で封印と開封をする） */
export const MEDIA_SIGNING_KEY_SPOT = { table: 'blobs', row: MEDIA_SIGNING_KEY_BLOB, column: 'secret' } as const satisfies Readonly<{ table: string; row: string; column: string }>;

/** 画像の変換のクエリ（w・h は表示の画素、rect は元の画像の画素での切り抜き、auto=format はブラウザに合わせた形式） */
/** 切り抜いた範囲（元の画像の画素、左上と大きさ、1画素以上） */
export type CropRect = Readonly<{ left: number; top: number; width: number; height: number }>;

export type ImageParams = Readonly<{ w?: number; h?: number; fit?: 'scale-down' | 'contain' | 'cover' | 'crop' | 'pad'; rect?: CropRect; q?: number; fm?: 'jpg' | 'png' | 'webp' | 'avif'; auto?: 'format' }>;

/** 幅・高さの上限（画素） */
export const IMAGE_SIZE_MAX = 4096;

const FITS = ['scale-down', 'contain', 'cover', 'crop', 'pad'] as const;
const FORMATS = ['jpg', 'png', 'webp', 'avif'] as const;

/**
 * URL に画像の変換のクエリを設定（ほかのクエリは残す）
 * - 署名つきの URL は、範囲が any のものだけ（exact は変換も署名の対象なので、変換を足してから署名する。失敗は例外 exact_signed_url）
 */
export function withImageParams(url: string, params: ImageParams): string {
  const u = new URL(url);
  if (u.searchParams.has(SIGNATURE_PARAM) && signatureScopeOf(u) !== 'any') throw new Error('exact_signed_url: add image params before signing (withImageParams, then signMediaUrl)');
  const { rect, ...rest } = params;
  for (const [k, v] of Object.entries(rest)) if (v !== undefined) u.searchParams.set(k, String(v));
  if (rect) u.searchParams.set('rect', [rect.left, rect.top, rect.width, rect.height].map(Math.round).join(','));
  return u.href;
}

const intIn = (v: string | null, min: number, max: number): number | undefined | null => {
  if (v === null) return undefined;
  if (!/^\d+$/.test(v)) return null;
  const n = Number(v);
  return n >= min && n <= max ? n : null;
};

/** クエリから画像の変換（不正な値があれば null、変換なしは空のオブジェクト） */
export function imageParamsOf(query: URLSearchParams): ImageParams | null {
  const w = intIn(query.get('w'), 1, IMAGE_SIZE_MAX);
  const h = intIn(query.get('h'), 1, IMAGE_SIZE_MAX);
  const q = intIn(query.get('q'), 1, 100);
  if (w === null || h === null || q === null) return null;
  const fit = query.get('fit');
  const fm = query.get('fm');
  const auto = query.get('auto');
  if ((fit !== null && !(FITS as readonly string[]).includes(fit)) || (fm !== null && !(FORMATS as readonly string[]).includes(fm)) || (auto !== null && auto !== 'format')) return null;
  const rectValue = query.get('rect');
  let rect: CropRect | undefined;
  if (rectValue !== null) {
    const parts = rectValue.split(',');
    if (parts.length !== 4 || !parts.every((p) => /^\d+$/.test(p))) return null;
    const [left, top, width, height] = parts.map(Number) as [number, number, number, number];
    if (width < 1 || height < 1) return null;
    rect = { left, top, width, height };
  }
  return { ...(w !== undefined && { w }), ...(h !== undefined && { h }), ...(q !== undefined && { q }), ...(fit !== null && { fit: fit as (typeof FITS)[number] }), ...(fm !== null && { fm: fm as (typeof FORMATS)[number] }), ...(auto !== null && { auto: 'format' as const }), ...(rect && { rect }) };
}

/** 画像の変換の鍵（受け付けたクエリだけを決まった順で。同じ変換は、クエリの順と知らないクエリによらず同じ鍵） */
export function imageParamsKey({ w, h, fit, rect, q, fm, auto }: ImageParams): string {
  const entries: (readonly [string, string | number | undefined])[] = [['w', w], ['h', h], ['fit', fit], ['rect', rect && [rect.left, rect.top, rect.width, rect.height].join(',')], ['q', q], ['fm', fm], ['auto', auto]];
  return entries.flatMap(([k, v]) => (v === undefined ? [] : [`${k}=${v}`])).join('&');
}
