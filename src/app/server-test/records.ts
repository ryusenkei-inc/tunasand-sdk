import type { AggregateRange, AggregateValues, AppPortFailure, AppPortResult, AppRecordAbsence, AppRecordCondition, AppRecordIntake, AppRecordOf, AppRecordPage, AppRecordQuery, AppRecordsPort, AppScope, AppWriteCondition } from '../server.ts';
import type { AppPageRequest } from '../server/types.ts';

type Row = Record<string, unknown>;
type WhereValue = NonNullable<AppRecordQuery['where']>[string];
type Bound = Exclude<Extract<WhereValue, object>, readonly unknown[]>;

const PAGE_LIMIT = 50;

/** 保存の初期値（コレクションの名前ごとのレコード。C は tunasand types --app の AppCollections） */
export type MemoryRecordsSeed<C> = { readonly [K in keyof C & string]?: readonly C[K][] };

/**
 * メモリの records の口の設定
 * - collectionIds: コレクションの名前から collectionId の値（なければ名前と同じ）。口の呼び出しは名前と id のどちらでも同じコレクションを指す
 * - unbound: bound が false のコレクションの名前
 * - intake: intake の答え（なければ null）
 */
export type MemoryRecordsOptions = Readonly<{
  collectionIds?: Readonly<Record<string, string>>;
  unbound?: readonly string[];
  intake?: (collection: string, id: string) => AppRecordIntake | null;
}>;

/** rebuild の呼び出し（集計の行は保存せず、呼び出しだけを残す） */
export type MemoryRebuild = Readonly<{ collection: string; range: AggregateRange | null; rows: readonly AggregateValues[] }>;

/** メモリの records の口（本物の口と同じ型。rebuilds は rebuild の呼び出しの記録） */
export type MemoryRecords<C> = AppRecordsPort<C> & Readonly<{ rebuilds: readonly MemoryRebuild[] }>;

const ok = <T>(value: T): AppPortResult<T> => ({ ok: true, value });
const failure = (error: AppPortFailure['error'], params?: AppPortFailure['params']): AppPortFailure => ({ ok: false, error, ...(params && { params }) });
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);

/** 保存した行をコレクションの型の値に見る（口の型 AppRecordOf は呼ぶ名前で決まるので、保存した行はここで型を付ける） */
const recordOf = <C, K extends string>(row: Row): AppRecordOf<C, K> => ({ ...row }) as AppRecordOf<C, K>;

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
  if (Array.isArray(condition)) return condition.some((one) => equal(actual, one));
  if (condition !== null && typeof condition === 'object') return inBound(actual, condition as Bound);
  return equal(actual, condition);
};

const matchesWhere = (row: Row, where: NonNullable<AppRecordQuery['where']> = {}): boolean => Object.entries(where).every(([field, condition]) => matchesValue(row[field], condition));

const matchesText = (row: Row, q: string | undefined): boolean => q === undefined || Object.values(row).some((value) => typeof value === 'string' && value.toLowerCase().includes(q.toLowerCase()));

/** 絞り込みと続きのカーソルで1ページに（カーソルは読み始めの位置、順は保存した順） */
function pageOf<R>(rows: readonly R[], { cursor, limit }: AppPageRequest): AppPortResult<AppRecordPage<R>> {
  const start = cursor === undefined ? 0 : Number(cursor);
  if (!Number.isInteger(start) || start < 0) return failure('invalid_input', { target: 'cursor' });
  const end = start + (limit ?? PAGE_LIMIT);
  return ok({ records: rows.slice(start, end), next: end < rows.length ? String(end) : null });
}

