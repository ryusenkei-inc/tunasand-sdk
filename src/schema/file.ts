import { z } from 'zod';
import { schemaProblemText as text } from './problems.ts';

/**
 * 見せたい点（Sanity の hotspot、値はすべて画像に対する割合の0〜1、左上が0,0）
 * - x・y: 中心（枠に合わせて切り抜くときの中心、なしは中央）
 * - width・height: 範囲の大きさ（今の表示は中心だけを使用）
 * - 切り抜き crop がある画像: ワークスペースで保存する値は元の画像に対する割合、表示の Media では切り抜いた後の画像に対する割合
 */
export type Hotspot = Readonly<{ x: number; y: number; width?: number; height?: number }>;

/** 切り抜き（Sanity の crop、上下左右の各辺から削る量を画像に対する割合の0〜1で） */
export type Crop = Readonly<{ top: number; bottom: number; left: number; right: number }>;

/** サイトのビルドで読み込んだ画像（Astro の ImageMetadata と同じ形、画像の最適化の対象） */
export type LocalImage = Readonly<{ src: string; width: number; height: number; format: string }>;

/** ファイルの提供の範囲（アップロードで決め、後から変えない。public 以外は署名つきの URL だけで配る） */
export const FILE_AUDIENCES = ['public', 'entitled', 'self'] as const;

/** ファイルの提供の範囲 */
export type FileAudience = (typeof FILE_AUDIENCES)[number];

/** 提供の範囲を限ったファイルか */
export const isRestrictedFile = (audience: FileAudience): boolean => audience !== 'public';

/** 実体の共通の項目（ID は UUID で R2 のキーと同じ、sha256 は内容のハッシュで同じ画像の重複を防止、name は表示名で既定はアップロードの元のファイル名） */
type FileBase = Readonly<{ id: string; mimeType: string; size: number; sha256: string | null; width: number; height: number; alt: string; hotspot?: Hotspot; crop?: Crop; createdAt: string; audience: FileAudience; name?: string }>;

/** 画像の実体（Sanity の sanity.imageFile、代替テキストと hotspot は画像ごとに1つ） */
export type ImageFile = FileBase & Readonly<{ kind: 'image' }>;

/** 動画の実体（poster は代わりに表示する画像の実体の ID、配信と再生は最初に使用する場所が決まったときに実装） */
export type VideoFile = FileBase & Readonly<{ kind: 'video'; duration?: number; poster?: string }>;

/** ファイルの実体（本文の中のファイル、寸法は0） */
export type OtherFile = FileBase & Readonly<{ kind: 'other' }>;

/** 実体（サーバーのファイルにある1件） */
export type File = ImageFile | VideoFile | OtherFile;

/** 使用する側が保存する実体の参照（Sanity の image の file、表示のときに実体の寸法・代替テキスト・hotspot を合わせて Media に解決） */
export type FileRef = Readonly<{ id: string }>;

/** 値にある実体の ID（FileRef の形を、ブロック・コンポーネントの種類を問わず探索） */
export const fileIdsIn = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.flatMap(fileIdsIn);
  if (!v || typeof v !== 'object') return [];
  const { id: file } = v as Partial<FileRef>;
  return typeof file === 'string' ? [file] : Object.values(v).flatMap(fileIdsIn);
};

/**
 * 配信 API が展開したファイルの値（hotspot・crop は元の画像に対する割合）
 * - url: 配信の URL（配信のオリジンのないサーバーは null）。提供の範囲を限ったファイルは署名のない URL で、サイトのサーバーが SDK の signMediaUrl で署名する
 * - width・height: 画素（画像と動画以外は null）
 * - name: 画像と動画以外の元のファイル名
 */
export type DeliveredFile = Readonly<{ id: string; kind: 'image' | 'video' | 'other'; media_type: string; size: number; url: string | null; audience: FileAudience; width: number | null; height: number | null; alt: string; hotspot?: Hotspot; crop?: Crop; poster?: DeliveredFile | null; name?: string }>;

