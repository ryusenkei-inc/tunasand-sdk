/* 記事の説明の長さ: 説明は本文の導入から作成（excerptOf）、人は別に入力しない
   使用: meta description・OG の説明（一覧の excerpt はそのまま） */

/** meta description の長さの上限（検索結果で省略されにくい字数の目安） */
export const DESCRIPTION_MAX = 120;

/**
 * 説明を meta description の長さに調整
 * - 上限を超える場合: 上限までの最後の句点まで
 * - 句点がない場合: 上限で切って省略の記号
 */
export function descriptionOf(excerpt: string, max = DESCRIPTION_MAX): string {
  if ([...excerpt].length <= max) return excerpt;
  const head = [...excerpt].slice(0, max).join('');
  const end = head.lastIndexOf('。');
  return end > 0 ? head.slice(0, end + 1) : `${[...head].slice(0, max - 1).join('')}…`;
}
