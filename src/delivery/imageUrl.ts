import type { GetDeliveredFileData } from '../gen/delivery/types.gen.ts';
import { SIGNATURE_PARAM, signatureScopeOf } from '../schema/fileSignature.ts';

/* 配信の URL の画像の変換: クエリは配信のホストの操作 get_delivered_file の parameters（文書から生成した型） */

/** 画像の変換のクエリ（w と h は表示の画素、rect は元の画像の画素での切り抜き left,top,width,height、auto=format はブラウザーに合わせた形式） */
export type ImageParams = Readonly<Omit<NonNullable<GetDeliveredFileData['query']>, 'download' | 'sig'>>;

/** 切り抜いた範囲（元の画像の画素、左上と大きさ、1画素以上） */
export type CropRect = Readonly<{ left: number; top: number; width: number; height: number }>;

/** 切り抜きの範囲のクエリ rect の値 */
export const rectParam = ({ left, top, width, height }: CropRect): string => [left, top, width, height].map(Math.round).join(',');

/**
 * URL に画像の変換のクエリを設定（ほかのクエリは残す）
 * - 署名つきの URL は、範囲が any のものだけ（exact は変換も署名の対象なので、変換を足してから署名する。失敗は例外 exact_signed_url）
 */
export function withImageParams(url: string, params: ImageParams): string {
  const u = new URL(url);
  if (u.searchParams.has(SIGNATURE_PARAM) && signatureScopeOf(u) !== 'any') throw new Error('exact_signed_url: add image params before signing (withImageParams, then signMediaUrl)');
  for (const [name, value] of Object.entries(params)) if (value !== undefined) u.searchParams.set(name, value);
  return u.href;
}
