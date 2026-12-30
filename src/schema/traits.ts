import { fieldPiiOf, isListCollection, hasPublication, bodyFieldOf, type CollectionSchema, type Collection, type FieldDef } from './collection.ts';
import { fieldIdOf } from './fieldIds.ts';

/* コレクションの性質: 核（API のサーバー・ワークスペース・MCP）がコレクションの id でなく、コレクションの宣言から判定する性質
   主のコレクション: 公開の管理と本文の項目を持つ一覧のコレクションでスキーマの先頭（MCP の入稿・制作の案内・アートディレクターの対象）
   出典: 最上位の複数のまとまりの項目 sources で、参照の項目 source と注記 note を持つもの
   - 出典のコレクション: 項目 source の参照先（共有のレコード、URL で重複を判定）
   アカウントに結び付くコレクション: コレクションの宣言ではなく設定 account_link（本体の AccountLink） */

/** 出典の項目と、内側の項目の key */
export const SOURCES_FIELD = { key: 'sources', source: 'source', note: 'note' } as const;

/** 出典の項目の定義（参照の項目 source の参照先 to） */
export type SourcesField = Extract<FieldDef, { type: 'object' }> & Readonly<{ to: string }>;

/** 主のコレクションか（公開の管理と本文の項目を持つ一覧のコレクション） */
const isPrimaryCandidate = (collection: Collection): boolean => isListCollection(collection) && hasPublication(collection) && bodyFieldOf(collection) !== null;

/** 主のコレクション（スキーマの順で先頭、なければ null） */
export const primaryCollectionOf = (schema: CollectionSchema): Collection | null => schema.collections.find(isPrimaryCandidate) ?? null;

/** 主のコレクション（なければ例外: そのコレクションを前提にする画面・処理だけが使用） */
export function requiredPrimaryCollectionOf(collectionSchema: CollectionSchema): Collection {
  const collection = primaryCollectionOf(collectionSchema);
  if (!collection) throw new Error('content schema has no collection with publishing and a body field');
  return collection;
}

/** カレンダーの札に出せる項目の種類（1つの値で、値を文字にそのまま出せるもの） */
const CALENDAR_CARD_TYPES: ReadonlySet<string> = new Set(['text', 'long_text', 'number', 'boolean', 'email', 'phone', 'url', 'date', 'datetime', 'select', 'status', 'account']);

/** カレンダーの予定に添える項目の種類（end は期間の終わり、person は人、card は札に出す項目） */
export type CalendarAttachment = 'end' | 'person' | 'card';

/** カレンダーの予定に添えられる項目か（最上位で開始と別の項目、1つの値、機微でない。end は開始と同じ種類、person はアカウント） */
export function calendarAttachable(collection: Collection, start: FieldDef, f: FieldDef, kind: CalendarAttachment): boolean {
  if (f.key === start.key || ('multiple' in f && f.multiple) || fieldPiiOf(collection, f) === 'sensitive') return false;
  return kind === 'end' ? f.type === start.type : kind === 'person' ? f.type === 'account' : CALENDAR_CARD_TYPES.has(f.type);
}

/** コレクションの出典の項目（なければ null） */
export function sourcesFieldOf(collection: Pick<Collection, 'fields'>): SourcesField | null {
  const f = collection.fields.find((x) => x.key === SOURCES_FIELD.key);
  if (f?.type !== 'object' || !f.multiple) return null;
  const source = f.fields.find((x) => x.key === SOURCES_FIELD.source);
  return source?.type === 'reference' && !source.multiple ? { ...f, to: source.to } : null;
}

/** 出典のコレクション（出典の項目の参照先でスキーマの順で先頭、なければ null） */
export function sourceCollectionOf(schema: CollectionSchema): Collection | null {
  for (const collection of schema.collections) {
    const field = sourcesFieldOf(collection);
    const target = field && schema.collections.find((x) => x.id === field.to);
    if (target) return target;
  }
  return null;
}

/** 出典の値にある参照の ID（注の順、空と形の誤りは除外） */
export const sourceIdsOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).flatMap((item) => {
    const id = item && typeof item === 'object' ? (item as Record<string, unknown>)[SOURCES_FIELD.source] : undefined;
    return typeof id === 'string' && id ? [id] : [];
  });
