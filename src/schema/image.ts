import type { Crop, Hotspot, Media } from './file.ts';
import type { CropRect } from './mediaUrl.ts';

/** 静止画として表示する画像（動画は代わりの画像 poster） */
export const stillOf = (media: Media) => (media.kind === 'video' ? media.poster : media);

/** 見せたい点を CSS の object-position に（なしは undefined で中央、枠の比が分からない表示の代わり） */
export const objectPosition = (hotspot?: Hotspot): string | undefined => hotspot && `${Math.round(hotspot.x * 1000) / 10}% ${Math.round(hotspot.y * 1000) / 10}%`;

/**
 * 枠を覆う表示で、枠に見える範囲（窓）の始まりの位置: 1次元、画像に対する割合で0〜1 - window
 * - 見せたい範囲の中心を窓の中央に寄せ、画像の端を越えるときは端と同じ位置
 * - 範囲が窓に収まる大きさなら、この位置で範囲は必ず窓に入る（範囲が窓より大きいときは範囲の中央を表示）
 * - center なしは中央、サーバーのプレビュー（ワークスペースの crop.ts）とサイトの表示で共通
 */
export function coverStart(center: number | undefined, window: number): number {
  const max = Math.max(0, 1 - window);
  return center === undefined ? max / 2 : Math.min(max, Math.max(0, center - window / 2));
}

/**
 * 枠を覆う表示（object-fit: cover）の object-position: 見せたい範囲が枠に入る位置
 * - size: 画像の幅と高さ、frame: 枠の幅 / 高さ（なしは見せたい点の百分率で代用）
 * - 帯や余白はなし、枠いっぱいに画像を敷いたまま位置だけを合わせる
 */
export function coverPosition(hotspot: Hotspot | undefined, size: Readonly<{ width: number; height: number }>, frame?: number): string | undefined {
  if (!hotspot) return undefined;
  if (!frame) return objectPosition(hotspot);
  const ratio = size.width / size.height;
  // 窓の大きさ（画像に対する割合）: 横長の画像は横が余り、縦長の画像は縦が余る
  const [ww, wh] = ratio > frame ? [frame / ratio, 1] : [1, ratio / frame];
  const percent = (center: number, window: number) => (window >= 1 ? 50 : Math.round((coverStart(center, window) / (1 - window)) * 1000) / 10);
  return `${percent(hotspot.x, ww)}% ${percent(hotspot.y, wh)}%`;
}

/** 切り抜きの割合から、元画像での画素の範囲 */
export function cropRect(width: number, height: number, crop: Crop): CropRect {
  const left = Math.round(width * crop.left);
  const top = Math.round(height * crop.top);
  return { left, top, width: Math.max(1, Math.round(width * (1 - crop.left - crop.right))), height: Math.max(1, Math.round(height * (1 - crop.top - crop.bottom))) };
}

// 小数の誤差を丸める（CSS の百分率に指定する値のため4桁で十分）
const unit = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4;

/** 元の画像に対する見せたい点を、切り抜いた後の画像に対する割合に変換（範囲の外は端に寄せる） */
export function croppedHotspot(hotspot: Hotspot, crop: Crop): Hotspot {
  const w = 1 - crop.left - crop.right;
  const h = 1 - crop.top - crop.bottom;
  return {
    x: unit((hotspot.x - crop.left) / w),
    y: unit((hotspot.y - crop.top) / h),
    ...(hotspot.width !== undefined && hotspot.height !== undefined ? { width: unit(hotspot.width / w), height: unit(hotspot.height / h) } : {}),
  };
}
