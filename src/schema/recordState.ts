/* レコードの公開の状態: 保存の値（_status）と予約の時刻（_scheduled_at）から導く派生の状態と、未公開の変更（_has_draft） */

/** レコードの派生の状態（予約は予約の時刻のある下書きか公開中のレコード） */
export const RECORD_STATES = ['draft', 'scheduled', 'published'] as const;
export type RecordState = (typeof RECORD_STATES)[number];

/**
 * レコードの操作（API のレコードの _viewer_can、edit は編集の画面で値を変えられるか。判定は save と同じ）
 * - publish は公開・予約・再公開・変更の公開、unpublish は予約の取り消しか下書きに戻す、discard は未公開の変更の破棄
 */
export const RECORD_ACTIONS = ['edit', 'save', 'publish', 'unpublish', 'discard', 'delete'] as const;
export type RecordAction = (typeof RECORD_ACTIONS)[number];

/** 公開中・予約のレコードの未公開の変更（none はなし） */
export type RecordChanges = 'none' | 'draft';

/** 状態の判定に使うレコードの値（持ち主の項目と _created_by を含む） */
export type RecordRow = Readonly<Record<string, unknown>> & Readonly<{ _status: string; _scheduled_at?: unknown; _has_draft?: unknown }>;

/** 保存の値と予約の時刻からの派生の状態（予約の時刻が先） */
export const recordPublishingStateOf = (status: unknown, scheduledAt: unknown): RecordState => (typeof scheduledAt === 'string' ? 'scheduled' : status === 'published' ? 'published' : 'draft');

/** 公開中か予約の状態か */
export const isLiveState = (state: RecordState): boolean => state === 'published' || state === 'scheduled';

/** API のレコードの判定に使う値（_status の既定は公開の管理がないコレクションの値） */
export const recordRowOfApi = (record: Readonly<Record<string, unknown>>, status = ''): RecordRow => ({ ...record, _status: typeof record._status === 'string' ? record._status : status });

/** レコードの派生の状態と未公開の変更 */
export function recordStateOf(row: RecordRow): { state: RecordState; changes: RecordChanges } {
  const state = recordPublishingStateOf(row._status, row._scheduled_at);
  const changes: RecordChanges = isLiveState(state) && row._has_draft === true ? 'draft' : 'none';
  return { state, changes };
}
