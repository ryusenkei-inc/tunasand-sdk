import type { SegmentCondition } from '../app/server/declarations.ts';
import { collectionByRef, type CollectionSchema, fieldByRef } from '../internal/schemaDocument.ts';
import { SegmentDescriptionSchema, SegmentNameSchema, SegmentPredicateSchema, SegmentSchema } from '../gen/workspace/schemas.gen.ts';

/* セグメントの条件の値の部品（形の検査はサーバーが行う） */

export type { SegmentCondition };

/** 条件の1項目（述語か入れ子の組み合わせ） */
type SegmentItem = SegmentCondition['items'][number];

/** 述語 */
export type SegmentPredicate = Exclude<SegmentItem, { op: unknown }>;

/** 入れ子の組み合わせ（述語を持つだけで、さらに入れ子にはしない） */
export type SegmentPredicateGroup = Extract<SegmentItem, { op: unknown }>;

const SEGMENT_ITEMS = SegmentSchema.properties.condition.properties.items;
const ACTIVITY_PREDICATE = SegmentPredicateSchema.oneOf[2].properties;

/** セグメントの上限（述語の数とアクティビティの日数と回数は文書の Segment と SegmentPredicate、名前と説明の字数は SegmentName と SegmentDescription） */
export const SEGMENT_LIMITS = {
  predicatesMax: SEGMENT_ITEMS.maxItems,
  nameMaxChars: SegmentNameSchema.maxLength,
  descriptionMaxChars: SegmentDescriptionSchema.maxLength,
  activityDaysMax: ACTIVITY_PREDICATE.days.maximum,
  activityTimesMax: ACTIVITY_PREDICATE.times.maximum,
} as const;

/** 条件の述語の一覧（入れ子を開く） */
export const predicatesOf = (condition: SegmentCondition): readonly SegmentPredicate[] => condition.items.flatMap((item) => ('kind' in item ? [item] : item.items));

/** 対象を選び終えた述語か（入力の途中の値は空の文字列。レコードは、選んだフィールドごとに値が1つ以上） */
const complete = (p: SegmentPredicate): boolean => {
  switch (p.kind) {
    case 'label': return p.label !== '';
    case 'activity': return p.activity !== '';
    case 'record': return p.set.collection !== '' && Object.entries(p.set.where ?? {}).every(([field, values]) => field !== '' && values.length > 0);
    case 'entitlement': return p.collection !== '' && p.id !== '';
  }
};

/** 入力の途中の条件を、保存の前に止める問題（なければ null） */
export const segmentConditionProblem = (condition: SegmentCondition): 'empty' | 'incomplete' | 'tooMany' | null => {
  const predicates = predicatesOf(condition);
  if (predicates.length === 0) return 'empty';
  if (predicates.length > SEGMENT_LIMITS.predicatesMax) return 'tooMany';
  return predicates.every(complete) ? null : 'incomplete';
};

/**
 * 記録の述語のコレクションと項目を ID にした条件と、見つからない参照の場所（items.<i>.set か items.<i>.items.<j>.set）
 * - 保存する条件はコレクションの ID と項目の内部の id で持つ（入力はスラッグと key も受ける）
 */
export function segmentConditionWithIds(schema: CollectionSchema, condition: SegmentCondition): Readonly<{ condition: SegmentCondition; missing: readonly string[] }> {
  const missing: string[] = [];
  const stored = (p: SegmentPredicate, path: string): SegmentPredicate => {
    if (p.kind !== 'record') return p;
    const collection = collectionByRef(schema, p.set.collection);
    const idOf = (ref: string) => {
      const field = collection && fieldByRef(collection, ref);
      if (!field) missing.push(`${path}.set`);
      return field?.id ?? ref;
    };
    if (!collection) missing.push(`${path}.set`);
    const { field, where, filled } = p.set;
    const set = { ...p.set, collection: collection?.id ?? p.set.collection, ...(field !== undefined && { field: idOf(field) }), ...(where && { where: Object.fromEntries(Object.entries(where).map(([ref, values]) => [idOf(ref), values])) }), ...(filled && { filled: filled.map(idOf) }) };
    return { ...p, set };
  };
  const items = condition.items.map((item, i) => ('kind' in item ? stored(item, `items.${i}`) : { ...item, items: item.items.map((p, j) => stored(p, `items.${i}.items.${j}`)) }));
  return { condition: { ...condition, items }, missing: [...new Set(missing)] };
}
