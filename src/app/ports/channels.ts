import { ChannelModeSchema } from '../../gen/app/schemas.gen.ts';

/* チャネル、接続、データの扱い、表示名の取り直しの値（型は文書 app.json の生成） */

/** Web サイトのチャネルの種類 */
export const SITE_CHANNEL_KIND = 'site';
/** 外部のアカウントのモード（live は本番のアカウント、sandbox はサンドボックスのプロジェクトが繋ぐアカウント） */
export const CHANNEL_MODES = ChannelModeSchema.enum;

/** 宣言の上限（種類の数、見出しの字数、種類ごとの設定の数、設定の形の正規表現の字数、repeater の行のフィールドの数） */
const APP_CHANNEL_KIND_LIMITS = { kindsMax: 10, labelMaxChars: 80, followLabelMaxChars: 20, settingsMax: 30, patternMaxChars: 500, rowFieldsMax: 10 } as const satisfies Readonly<Record<string, number>>;
/** チャネルの値の上限（名前の字数、文字の設定の値の字数、repeater の行の数、アドレスのローカル部の字数、外部のキーの字数） */
const APP_CHANNEL_LIMITS = { nameMaxChars: 80, textSettingMaxChars: 2000, rowsMax: 50, localMaxChars: 64, externalKeyMaxChars: 255 } as const satisfies Readonly<Record<string, number>>;

/** 設定の形の正規表現（宣言の pattern の全体の一致。誤った宣言は null） */
export function channelSettingPattern(pattern: string): RegExp | null {
  try {
    return new RegExp(`^(?:${pattern})$`, 'u');
  } catch {
    return null;
  }
}

/** 接続の種類とスコープの上限（1つのアプリの種類の数、スコープの数、表示名の字数、接続の名前の字数） */
const CONNECTION_LIMITS = { kindsMax: 8, scopesMax: 20, labelMaxChars: 80, nameMaxChars: 80 } as const satisfies Readonly<Record<string, number>>;
/** 外のサービスの名前の鮮度の期間（取得からこの時間を過ぎた名前は取り直す。1日） */
export const DISPLAY_NAME_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** 取り直しの経路が1回に取り直す人数の上限 */
export const DISPLAY_NAME_REFRESH_MAX = 100;
/** 名前が取り直しの対象か（名前がないか、取得の日時がないか、鮮度の期間を過ぎた。now はエポックからのミリ秒） */
export const displayNameStale = (name: string | null | undefined, fetchedAt: string | null | undefined, now: number): boolean =>
  !name || !fetchedAt || !(Date.parse(fetchedAt) > now - DISPLAY_NAME_MAX_AGE_MS);
