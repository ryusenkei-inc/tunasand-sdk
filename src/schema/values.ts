import { isRecord } from './guards.ts';
import { audienceOf, innerAudienceOf, isDeliveredAudience, type Audience, type Collection, type FieldDef } from './collection.ts';
import { epochMsOf, type Instant } from '@tunasand/foundation/datetime';

/* 項目の値の整形と抽出: 配信する項目・空の値・入力の整形・参照している ID・参照と値の項目 */

/** まとまりの中の配信する項目（外側の見える範囲 outer の中で、本人とスタッフの項目を除く） */
const deliveredInner = (fields: readonly FieldDef[], outer: Audience): FieldDef[] =>
  fields.flatMap((f) => {
    const own = innerAudienceOf(f, outer);
    if (!isDeliveredAudience(own)) return [];
    return [f.type === 'object' ? { ...f, fields: deliveredInner(f.fields, own) } : f];
  });

/** 配信する項目（本人とスタッフの項目とエンドユーザーへの参照のフィールドを除く、まとまりの中も） */
export const deliveredFields = (collection: Pick<Collection, 'private' | 'fields'>): FieldDef[] =>
  collection.fields.flatMap((f) => {
    const own = audienceOf(f, collection);
    if (!isDeliveredAudience(own)) return [];
    return [f.type === 'object' ? { ...f, fields: deliveredInner(f.fields, own) } : f];
  });

/** 空の値（複数の値は空の配列、まとまりは項目ごとに空の値、ほかは null） */
export const emptyValues = (fields: readonly FieldDef[]): Record<string, unknown> =>
  Object.fromEntries(fields.map((f) => [f.key, 'multiple' in f && f.multiple ? [] : f.type === 'object' ? emptyValues(f.fields) : null]));

/**
 * 入力の値の整形（まとまりの中も、形の誤りは checkFields が検出）
 * - 定義の項目だけを残し、文字は前後の空白を除いて空は null
 * - 省略: 複数の値は空の配列、まとまりは項目ごとに空の値
 * - 複数の値の null: そのまま（空の配列と未定を区別する導入先のため）
 * - 項目を定義しないまとまり: 値をそのまま（形はアプリが保存前に検査、例: データセットのグラフ）
 */
export function pickValues(fields: readonly FieldDef[], input: unknown): Record<string, unknown> {
  const values = isRecord(input) ? input : {};
  const scalar = (v: unknown): unknown => (typeof v === 'string' ? v.trim() || null : v ?? null);
  return Object.fromEntries(fields.map((f) => {
    const v = values[f.key];
    if ('multiple' in f && f.multiple && v === undefined) return [f.key, []];
    if (f.type === 'object' && !f.fields.length) return [f.key, v ?? (f.multiple ? [] : null)];
    if (f.type === 'object') return [f.key, Array.isArray(v) ? v.map((row) => (isRecord(row) ? pickValues(f.fields, row) : row)) : (isRecord(v) || v === undefined) && !f.multiple ? pickValues(f.fields, v) : v];
    return [f.key, Array.isArray(v) ? v.map(scalar) : scalar(v)];
  }));
}

/** 値の中で参照している ID（to のコレクションへの参照だけ、まとまりの中も含む、labels は外側のまとまりから参照の項目までの表示名、field は参照の項目の定義） */
export function referencedIds(fields: readonly FieldDef[], values: unknown, to: string): { labels: string[]; id: string; field: Extract<FieldDef, { type: 'reference' }> }[] {
  if (!isRecord(values)) return [];
  return fields.flatMap((f) => {
    const v = values[f.key];
    if (f.type === 'reference' && f.to === to) return (Array.isArray(v) ? v : [v]).filter((id): id is string => typeof id === 'string' && id !== '').map((id) => ({ labels: [f.label], id, field: f }));
    if (f.type === 'object') return (Array.isArray(v) ? v : [v]).flatMap((row) => referencedIds(f.fields, row, to).map((r) => ({ ...r, labels: [f.label, ...r.labels] })));
    return [];
  });
}

/** コレクションの参照の項目（to を指定すると、そのコレクションへの参照だけ） */
export const referencesOf = (collection: Collection, to?: string): Extract<FieldDef, { type: 'reference' }>[] =>
  collection.fields.filter((f): f is Extract<FieldDef, { type: 'reference' }> => f.type === 'reference' && (to === undefined || f.to === to));

/** コレクションの値の項目（参照の項目を除く） */
export const valueFieldsOf = (collection: Collection): FieldDef[] => collection.fields.filter((f) => f.type !== 'reference');

/* レコードの値の読み取り（アプリのサーバーと画面が読む値。保存の文字は前後の空白を除いて空は null: pickValues）
   ID で持つ値（エンドユーザー、アカウントなど）は ID の文字、参照は展開した { _id, _slug, _label }。どちらも refs.ts の referenceIdOf で読む */

/** 文字の値（空の文字と文字でない値は null） */
export const textOf = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** 複数の文字の値（空の文字と文字でない要素を除く） */
export const textsOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : []);

/** 数の値（有限の数でなければ null） */
export const numberOf = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** 日時の値の時刻（エポックからのミリ秒。読めなければ null） */
export const timeOf = (v: unknown): number | null => {
  const ms = typeof v === 'string' ? epochMsOf(v as Instant) : Number.NaN;
  return Number.isNaN(ms) ? null : ms;
};
