import { APP_RECORD_QUERY_LIMITS, newUuidV7 } from '../server.ts';
import type { AggregateRange, AggregateValues, AppPortFailure, AppPortResult, AppRecordAbsence, AppRecordCondition, AppRecordIntake, AppRecordOf, AppRecordPage, AppRecordQuery, AppRecordsPort, AppScope, AppWriteCondition } from '../server.ts';
import type { AppPageRequest, AppWriteOptions } from '../server/types.ts';

type Row = Record<string, unknown>;
type Write = Readonly<{ collection: string; row: Row }>;
type WhereValue = NonNullable<AppRecordQuery['where']>[string];
type Bound = Exclude<Extract<WhereValue, object>, readonly unknown[]>;
const isList = (condition: WhereValue): condition is Extract<WhereValue, readonly unknown[]> => Array.isArray(condition);

/** 1ページの件数の既定と上限（公開の API の一覧と同じ。範囲外は invalid_input） */
const PAGE_DEFAULT = 50;
const PAGE_MAX = 100;

/** 保存の初期値（コレクションの名前ごとのレコード。C は tunasand types --app の AppCollections） */
export type MemoryRecordsSeed<C> = { readonly [K in keyof C & string]?: readonly C[K][] };

/**
 * メモリの records の口の設定
 * - collectionIds: コレクションの名前から collectionId の値（なければ名前と同じ）。口の呼び出しは名前と id のどちらでも同じコレクションを指す
 * - unbound: bound が false のコレクションの名前
 * - intake: intake の答え（なければ null）
 * - search: q が当たる項目の key（コレクションの名前ごと。宣言の題の項目と search を定義した項目）。ないコレクションで q を使うと server_test_search_unset の例外
 * - unique: 一意の組の項目の key（コレクションの名前ごとに組の一覧）。create、createLinked、update は組の値が同じ行があれば duplicate_id で書かない（組の項目のどれかが空の行は重ならない）。ないコレクションで find を使うと server_test_unique_unset の例外
 */
export type MemoryRecordsOptions = Readonly<{
  collectionIds?: Readonly<Record<string, string>>;
  unbound?: readonly string[];
  intake?: (collection: string, id: string) => AppRecordIntake | null;
  search?: Readonly<Record<string, readonly string[]>>;
  unique?: Readonly<Record<string, readonly (readonly string[])[]>>;
}>;

/** rebuild の呼び出し（集計の行は保存せず、呼び出しだけを残す） */
export type MemoryRebuild = Readonly<{ collection: string; range: AggregateRange | null; rows: readonly AggregateValues[] }>;

/** メモリの records の口（本物の口と同じ型。rebuilds は rebuild の呼び出しの記録） */
export type MemoryRecords<C> = AppRecordsPort<C> & Readonly<{ rebuilds: readonly MemoryRebuild[] }>;

const ok = <T>(value: T): AppPortResult<T> => ({ ok: true, value });
const failure = (error: AppPortFailure['error'], params?: AppPortFailure['params']): AppPortFailure => ({ ok: false, error, ...(params && { params }) });
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);

const unsupported = (port: string) => Object.assign(new Error('server_test_unsupported'), { port });

const unset = (code: string, collection: string): never => {
  throw Object.assign(new Error(code), { collection });
};

/** 更新の options.created_at は、今の作成の日時より前のときだけ改める */
const backdatedOf = (row: Row, options: AppWriteOptions | undefined) =>
  options?.created_at !== undefined && (typeof row._created_at !== 'string' || Date.parse(options.created_at) < Date.parse(row._created_at)) ? { _created_at: options.created_at } : {};

/** 保存した行をコレクションの型の値に見る（口の型 AppRecordOf は呼ぶ名前で決まるので、保存した行はここで型を付ける） */
function recordOf<C, K extends string>(row: Row): AppRecordOf<C, K>;
function recordOf(row: Row): unknown {
  return { ...row };
}

const compare = (a: unknown, b: unknown): number | null => ((typeof a === 'string' && typeof b === 'string') || (typeof a === 'number' && typeof b === 'number') ? (a < b ? -1 : a > b ? 1 : 0) : null);

