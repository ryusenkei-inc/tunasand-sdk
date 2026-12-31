/* 操作の確認の出し方: GET /api/me の operations の事実（effect）から重さを導く（本体の同じ名前の値と同じ。照合は本体の試験） */

import type * as Gen from '../gen/app/types.gen.ts';
import type { OperationEffect as GenOperationEffect } from '../gen/workspace/types.gen.ts';
import type { Immutable } from '../internal/immutable.ts';

/** 操作の事実（reversal は元に戻せるか、reach は影響の範囲、external は外部への影響、access は権限か認証情報を変えるか） */
export type OperationEffect = Immutable<GenOperationEffect>;

/** 呼び出しの事実（count は対象の件数、trash は対象のコレクションがゴミ箱を持つか） */
export type Invocation = Readonly<Gen.Invocation>;

/** 操作の重さ（light は確認なし、medium は確認のダイアログ、heavy は対象の名前の入力） */
export const CONFIRM_WEIGHTS = ['light', 'medium', 'heavy'] as const;
export type ConfirmWeight = (typeof CONFIRM_WEIGHTS)[number];

/**
 * 事実から操作の重さを導く
 * - 戻せない操作は、件数によらず heavy（対象の名前の入力）
 * - 戻せる操作は、元に戻す操作があり、1件で、外部と権限に関わらないとき light、ほかは medium
 */
export function weightOf(effect: OperationEffect, invocation: Invocation = {}): ConfirmWeight {
  const reach = effect.reach === 'one' && (invocation.count ?? 1) > 1 ? 'many' : effect.reach;
  const reversible = effect.reversal === 'undo' || (effect.reversal === 'trash' && invocation.trash !== false);
  if (!reversible) return 'heavy';
  return effect.reversal === 'undo' && reach === 'one' && !effect.access && !effect.external.length ? 'light' : 'medium';
}

/** 直近のログインとみなす本人の確認からの秒数（operations の recentLogin の操作） */
export const RECENT_LOGIN_WINDOW_SEC = 10 * 60;

/** 直近のログインか（signedInAt は本人の確認の時刻のミリ秒、now はミリ秒） */
export const recentlySignedIn = (signedInAt: number | null | undefined, now: number): boolean => typeof signedInAt === 'number' && signedInAt <= now && now - signedInAt <= RECENT_LOGIN_WINDOW_SEC * 1000;
