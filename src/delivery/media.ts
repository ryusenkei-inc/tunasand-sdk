import { isUuid, parseInfraId } from '../internal/wire.ts';

import { cropRect, croppedHotspot } from '../schema/image.ts';
import { mediaUrlIn } from '../schema/mediaUrl.ts';
import type { DeliveredFile, Media } from '../schema/index.ts';
import { type CropRect, rectParam, withImageParams } from './imageUrl.ts';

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