/**
 * メモリの records の口（C は tunasand types --app の AppCollections。試験の偽の口）
 * - 型は本物の口と同じ AppRecordsPort<C>。読み取りは C にある名前のレコードを C[K] で、ほかの名前とコレクションの id は AppRecord で返す
 * - 保存の順で並べる（本物の一覧は作成の新しい順なので、順に頼る試験は where と id で決める）
 * - create は id（<名前>-<連番>）、_version（1）、_transition_id（null）を付け、update は送った項目だけを置き換えて _version を進める。conditionOf で書き込みの条件にできる
 * - 書き込みの条件 when は、レコードの版の一致と、重なりの不在（absent、where、except、overlaps）を判定する。外れは invalid_state の condition_unmet
 * - query は where（一致、値の一覧、範囲）と q（文字列の項目に大文字小文字を問わず当てる）。range は使えない
 * - rollup は組んでいない（code_port_unsupported と同じく例外）。rebuild は呼び出しを rebuilds に残して行の数を返す
 */
export function memoryRecords<C = Record<never, never>>(seed: MemoryRecordsSeed<C> = {}, options: MemoryRecordsOptions = {}): MemoryRecords<C> {
  const { collectionIds = {}, unbound = [], intake = () => null } = options;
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
  let sequence = 0;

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
  const created = (collection: string, values: Readonly<Record<string, unknown>>): string => {
    const id = `${nameOf(collection)}-${++sequence}`;
    rowsOf(collection).push({ ...values, _id: id, _version: 1, _transition_id: null });
    return id;
  };
  const recordsPage = <K extends string>(result: AppPortResult<AppRecordPage<Row>>): AppPortResult<AppRecordPage<AppRecordOf<C, K>>> =>
    result.ok ? ok({ next: result.value.next, records: result.value.records.map((row) => recordOf<C, K>(row)) }) : result;
  const conditionUnmet = () => failure('invalid_state', { reason: 'condition_unmet' });

  return {
    rebuilds,
    collectionId: async (_scope: AppScope, collection) => collectionIds[nameOf(collection)] ?? nameOf(collection),
    bound: async (_scope, collection) => !unbound.includes(nameOf(collection)),
    list: async <K extends string>(_scope: AppScope, collection: K, page: AppPageRequest = {}) => recordsPage<K>(pageOf(rowsOf(collection), page)),
    get: async <K extends string>(_scope: AppScope, collection: K, id: string) => {
      const row = rowOf(collection, id);
      return ok(row ? recordOf<C, K>(row) : null);
    },
    getMany: async <K extends string>(_scope: AppScope, collection: K, ids: readonly string[]) => ok([...new Set(ids)].map((id) => rowOf(collection, id)).filter(isRow).map((row) => recordOf<C, K>(row))),
    query: async <K extends string>(_scope: AppScope, collection: K, { where, q, range, cursor, limit }: AppRecordQuery & AppPageRequest) => {
      if (range !== undefined) return failure('invalid_input', { target: 'range' });
      return recordsPage<K>(pageOf(rowsOf(collection).filter((row) => matchesWhere(row, where) && matchesText(row, q)), { cursor, limit }));
    },
    find: async <K extends string>(_scope: AppScope, collection: K, values: Readonly<Record<string, string | number>>) => {
      const row = rowsOf(collection).find((one) => Object.entries(values).every(([field, value]) => one[field] === value));
      return ok(row ? recordOf<C, K>(row) : null);
    },
    create: async (_scope, collection, values, when) => (unmet(when) ? conditionUnmet() : ok({ id: created(collection, values) })),
    createLinked: async (_scope, collection, values, linked) => {
      const id = created(collection, values);
      return ok({ id, linked: linked.map((link) => created(link.collection, { ...link.values, [link.field]: id })) });
    },
    update: async (_scope, collection, id, values, when) => {
      const row = rowOf(collection, id);
      if (!row) return failure('not_found');
      if (unmet(when)) return conditionUnmet();
      Object.assign(row, values, { _version: (typeof row._version === 'number' ? row._version : 0) + 1 });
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
      throw Object.assign(new Error('code_port_unsupported'), { port: 'records.rollup' });
    },
  };
}
