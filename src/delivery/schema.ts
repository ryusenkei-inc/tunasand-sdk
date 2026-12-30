import { optionsOf, collectionByRef } from '../schema/collection.ts';
import { pagePathOf } from '../schema/page.ts';
import type { Collection, CollectionSchema, FieldDef, PageRecord } from '../schema/index.ts';
import { instantOf, plainDateOf, utcText } from '../internal/temporal.ts';

/* スキーマの宣言から値を取る補助: 選択肢の表示名・項目の宣言・ページの URL・プロジェクトのタイムゾーンの日時
   スキーマ: プロジェクトのコンテンツスキーマ（導入先の設定、コレクションのスラッグか id と項目の key は呼び出す側が指定） */

/** コレクション（スラッグか id から、なければ例外: 導入先の設定の誤り） */
function collectionOf(schema: CollectionSchema, collection: string): Collection {
  const found = collectionByRef(schema, collection);
  if (!found) throw new Error(`content schema has no collection ${collection}`);
  return found;
}

/** 選択肢の項目から表示名の表（値 → 表示名、key はまとまりの中なら `links.kind` の形、選択肢の項目でなければ空） */
export const optionLabels = <K extends string = string>(schema: CollectionSchema, collection: string, key: string): Readonly<Record<K, string>> =>
  Object.fromEntries(optionsOf(collectionOf(schema, collection), key).map((o) => [o.value, o.label])) as Record<K, string>;

/** コレクションの項目（なければ例外: 導入先の設定の誤り） */
export function fieldOf(schema: CollectionSchema, collection: string, key: string): FieldDef {
  const field = collectionOf(schema, collection).fields.find((f) => f.key === key);
  if (!field) throw new Error(`collection ${collection} has no field ${key}`);
  return field;
}

/** 項目の宣言の上限（宣言がなければ例外） */
export function limitOf(field: FieldDef, name: 'max_items' | 'max_length'): number {
  const value = (field as Partial<Record<typeof name, number>>)[name];
  if (value === undefined) throw new Error(`field ${field.key} has no ${name} declaration`);
  return value;
}

/** ページのパス（コレクションの宣言 pages から、ページのないコレクションは例外） */
export function pagePath(schema: CollectionSchema, collection: string, record: PageRecord): string {
  const path = pagePathOf(collectionOf(schema, collection), record);
  if (path === null) throw new Error(`collection has no site page: ${collection}`);
  return path;
}

/** プロジェクトのタイムゾーンでの表示用の日付と日時の組（ほかの日時の計算は Temporal） */
export type DeliveryClock = Readonly<{
  timeZone: string;
  /** 日時の項目から、タイムゾーンの日付と UTC の日時（日付だけの値はその日の始まり、日時の形でない値はそのまま） */
  dated: (value: string) => Readonly<{ date: string; at: string }>;
}>;

/** 日時の変換を作成（timeZone はプロジェクトの設定にある IANA の名前） */
export function createDeliveryClock(timeZone: string): DeliveryClock {
  const dated = (value: string): Readonly<{ date: string; at: string }> => {
    const date = plainDateOf(value);
    if (date) return { date: value, at: utcText(date.toZonedDateTime(timeZone).toInstant()) };
    const at = instantOf(value);
    return at ? { date: at.toZonedDateTimeISO(timeZone).toPlainDate().toString(), at: utcText(at) } : { date: value, at: value };
  };
  return { timeZone, dated };
}
