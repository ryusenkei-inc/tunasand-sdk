import { isUuid, parseInfraId } from '../internal/wire.ts';

import type * as Gen from '../gen/app/types.gen.ts';
import type { Immutable } from '../internal/immutable.ts';
import { mediaUrlIn } from './fileUrl.ts';
import { type CropRect, rectParam, withImageParams } from './imageUrl.ts';

export type DeliveredFile = Immutable<Gen.DeliveredFile>;
export type Media = Immutable<Gen.Media>;
type Crop = Immutable<Gen.Crop>;
/** 見せたい点（値は画像に対する割合の0〜1、左上が0,0） */
export type Hotspot = Immutable<Gen.Hotspot>;

/** 切り抜きの割合から、元画像での画素の範囲 */
function cropRect(width: number, height: number, crop: Crop): CropRect {
  const left = Math.round(width * crop.left);
  const top = Math.round(height * crop.top);
  return { left, top, width: Math.max(1, Math.round(width * (1 - crop.left - crop.right))), height: Math.max(1, Math.round(height * (1 - crop.top - crop.bottom))) };
}

// 小数の誤差を丸める（CSS の百分率に指定する値のため4桁で十分）
const unit = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4;

/** 元の画像に対する見せたい点を、切り抜いた後の画像に対する割合に変換（範囲の外は端に寄せる） */
function croppedHotspot(hotspot: Hotspot, crop: Crop): Hotspot {
  const w = 1 - crop.left - crop.right;
  const h = 1 - crop.top - crop.bottom;
  return {
    x: unit((hotspot.x - crop.left) / w),
    y: unit((hotspot.y - crop.top) / h),
    ...(hotspot.width !== undefined && hotspot.height !== undefined ? { width: unit(hotspot.width / w), height: unit(hotspot.height / h) } : {}),
  };
}

/* 配信 API の実体から表示の素材
   URL: 実体の url（配信 URL、変換はクエリ）、url のないサーバーは実体の URL の前半と ID から作成 */

/** 実体の配信の URL の材料（project はプロジェクトの ID（base32）、id は実体の ID（UUID）） */
export type MediaUrlInput = Readonly<{ project: string; id: string }>;

/**
 * 実体の ID から配信の URL を作る（origin は配信のオリジンのひな形 https://{project}.tunasandusercontent.com）
 * - 配信 API の url と同じ値になる。寸法は URL になく、配信 API の応答から読む
 * - ひな形に {project} がないとき、ID の形が違うとき（プロジェクトの UUID の形を含む）は null。非公開の実体は signMediaUrl で署名してから使う
 */
export function mediaUrlOf(origin: string, { project, id }: MediaUrlInput): string | null {
  const projectId = parseInfraId(project);
  return projectId && isUuid(id) ? mediaUrlIn(origin, projectId, id) : null;
}

/** 配信する画像の URL（元の URL と、元画像の画素での切り抜きの範囲から、配信の側で変換する URL） */
export type ImageUrl = (src: string, rect?: CropRect) => string;

/** 配信 URL の画像の切り抜き（クエリ rect、範囲なしは元の URL） */
export const deliveredImageUrl: ImageUrl = (src, rect) => (rect ? withImageParams(src, { rect: rectParam(rect) }) : src);

/** 実体から表示の素材（見つからない実体はなし） */
export type MediaOf = (file: unknown) => Media | undefined;

/**
 * 実体から表示の素材への変換（動画は代わりの画像も）
 * - URL: 実体の url、なしは base/<ID>（base は実体の URL の前半、手元のサーバーの /media。ID は実体の UUID）
 * - 画像の変換: imageUrl で画像（動画の実体は除く）を変換の URL に、url のある実体の既定は deliveredImageUrl、切り抜きは切り抜いた画像の URL・寸法・見せたい点
 * - url も imageUrl もない: 元の画像のまま（手元の開発）
 */
export function mediaOf(base: string, imageUrl?: ImageUrl): MediaOf {
  const still = (a: DeliveredFile) => {
    const src = a.url ?? `${base}/${a.id}`;
    const transform = imageUrl ?? (a.url ? deliveredImageUrl : undefined);
    const alt = a.alt ?? '';
    // 寸法が null なのは画像と動画でない実体だけで、表示の素材にしない
    const width = a.width ?? 0;
    const height = a.height ?? 0;
    if (!transform || a.kind !== 'image') return { src, width, height, alt, ...(a.hotspot ? { hotspot: a.hotspot } : {}) };
    if (!a.crop) return { src: transform(src), width, height, alt, ...(a.hotspot ? { hotspot: a.hotspot } : {}) };
    const rect = cropRect(width, height, a.crop);
    return { src: transform(src, rect), width: rect.width, height: rect.height, alt, ...(a.hotspot ? { hotspot: croppedHotspot(a.hotspot, a.crop) } : {}) };
  };
  return (v) => {
    if (v === null || v === undefined) return undefined;
    const a = v as DeliveredFile;
    return a.kind === 'video' && a.poster ? { kind: 'video', ...still(a), poster: still(a.poster) } : { kind: 'image', ...still(a) };
  };
}
