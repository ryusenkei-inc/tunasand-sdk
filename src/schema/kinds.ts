import { type Collection, type FieldDef, END_USER_FIELD_TYPE, hasPublication } from './collection.ts';
import { isFilesCollection } from './filesCollection.ts';
import { schemaProblemText as text } from './problems.ts';

/* コレクションの種類（ハンドブックの data.md の「コレクションの種類」）: 宣言の kind、省略は standard
   files は組み込みの1つだけで宣言しない
   時系列 timeseries: 宣言の検査だけ。置き場がないので、スキーマの保存とアプリのインストールで作成を拒む（unavailableKindProblems）
   集計 aggregate: 作り直す処理だけが書く。source のない集計はアプリの処理が書く（source のある宣言の集計は作り直しの仕組みがないので作成を拒む） */

export const COLLECTION_KINDS = ['standard', 'files', 'timeseries', 'aggregate'] as const;
export type CollectionKind = (typeof COLLECTION_KINDS)[number];

/** 宣言できる種類 */
export const DECLARED_COLLECTION_KINDS = ['standard', 'timeseries', 'aggregate'] as const satisfies readonly CollectionKind[];
export type DeclaredCollectionKind = (typeof DECLARED_COLLECTION_KINDS)[number];

/** 集計の時間の区切り */
export const AGGREGATE_BUCKETS = ['hour', 'day', 'month'] as const;
export type AggregateBucket = (typeof AGGREGATE_BUCKETS)[number];

/** 集計の値の求め方 */
export const AGGREGATE_OPS = ['count', 'sum', 'min', 'max'] as const;
export type AggregateOp = (typeof AGGREGATE_OPS)[number];

/** 集計の値（field は数値のフィールドの key） */
export type AggregateMeasure = Readonly<{ field: string; op: AggregateOp }>;

/** 集計の上限（次元の数、まとめの1回の行の数の指定） */
export const AGGREGATE_LIMITS = { dimensionsMax: 8, rollupRowsMax: 10_000 } as const satisfies Readonly<Record<string, number>>;

/** 種類ごとの宣言の項目（コレクションの key） */
const KIND_DECLARATIONS = {
  standard: [],
  files: [],
  timeseries: ['time', 'dimensions', 'subject'],
  aggregate: ['time', 'dimensions', 'source', 'bucket', 'measures'],
} as const satisfies Readonly<Record<CollectionKind, readonly (keyof Collection)[]>>;

/** 時系列と集計が持たない能力に頼る宣言 */
const UNSUPPORTED_DECLARATIONS = ['pages', 'counts', 'og', 'entitlement', 'self_ops', 'form', 'publish_checks'] as const satisfies readonly (keyof Collection)[];

export const kindOf = (collection: Collection): CollectionKind => (isFilesCollection(collection) ? 'files' : (collection.kind ?? 'standard'));

const isDeclared = (value: unknown): boolean => value !== undefined && value !== false && !(Array.isArray(value) && value.length === 0);

/**
 * 個人情報を入れるフィールド: 分類の宣言が none 以外、宣言がなければ連絡先と本人への参照
 * 既定の分類（defaultPiiOf）は文字の種類を広く identifier・freetext にするため、宣言のないフィールドは種類で見る
 */
const isPiiField = (f: FieldDef): boolean => (f.pii !== undefined ? f.pii !== 'none' : f.type === 'email' || f.type === 'phone' || f.type === END_USER_FIELD_TYPE);

const isTimeField = (f: FieldDef | undefined): boolean => f?.type === 'date' || f?.type === 'datetime';

/** 種類の宣言の誤り（文） */
export function kindProblems(collection: Collection): string[] {
  const kind = kindOf(collection);
  const at = collection.slug;
  const fieldOf = (key: string) => collection.fields.find((f) => f.key === key);
  const own: readonly string[] = KIND_DECLARATIONS[kind];
  const foreign = (Object.values(KIND_DECLARATIONS) as readonly (readonly string[])[]).flat().filter((d, i, all) => all.indexOf(d) === i && !own.includes(d) && isDeclared(collection[d as keyof Collection]));
  const problems = foreign.map((declaration) => text('kind_declaration_invalid', { collection: at, kind, declaration }));
  if (kind === 'standard' || kind === 'files') return problems;
  const unsupported = [
    ...(hasPublication(collection) ? ['publication'] : []),
    ...(collection.format === 'object' ? ['format'] : []),
    ...UNSUPPORTED_DECLARATIONS.filter((d) => isDeclared(collection[d])),
  ];
  problems.push(...unsupported.map((declaration) => text('kind_declaration_invalid', { collection: at, kind, declaration })));
  const missing = (key: string) => problems.push(text('kind_field_missing', { collection: at, declaration: 'dimensions', field: key }));
  for (const key of collection.dimensions ?? []) if (!fieldOf(key)) missing(key);
  if (collection.time !== undefined && !isTimeField(fieldOf(collection.time))) problems.push(text('kind_time_invalid', { collection: at, field: collection.time }));
  if (kind === 'timeseries') {
    if (collection.time === undefined) problems.push(text('kind_declaration_required', { collection: at, kind, declaration: 'time' }));
    if (collection.retention_days === undefined) problems.push(text('kind_declaration_required', { collection: at, kind, declaration: 'retention_days' }));
    const subject = collection.subject === undefined ? undefined : fieldOf(collection.subject);
    if (collection.subject !== undefined && subject?.type !== END_USER_FIELD_TYPE) problems.push(text('kind_subject_invalid', { collection: at, field: collection.subject }));
    if (collection.subject === undefined && collection.fields.some(isPiiField)) problems.push(text('kind_declaration_required', { collection: at, kind, declaration: 'subject' }));
    return problems;
  }
  const dimensions = collection.dimensions ?? [];
  if (dimensions.length > AGGREGATE_LIMITS.dimensionsMax) problems.push(text('aggregate_dimensions_too_many', { collection: at, max: AGGREGATE_LIMITS.dimensionsMax }));
  for (const key of dimensions) if (fieldOf(key)?.type === END_USER_FIELD_TYPE) problems.push(text('aggregate_dimension_person', { collection: at, field: key }));
  if ((collection.time === undefined) !== (collection.bucket === undefined)) problems.push(text('aggregate_bucket_pair', { collection: at }));
  const measures = collection.measures ?? [];
  if (!measures.length) problems.push(text('kind_declaration_required', { collection: at, kind, declaration: 'measures' }));
  for (const m of measures) if (fieldOf(m.field)?.type !== 'number') problems.push(text('aggregate_measure_invalid', { collection: at, field: m.field }));
  const declared = new Set([...(collection.time === undefined ? [] : [collection.time]), ...dimensions, ...measures.map((m) => m.field)]);
  for (const f of collection.fields) if (!declared.has(f.key)) problems.push(text('aggregate_field_undeclared', { collection: at, field: f.key }));
  return problems;
}

/** 置き場や作り直しの仕組みがまだない宣言（時系列と、source のある集計）。スキーマの保存とアプリのインストールで作成を拒む */
export const unavailableKindProblems = (collections: readonly Collection[]): string[] =>
  collections.filter((c) => kindOf(c) === 'timeseries' || (kindOf(c) === 'aggregate' && c.source !== undefined)).map((c) => text('collection_kind_unavailable', { collection: c.slug, kind: kindOf(c) }));