/**
 * 表示する素材の共通の項目
 * - src: URL（サーバーの実体）か、ビルドで読み込んだ画像
 * - width・height: 元の寸法（表示の比と、読み込み前の場所の確保）
 * - alt: 代替テキスト（飾りの画像は空文字）
 */
type MediaBase = Readonly<{ src: string | LocalImage; width: number; height: number; alt: string; hotspot?: Hotspot }>;

/**
 * 表示の素材（使用する側のコレクションで共通、実体の参照 FileRef を解決した値）
 * - `image`: 画像
 * - `video`: 動画（poster は読み込み前・動きを抑える設定・OG で代わりに表示する画像、再生の仕方は使用する場所で決定）
 */
export type Media = MediaBase & Readonly<{ kind: 'image' } | { kind: 'video'; poster: MediaBase }>;

const unit = z.number().min(0).max(1);

/** 見せたい点の検査 */
export const hotspotSchema: z.ZodType<Hotspot> = z.object({ x: unit, y: unit, width: unit.optional(), height: unit.optional() });

/** 切り抜きの検査（残る幅と高さが画像の1割以上） */
export const cropSchema: z.ZodType<Crop> = z.object({ top: unit, bottom: unit, left: unit, right: unit }).refine((c) => c.left + c.right <= 0.9 && c.top + c.bottom <= 0.9, text('crop_too_large'));

const mediaBase = z.object({ src: z.string().min(1), width: z.number().int().positive(), height: z.number().int().positive(), alt: z.string(), hotspot: hotspotSchema.optional() });

/** 解決後の素材の検査（src は URL、ビルドで読み込んだ画像は JSON に含めないため対象外） */
export const mediaSchema: z.ZodType<Media> = z.union([mediaBase.extend({ kind: z.literal('image') }), mediaBase.extend({ kind: z.literal('video'), poster: mediaBase })]);

/** 使用する側が保存する実体の参照の検査 */
export const fileRefSchema: z.ZodType<FileRef> = z.object({ id: z.string().min(1) });

/** インポートの行で、同じインポート元のファイルを元の ID で指す値のキー（{ "$file": "<元の ID>" }） */
export const FILE_REF = '$file';

/** ファイルの位置の値の解釈（ref は既存のファイルの ID、url は取り込む URL、origin はインポート元の元の ID、invalid は解釈できない値） */
export type FileValue = Readonly<{ kind: 'ref'; id: string }> | Readonly<{ kind: 'url'; url: string; alt: string }> | Readonly<{ kind: 'origin'; origin: string }> | Readonly<{ kind: 'invalid' }>;

const INVALID_FILE_VALUE: FileValue = { kind: 'invalid' };

const isHttpUrl = (v: string): boolean => /^https?:\/\//i.test(v);

/** ファイルの位置の値の解釈（レコードの書き込みと一括のインポートが通る唯一の入口。書き込みは ref だけを受ける） */
export function fileValueOf(value: unknown): FileValue {
  if (typeof value === 'string') return isHttpUrl(value) ? { kind: 'url', url: value, alt: '' } : INVALID_FILE_VALUE;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return INVALID_FILE_VALUE;
  const v = value as Readonly<Record<string, unknown>>;
  if ('id' in v) return typeof v.id === 'string' && v.id !== '' ? { kind: 'ref', id: v.id } : INVALID_FILE_VALUE;
  if (FILE_REF in v) return typeof v[FILE_REF] === 'string' && v[FILE_REF] !== '' ? { kind: 'origin', origin: v[FILE_REF] } : INVALID_FILE_VALUE;
  if (typeof v.url === 'string' && isHttpUrl(v.url)) return { kind: 'url', url: v.url, alt: typeof v.alt === 'string' ? v.alt.trim() : '' };
  return INVALID_FILE_VALUE;
}