const inBound = (actual: unknown, { gte, lt, lte }: Bound): boolean => {
  const within = (limit: number | string | undefined, test: (order: number) => boolean) => {
    if (limit === undefined) return true;
    const order = compare(actual, limit);
    return order !== null && test(order);
  };
  return within(gte, (order) => order >= 0) && within(lt, (order) => order < 0) && within(lte, (order) => order <= 0);
};

/** 値の一致（複数の値の項目は値を含めば当たる） */
const equal = (actual: unknown, wanted: unknown): boolean => (Array.isArray(actual) ? actual.includes(wanted) : actual === wanted);

const matchesValue = (actual: unknown, condition: WhereValue): boolean => {
  if (condition === null) return actual === null || actual === undefined;
  if (isList(condition)) return condition.some((one) => equal(actual, one));
  if (typeof condition === 'object') return inBound(actual, condition);
  return equal(actual, condition);
};

const matchesWhere = (row: Row, where: NonNullable<AppRecordQuery['where']> = {}): boolean => Object.entries(where).every(([field, condition]) => matchesValue(row[field], condition));

/** 検索の正規化（大文字小文字、全角と半角、カタカナとひらがなを同じにする） */
const normalized = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60));

const matchesText = (row: Row, q: string | undefined, fields: readonly string[]): boolean => {
  if (q === undefined) return true;
  const word = normalized(q);
  return fields.some((field) => [row[field]].flat().some((value) => typeof value === 'string' && normalized(value).includes(word)));
};

/** 作成の新しい順（作成の日時 _created_at があればそれ、なければ保存した順の後ろが新しい） */
const newestFirst = (rows: readonly Row[]): Row[] => {
  const createdAt = (row: Row) => (typeof row._created_at === 'string' ? row._created_at : '');
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => compare(createdAt(b.row), createdAt(a.row)) || b.index - a.index)
    .map(({ row }) => row);
};

/** 絞り込みと続きのカーソルで1ページに（カーソルは読み始めの位置。limit は 1 から PAGE_MAX の整数、既定は PAGE_DEFAULT） */
function pageOf<R>(rows: readonly R[], { cursor, limit }: AppPageRequest): AppPortResult<AppRecordPage<R>> {
  if (limit !== undefined && !(Number.isInteger(limit) && limit >= 1 && limit <= PAGE_MAX)) return failure('invalid_input', { target: 'limit' });
  const start = cursor === undefined ? 0 : Number(cursor);
  if (!Number.isInteger(start) || start < 0) return failure('invalid_input', { target: 'cursor' });
  const end = start + (limit ?? PAGE_DEFAULT);
  return ok({ records: rows.slice(start, end), next: end < rows.length ? String(end) : null });
}

/**
 * メモリの records の口（C は tunasand types --app の AppCollections。試験の偽の口）
 * - 型は本物の口と同じ AppRecordsPort<C>。読み取りは C にある名前のレコードを C[K] で、ほかの名前とコレクションの id は AppRecord で返す
 * - 本物の口と同じ既定で動く: 一覧と query と find は作成の新しい順（_created_at があればそれ、なければ保存の後ろが新しい。seed は古い順に書く）、limit は既定50で1から100の整数（外れは invalid_input）、値の一覧は APP_RECORD_QUERY_LIMITS.valuesMax 件まで（超えは invalid_input）、null は空の項目に当たる
 * - create は id（UUID v7。同じミリ秒の作成も作成の順に並ぶ）、_created_at と _updated_at（ISO 8601 の UTC。options.created_at は _created_at に入る）、_version（1）、_transition_id（null）を付ける。seed の _id と日時はそのまま持つ
 * - update は送った項目だけを置き換えて _version を進め、_updated_at を改める（options.created_at は今の作成の日時より前のときだけ改める）。conditionOf で書き込みの条件にできる
 * - 書き込みの条件 when は、レコードの版の一致と、重なりの不在（absent、where、except、overlaps）を判定する。外れは invalid_state の condition_unmet
 * - create、createLinked、update は options.unique の組の値が同じ行があれば duplicate_id で書かない（createLinked はどれかが重なれば何も作らない）
 * - query は where（一致、値の一覧、範囲）と q（options.search の項目に、大文字小文字と全角半角とかなの違いを問わず当てる）。find は options.unique の組の項目で1件（組に合わない key は invalid_input）
 * - 宣言を知らないと本物に揃えられない操作は、server_test_ で始まる例外にする: q（server_test_search_unset）、find（server_test_unique_unset）、range と rollup（server_test_unsupported）
 * - rebuild は呼び出しを rebuilds に残して行の数を返す（集計の行は保存しない）
 */
