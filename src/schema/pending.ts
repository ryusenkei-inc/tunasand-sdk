/* 承認待ちのマスタ: 記事のトピック・技術に、マスタにない語を追加の依頼の ID（`req:<ID>`）で仮に保持
   承認: マスタのレコードを作成し、記事の値をレコードの ID に置き換え
   却下: 記事から削除
   公開: 承認待ちの値を含む記事は公開できない（公開中の記事への保存も不可） */

/** 承認待ちの値の接頭辞 */
export const PENDING_PREFIX = 'req:';
const PREFIX = PENDING_PREFIX;

/** 追加の依頼を記事に付ける値 */
export const pendingValue = (requestId: string) => `${PREFIX}${requestId}`;

/** 記事の値のうち、承認待ちの依頼の ID */
export const pendingIds = (values: readonly string[]) => values.filter((v) => v.startsWith(PREFIX)).map((v) => v.slice(PREFIX.length));
