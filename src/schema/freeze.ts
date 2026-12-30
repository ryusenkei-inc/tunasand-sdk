import { type AfterFreeze, type Collection, type FieldDef, hasPublication, isListCollection } from './collection.ts';
import { schemaProblemText as text } from './problems.ts';

/* 凍結
   - 能力 freeze は公開の管理を持たない一覧のコレクションだけが持つ（凍結の判定の対象を、編集中の版のないレコードの値に限るため）
   - after_freeze は能力を持つコレクションの最上位の項目だけが宣言できる
   - 遷移の after_freeze は、凍結の後も変更を受け付ける（mutable の）選択とステータスの項目だけが宣言できる */

/** 凍結の能力を持つか */
export const isFreezable = (collection: Pick<Collection, 'freeze'>): boolean => collection.freeze !== undefined;

/** 項目の凍結の後の書き込み */
export const afterFreezeOf = (f: FieldDef): AfterFreeze => f.after_freeze ?? 'locked';

/** 凍結の宣言の誤り（スキーマの検査、schema.ts） */
export function freezeProblems(collection: Collection): string[] {
  const id = collection.slug;
  const problems: string[] = [];
  if (isFreezable(collection) && (!isListCollection(collection) || hasPublication(collection))) problems.push(text('freeze_list_only', { collection: id }));
  const nested = (fields: readonly FieldDef[], path: string): string[] =>
    fields.flatMap((f) => [...(f.after_freeze !== undefined ? [text('after_freeze_nested', { collection: id, field: `${path}${f.key}` })] : []), ...(f.type === 'object' ? nested(f.fields, `${path}${f.key}.`) : [])]);
  for (const f of collection.fields) {
    if (f.type === 'object') problems.push(...nested(f.fields, `${f.key}.`));
    if (f.after_freeze !== undefined && !isFreezable(collection)) problems.push(text('after_freeze_without_freeze', { collection: id, field: f.key }));
    const narrowed = (f.type === 'select' || f.type === 'status') && f.transitions?.some((t) => t.after_freeze !== undefined);
    if (narrowed && afterFreezeOf(f) !== 'mutable') problems.push(text('transition_after_freeze_mutable', { collection: id, field: f.key }));
  }
  return problems;
}