export function memoryRecords<C = Record<never, never>>(seed: MemoryRecordsSeed<C> = {}, options: MemoryRecordsOptions = {}): MemoryRecords<C> {
  const { collectionIds = {}, unbound = [], intake = () => null, search = {}, unique = {} } = options;
  const names = new Map(Object.entries(collectionIds).map(([name, id]) => [id, name]));
  const nameOf = (collection: string) => names.get(collection) ?? collection;
  const store = new Map<string, Row[]>();
  const rowsOf = (collection: string): Row[] => {
    const name = nameOf(collection);
    const rows = store.get(name) ?? [];
    store.set(name, rows);
    return rows;
  };
  for (const [name, rows] of Object.entries<unknown>(seed)) if (Array.isArray(rows)) rowsOf(name).push(...rows.filter(isRow).map((row) => ({ ...row })));
  const rebuilds: MemoryRebuild[] = [];
  let lastWrite = 0;
  /** 書き込みの時刻（ミリ秒。同じミリ秒の書き込みは1ずつ進めて、ID と作成の日時を書き込みの順にする） */
  const writeTime = () => (lastWrite = Math.max(Date.now(), lastWrite + 1));

  const rowOf = (collection: string, id: string) => rowsOf(collection).find((row) => row._id === id);
  const unmet = (when: AppWriteCondition | undefined): boolean => {
    const conditions = when === undefined ? [] : 'absent' in when || 'record' in when ? [when] : when;
    return conditions.some((condition) => ('absent' in condition ? overlapping(condition) : !versioned(condition)));
  };
  const versioned = ({ collection, record, version, transition_id }: AppRecordCondition) => {
    const row = rowOf(collection, record);
    return row !== undefined && row._version === version && (row._transition_id ?? null) === transition_id;
  };
  const overlapping = ({ absent, where, except, overlaps }: AppRecordAbsence) =>
    rowsOf(absent).some((row) => row._id !== except && matchesWhere(row, where) && (overlaps === undefined || (compare(row[overlaps.start], overlaps.to) === -1 && compare(row[overlaps.end], overlaps.from) === 1)));
  const newRow = (values: Readonly<Record<string, unknown>>, createdAt?: string): Row & Readonly<{ _id: string }> => {
    const time = writeTime();
    const at = new Date(time).toISOString();
    return { ...values, _id: newUuidV7(time), _created_at: createdAt ?? at, _updated_at: at, _version: 1, _transition_id: null };
  };
  /** 一意の組の値が、保存した行か先に書く行（pending）のほかの行と同じか */
  const duplicated = ({ collection, row }: Write, pending: readonly Write[] = []): boolean => {
    const others = [...rowsOf(collection), ...pending.filter((write) => nameOf(write.collection) === nameOf(collection)).map((write) => write.row)].filter((other) => other._id !== row._id);
    const filled = (field: string) => row[field] !== null && row[field] !== undefined;
    return (unique[nameOf(collection)] ?? []).some((set) => set.every(filled) && others.some((other) => set.every((field) => other[field] === row[field])));
  };
  /** 一意の組が重ならなければ書く（どれかが重なれば何も書かない） */
  const written = (writes: readonly Write[]): boolean => {
    if (writes.some((write, index) => duplicated(write, writes.slice(0, index)))) return false;
    for (const { collection, row } of writes) rowsOf(collection).push(row);
    return true;
  };
  const recordsPage = <K extends string>(result: AppPortResult<AppRecordPage<Row>>): AppPortResult<AppRecordPage<AppRecordOf<C, K>>> =>
    result.ok ? ok({ next: result.value.next, records: result.value.records.map((row) => recordOf<C, K>(row)) }) : result;
  const conditionUnmet = () => failure('invalid_state', { reason: 'condition_unmet' });
  const duplicateId = () => failure('duplicate_id');

  return {
    rebuilds,
    collectionId: async (_scope: AppScope, collection) => collectionIds[nameOf(collection)] ?? nameOf(collection),
    bound: async (_scope, collection) => !unbound.includes(nameOf(collection)),
    list: async <K extends string>(_scope: AppScope, collection: K, page: AppPageRequest = {}) => recordsPage<K>(pageOf(newestFirst(rowsOf(collection)), page)),
    get: async <K extends string>(_scope: AppScope, collection: K, id: string) => {
      const row = rowOf(collection, id);
      return ok(row ? recordOf<C, K>(row) : null);
    },
    getMany: async <K extends string>(_scope: AppScope, collection: K, ids: readonly string[]) => ok([...new Set(ids)].map((id) => rowOf(collection, id)).filter(isRow).map((row) => recordOf<C, K>(row))),
    query: async <K extends string>(_scope: AppScope, collection: K, { where, q, range, cursor, limit }: AppRecordQuery & AppPageRequest) => {
      if (range !== undefined) throw unsupported('records.query.range');
      if (Object.values(where ?? {}).some((value) => Array.isArray(value) && value.length > APP_RECORD_QUERY_LIMITS.valuesMax)) return failure('invalid_input', { target: 'where' });
      const fields = q === undefined ? [] : (search[nameOf(collection)] ?? unset('server_test_search_unset', collection));
      return recordsPage<K>(pageOf(newestFirst(rowsOf(collection)).filter((row) => matchesWhere(row, where) && matchesText(row, q, fields)), { cursor, limit }));
    },
    find: async <K extends string>(_scope: AppScope, collection: K, values: Readonly<Record<string, string | number>>) => {
      const sets = unique[nameOf(collection)] ?? unset('server_test_unique_unset', collection);
      const keys = Object.keys(values);
      if (!sets.some((set) => set.length === keys.length && set.every((key) => keys.includes(key)))) return failure('invalid_input', { target: 'values' });
      const row = newestFirst(rowsOf(collection)).find((one) => keys.every((field) => one[field] === values[field]));
      return ok(row ? recordOf<C, K>(row) : null);
    },
    create: async (_scope, collection, values, when, writeOptions) => {
      if (unmet(when)) return conditionUnmet();
      const row = newRow(values, writeOptions?.created_at);
      return written([{ collection, row }]) ? ok({ id: row._id }) : duplicateId();
    },
    createLinked: async (_scope, collection, values, linked) => {
      const row = newRow(values);
      const links = linked.map((link) => ({ collection: link.collection, row: newRow({ ...link.values, [link.field]: row._id }) }));
      return written([{ collection, row }, ...links]) ? ok({ id: row._id, linked: links.map((link) => link.row._id) }) : duplicateId();
    },
    update: async (_scope, collection, id, values, when, writeOptions) => {
      const row = rowOf(collection, id);
      if (!row) return failure('not_found');
      if (unmet(when)) return conditionUnmet();
      if (duplicated({ collection, row: { ...row, ...values } })) return duplicateId();
      Object.assign(row, values, backdatedOf(row, writeOptions), { _updated_at: new Date(writeTime()).toISOString(), _version: (typeof row._version === 'number' ? row._version : 0) + 1 });
      return ok(undefined);
    },
    delete: async (_scope, collection, id) => {
      const rows = rowsOf(collection);
      const index = rows.findIndex((row) => row._id === id);
      if (index < 0) return failure('not_found');
      rows.splice(index, 1);
      return ok(undefined);
    },
    intake: async (_scope, collection, id) => ok(intake(nameOf(collection), id)),
    rebuild: async (_scope, collection, range, rows) => {
      rebuilds.push({ collection: nameOf(collection), range, rows });
      return ok(rows.length);
    },
    rollup: () => {
      throw unsupported('records.rollup');
    },
  };
}
