import type { DeliveryClient } from './client.ts';

/* 配信 API の変更の一覧 GET <基点>/changes の型と、続きを読む補助
   契約: サーバーの配信の changes と同じ
   - change: 取得の時点の状態（upsert は配信 API で取得できるレコード、delete は取得できないレコード）
   - event: 記録のイベント（初回の全件は snapshot）
   - next_cursor: 続きの cursor（変更がなくても返る、保存して次回の since に）、has_more: すぐに続きがある */

/** 変更の一覧の1件（at は配信 API に現れた日時、`ISO 8601` の UTC、previous_slug はスラッグを変えた記録だけの変更の前のスラッグ） */
export type Change = Readonly<{ collection: Readonly<{ id: string; slug: string | null }>; id: string; slug: string; previous_slug?: string; change: 'upsert' | 'delete'; event: 'created' | 'updated' | 'deleted' | 'published' | 'unpublished' | 'snapshot'; at: string }>;

/** 変更の一覧の1ページ */
export type ChangesPage = Readonly<{ data: readonly Change[]; next_cursor: string; has_more: boolean }>;

/**
 * since から has_more がなくなるまで読み、ページごとに apply を呼ぶ（戻り値は次回の since）
 * - apply が成功してから次のページへ進む（失敗したら例外で止まり、保存済みの since から再開できる）
 * - 410（保存の期間を過ぎた cursor）: DeliveryError、since を null にして全件から取り直す
 */
export async function readChanges(client: Pick<DeliveryClient, 'changes'>, since: string | null, apply: (page: ChangesPage) => Promise<void> | void, { limit }: { limit?: number } = {}): Promise<string> {
  let cursor = since;
  for (;;) {
    const page = await client.changes(cursor, limit === undefined ? {} : { limit });
    await apply(page);
    cursor = page.next_cursor;
    if (!page.has_more) return cursor;
  }
}
