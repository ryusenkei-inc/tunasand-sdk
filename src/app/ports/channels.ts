import { ChannelModeSchema } from '../../gen/app/schemas.gen.ts';

/* チャネル、接続、データの扱い、表示名の取り直しの値（型は文書 app.json の生成） */

/** Web サイトのチャネルの種類 */
export const SITE_CHANNEL_KIND = 'site';
/** 外部のアカウントのモード（live は本番のアカウント、sandbox はサンドボックスのプロジェクトが繋ぐアカウント） */
export const CHANNEL_MODES = ChannelModeSchema.enum;

/** 設定の形の正規表現（宣言の pattern の全体の一致。誤った宣言は null） */
export function channelSettingPattern(pattern: string): RegExp | null {
  try {
    return new RegExp(`^(?:${pattern})$`, 'u');
  } catch {
    return null;
  }
}

/** 外のサービスの名前の鮮度の期間（取得からこの時間を過ぎた名前は取り直す。1日） */
export const DISPLAY_NAME_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** 取り直しの経路が1回に取り直す人数の上限 */
export const DISPLAY_NAME_REFRESH_MAX = 100;
/** 名前が取り直しの対象か（名前がないか、取得の日時がないか、鮮度の期間を過ぎた。now はエポックからのミリ秒） */
export const displayNameStale = (name: string | null | undefined, fetchedAt: string | null | undefined, now: number): boolean =>
  !name || !fetchedAt || !(Date.parse(fetchedAt) > now - DISPLAY_NAME_MAX_AGE_MS);
