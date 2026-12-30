/* 本文のリンク先の形: 許可する形だけを通す（javascript:・data: などはリンクにしない）
   許可: https://・http://・mailto:・サイト内のパス /…・ページ内 #…
   // と /\ で始まる値: ブラウザが別のホストの URL として解釈するため、サイト内のパスとして扱わない
   先頭の一致だけで判定: ブラウザはスキームの前の空白・途中のタブを無視するため、許可の形で始まらない値はすべて拒否 */

import { richTextProblemText as text } from './problems.ts';

const SAFE_HREF = /^(?:https?:\/\/|mailto:|#|\/(?![/\\]))/i;

/** 本文のリンク先として許可する形か（保存の検査とサイトの出力で共通） */
export const isSafeHref = (href: string): boolean => SAFE_HREF.test(href);

/** 許可しないリンク先の問題の文言 */
export const unsafeHrefMessage = (href: string): string => text('link_unsafe', { href });
