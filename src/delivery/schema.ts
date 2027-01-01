import { type Collection, collectionByRef, type CollectionSchema, type FieldDef, type PageDef, type PageRecord } from '../internal/schemaDocument.ts';
import { instantOf, plainDateOf, utcText } from '../internal/temporal.ts';

/* スキーマの宣言から値を取る補助: 選択肢の表示名・項目の宣言・ページのパス・プロジェクトのタイムゾーンの日時
   スキーマ: プロジェクトのコンテンツスキーマ（導入先の設定、コレクションのスラッグか id と項目の key は呼び出す側が指定） */

/** コレクション（スラッグか id から、なければ例外: 導入先の設定の誤り） */
function collectionOf(schema: CollectionSchema, collection: string): Collection {
  const found = collectionByRef(schema, collection);
  if (!found) throw new Error(`content schema has no collection ${collection}`);
  return found;
}

/** 選択肢の項目の選択肢（まとまりの中の項目は `links.kind` の形、選択肢の項目でなければ空） */
function optionsOf(collection: Collection, key: string) {
  const [head, ...rest] = key.split('.');
  let field = collection.fields.find((f) => f.key === head);
  for (const k of rest) field = field?.type === 'object' ? field.fields.find((f) => f.key === k) : undefined;
  return field?.type === 'select' || field?.type === 'status' ? field.options : [];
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

type PageRule = NonNullable<PageDef['public']>[number];

/** パスの雛形の変数 {key} */
const PATH_VARIABLE = /\{([^{}]+)\}/g;

/** 条件とパスの変数に使う値の文字（文字と数。ほかと空の文字は値なし） */
const textOf = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : typeof value === 'number' ? String(value) : undefined);

/** レコードのページの宣言（宣言の順に、when に合い、パスに変数を持つ最初の宣言。変数のないパスは一覧のページ） */
const pageOf = (collection: Collection, values: PageRecord): PageDef | undefined =>
  collection.pages?.find((p) => p.path.search(PATH_VARIABLE) >= 0 && (!p.when || p.when.in.includes(textOf(values[p.when.key]) ?? '')));

/** 雛形の変数に値を入れたパス（値のない変数があれば undefined） */
function expandedPath(template: string, values: PageRecord): string | undefined {
  let missing = false;
  const path = template.replace(PATH_VARIABLE, (_, key: string) => {
    const text = textOf(values[key]);
    if (text === undefined) missing = true;
    return encodeURIComponent(text ?? '');
  });
  return missing ? undefined : path;
}

/** 公開中の条件の1つに合うか（not_future の日時は時差つきの日時の形だけ） */
function ruleHolds(rule: PageRule, values: PageRecord, now: Date): boolean {
  const value = values[rule.key];
  if ('in' in rule) return rule.in.includes(textOf(value) ?? '');
  if ('not_in' in rule) return !rule.not_in.includes(textOf(value) ?? '');
  if ('truthy' in rule) return Boolean(value);
  if (value === null || value === undefined || value === '') return true;
  const at = typeof value === 'string' ? instantOf(value) : null;
  return at !== null && at.epochMilliseconds <= now.getTime();
}

/** レコードのページのパス（コレクションのページの宣言から。合う宣言がないか、パスの値がなければ undefined。配信のレコードの _path を持たない値のため） */
export function pagePath(schema: CollectionSchema, collection: string, values: PageRecord): string | undefined {
  const page = pageOf(collectionOf(schema, collection), values);
  return page && expandedPath(page.path, values);
}

/** 公開中のレコードのページのパス（pagePath のうち、宣言の公開中の条件 public にすべて合うものだけ。now は予約の公開日時と比べる時刻。配信のレコードの _public_path を持たない値のため） */
export function publicRecordPathOf(schema: CollectionSchema, collection: string, values: PageRecord, now: Date = new Date()): string | undefined {
  const page = pageOf(collectionOf(schema, collection), values);
  return page && (page.public ?? []).every((r) => ruleHolds(r, values, now)) ? expandedPath(page.path, values) : undefined;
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
