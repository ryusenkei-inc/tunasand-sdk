import { audienceOf, isPrivateCollection, type CollectionSchema, type Collection, type FieldDef } from './collection.ts';
import { deliveredFields } from './values.ts';
import { API_BASE } from '../internal/apiBase.ts';

/* 配信 API の値の型の定義の生成（導入先のリポに置き、サーバーとのずれを検査で止める）
   形: 公開の SDK の ItemOf・FieldValue と同じ値の形（参照は id、ファイルは DeliveredFile、本文は Body、値なしは null）
   含めるもの: コレクションの id・項目の key・値の種類・複数か・選択肢の値（コードが前提にする形）
   含めないもの: 表示名・文字数の上限・URL の形（ワークスペースの編集で変わるため、導入先は配信 API から実行時に読む）、配信しない項目
   出力: 安定した文字列（同じスキーマから同じ文、検査は文の一致） */

/** 生成した型の定義が SDK から読む型の import の元 */
const SDK = '@tunasand/sdk';

/** 型の import のレコード（指定は JSON の文字列の形） */
const importLine = (names: readonly string[], spec: string) => `import type { ${names.join(', ')} } from ${JSON.stringify(spec)};`;

/** プロパティの名前（識別子でない key は JSON の文字列の形） */
const propertyName = (key: string) => (/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key));

/** 生成できる項目の型（singleOf の分岐と同じ。配信 API が知らない型を返したら UnknownFieldTypeError） */
const GENERATED_TYPES: Readonly<Record<FieldDef['type'], true>> = { text: true, long_text: true, datetime: true, end_user: true, channel: true, account: true, label: true, segment: true, email: true, phone: true, url: true, decimal: true, money: true, date: true, reference: true, number: true, boolean: true, select: true, status: true, file: true, rich_text: true, object: true };

/** 生成できない項目の型（code は unknown_field_type、path はコレクションのスラッグからの項目の key の道） */
export class UnknownFieldTypeError extends Error {
  readonly code = 'unknown_field_type';
  readonly path: string;
  readonly fieldType: string;
  constructor(path: string, fieldType: string) {
    super(`unknown_field_type: ${path} (${fieldType})`);
    this.path = path;
    this.fieldType = fieldType;
  }
}

/** 生成できない型の最初の項目（なければ null） */
function unknownFieldOf(fields: readonly FieldDef[], at: string): UnknownFieldTypeError | null {
  for (const f of fields) {
    const path = `${at}.${f.key}`;
    if (!Object.hasOwn(GENERATED_TYPES, f.type)) return new UnknownFieldTypeError(path, String(f.type));
    const inner = f.type === 'object' ? unknownFieldOf(f.fields, path) : null;
    if (inner) return inner;
  }
  return null;
}

const pascal = (id: string) => id.replace(/(^|[-_])(\w)/g, (_, __, ch: string) => ch.toUpperCase());

/** 項目の1つ分の値の型（SDK の SingleValue と同じ） */
function singleOf(f: FieldDef, indent: string): string {
  switch (f.type) {
    case 'text':
    case 'long_text':
    case 'datetime':
    case 'end_user':
    case 'channel':
    case 'account':
    case 'label':
    case 'segment':
    case 'email':
    case 'phone':
    case 'url':
    case 'decimal':
    case 'date':
      return 'string';
    case 'reference':
      return 'RecordRef';
    case 'money':
      return 'Money';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'select':
    case 'status':
      return f.options.map((o) => JSON.stringify(o.value)).join(' | ') || 'string';
    case 'file':
      return 'DeliveredFile | null';
    case 'rich_text':
      return 'Body<DeliveredFile | null>';
    case 'object':
      return `{\n${fieldsOf(f.fields, `${indent}  `, () => false)}\n${indent}}`;
  }
}

/** 項目の値の型（SDK の FieldValue と同じ、複数は readonly の配列、値なしは null） */
const valueOf = (f: FieldDef, indent: string) => {
  const one = singleOf(f, indent);
  if ('multiple' in f && f.multiple) return `readonly ${one.includes(' | ') ? `(${one})` : one}[] | null`;
  return one.endsWith(' | null') ? one : `${one} | null`;
};

/** 項目の種類（まとまりの中を含む、配信する項目 deliveredFields の結果に当てる） */
const kindsOf = (fields: readonly FieldDef[]): FieldDef['type'][] => fields.flatMap((f) => [f.type, ...(f.type === 'object' ? kindsOf(f.fields) : [])]);

/** 項目の並び（optional は省略可の項目: 最上位のアクセス権の項目は read_entitled を持たない鍵の応答にないため） */
const fieldsOf = (fields: readonly FieldDef[], indent: string, optional: (f: FieldDef) => boolean) => fields.map((f) => `${indent}readonly ${propertyName(f.key)}${optional(f) ? '?' : ''}: ${valueOf(f, indent)};`).join('\n');

const typeOf = (t: Collection) => `export type ${pascal(t.slug)} = ItemSystemValues & Readonly<{\n${fieldsOf(deliveredFields(t), '  ', (f) => audienceOf(f, t) === 'entitled')}\n}>;`;

/**
 * スキーマから配信 API の値の型の定義（TypeScript のアプリの文）
 * - コレクションごとに `export type <PascalCase のコレクションのスラッグ>`
 * - 全体の対応 `ContentTypes`（キーはスラッグ）とスラッグの一覧 `COLLECTION_SLUGS`
 * - types: 配信するコレクションだけ（files のコレクションを除いた一覧、配信 API の `/collections` の値）。非公開のコレクションは渡されても除く
 * - 例外: 生成できない項目の型（サーバーが SDK より新しい型を返した）は UnknownFieldTypeError
 */
export function typesSourceOf(collectionSchema: Pick<CollectionSchema, 'collections'>): string {
  const collections = collectionSchema.collections.filter((t) => !isPrivateCollection(t)).sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const t of collections) {
    const unknown = unknownFieldOf(deliveredFields(t), t.slug);
    if (unknown) throw unknown;
  }
  const kinds = new Set(collections.flatMap((t) => kindsOf(deliveredFields(t))));
  const uses = (kind: FieldDef['type']) => kinds.has(kind);
  const delivery = ['ItemSystemValues', ...(uses('file') || uses('rich_text') ? ['DeliveredFile'] : []), ...(uses('reference') ? ['RecordRef'] : [])].sort();
  return [
    `// Generated from the workspace schema (GET ${API_BASE}/collections). Do not edit; regenerate with tunasand types.`,
    importLine(delivery, `${SDK}/site/delivery`),
    ...(uses('rich_text') ? [importLine(['Body'], `${SDK}/rich-text`)] : []),
    ...(uses('money') ? [importLine(['Money'], '@tunasand/foundation/money')] : []),
    '',
    ...collections.flatMap((t) => [typeOf(t), '']),
    `export type ContentTypes = {\n${collections.map((t) => `  ${JSON.stringify(t.slug)}: ${pascal(t.slug)};`).join('\n')}\n};`,
    '',
    `export const COLLECTION_SLUGS = [${collections.map((t) => JSON.stringify(t.slug)).join(', ')}] as const;`,
    '',
  ].join('\n');
}
