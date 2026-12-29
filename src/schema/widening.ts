import type { SchemaChange } from './changes.ts';

/* スキーマの範囲を広げる変更（widen_schema）: 上限の外のデータに届くようになるので、委任の付与では行えない
   - 機密の印を外す、提供の範囲を広げる、権利の印を変える、公開の能力を加える、個人の情報の分類を弱める
   - 集計の元を変える（元のコレクションの値が、集計のコレクションから読める）
   - 削除したコレクションを同じ id で足し直す（残ったレコードが、新しい宣言で読める） */

const WIDENING_KINDS: ReadonlySet<SchemaChange['kind']> = new Set(['publication-added', 'audience-widened', 'pii-narrowed']);

/** 集計の元と形（どれかを変えれば、読める値が変わる） */
const WIDENING_ATTRIBUTES: ReadonlySet<string | undefined> = new Set(['source', 'subject', 'dimensions', 'measures', 'bucket', 'entitlement']);

/** 範囲を広げる変更か */
export function isWidening({ kind, path, params, readded }: SchemaChange): boolean {
  if (WIDENING_KINDS.has(kind) || readded) return true;
  if (kind !== 'collection-changed') return false;
  return path === 'private' ? params?.private !== 'yes' : WIDENING_ATTRIBUTES.has(path);
}
