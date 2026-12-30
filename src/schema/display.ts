import { isMoney, type Money } from '@tunasand/foundation/money';
import { instantOf, plainDateOf } from '../internal/temporal.ts';
import { isRecord } from './guards.ts';
import type { Collection, FieldDef } from './collection.ts';
import { titleFieldOf } from './collection.ts';

/* 表示の値
   - valueText: 項目の値の表示の文字（項目の種類ごとの書式）。画面と通知はこの関数だけで値を文字にする
     参照は参照先の表示名 _label。人、チャネル、アカウント、ラベル、セグメント、ファイルは names で引いた名前で、引けなければ空（ID を出さない）
   - recordLabelOf: レコードの表示名 _label（題の項目 → コレクションの表示名の雛形 label_template → コレクションの名前と作成の日付）
     コアが読み取りの出口で、主体が読める値から決める。UUID にしない
   - summaryFieldsOf: 要約、主な項目、一覧の既定の列に使う項目
     機械の識別子（machine_id と外部 ID の項目 external_id）とアプリが書く項目（app_written）は選ばない */

/** ID で値を持つ項目の種類（names で名前を引く） */
export type NamedKind = 'reference' | 'end_user' | 'channel' | 'account' | 'label' | 'segment' | 'file';

/** ID の名前（引けなければ undefined） */
export type DisplayNames = (kind: NamedKind, id: string) => string | undefined;

/**
 * 値の書式の指定
 * - timeZone: 日時の項目の時刻のタイムゾーン（なしは実行環境）
 * - locale: 数と日時の書式の言語（なしは ja）
 * - names: ID で値を持つ項目の名前
 */
export type ValueTextOptions = Readonly<{ timeZone?: string; locale?: string; names?: DisplayNames }>;

const DEFAULT_LOCALE = 'ja';

const separatorOf = (locale: string): string => (locale.startsWith('ja') ? '、' : ', ');

/** 名前を持つ値（{ _id, _label } の形）の表示名、なければ names で引いた名前 */
function namedText(kind: NamedKind, value: unknown, names: DisplayNames | undefined): string {
  if (isRecord(value)) {
    if (typeof value._label === 'string') return value._label;
    const id = typeof value._id === 'string' ? value._id : typeof value.id === 'string' ? value.id : null;
    return id === null ? '' : (names?.(kind, id) ?? '');
  }
  return typeof value === 'string' && value !== '' ? (names?.(kind, value) ?? '') : '';
}

const DATE = { year: 'numeric', month: '2-digit', day: '2-digit' } as const satisfies Intl.DateTimeFormatOptions;
const DATE_TIME = { ...DATE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const satisfies Intl.DateTimeFormatOptions;

/** 日付と日時の文字（日付だけの値は暦の日付、時点は timeZone の日付か日時。解釈できない値はそのまま） */
function dateText(value: unknown, withTime: boolean, { timeZone, locale = DEFAULT_LOCALE }: ValueTextOptions): string {
  if (typeof value !== 'string' || value === '') return '';
  const date = plainDateOf(value);
  if (date) return date.toLocaleString(locale, DATE);
  return instantOf(value)?.toLocaleString(locale, { ...(withTime ? DATE_TIME : DATE), timeZone }) ?? value;
}

/** 金額の文字（amount は通貨の最小の単位で、桁は通貨の既定の小数の桁） */
function moneyText(money: Money, locale: string): string {
  const format = new Intl.NumberFormat(locale, { style: 'currency', currency: money.currency });
  return format.format(money.amount / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 0));
}

/** 1つの値の文字（配列の要素も） */
function oneText(field: FieldDef, value: unknown, options: ValueTextOptions): string {
  if (value === null || value === undefined || value === '') return '';
  switch (field.type) {
    case 'select':
    case 'status':
      return field.options.find((o) => o.value === value)?.label ?? String(value);
    case 'boolean':
      return value === true ? '✓' : '';
    case 'number':
      return typeof value === 'number' ? new Intl.NumberFormat(options.locale ?? DEFAULT_LOCALE).format(value) : String(value);
    case 'date':
      return dateText(value, false, options);
    case 'datetime':
      return dateText(value, true, options);
    case 'reference':
    case 'end_user':
    case 'channel':
    case 'account':
    case 'label':
    case 'segment':
    case 'file':
      return namedText(field.type, value, options.names);
    case 'money':
      return isMoney(value) ? moneyText(value, options.locale ?? DEFAULT_LOCALE) : '';
    case 'object':
    case 'rich_text':
      return '';
    default:
      return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
  }
}

/** 項目の値の表示の文字（複数の値は区切りで連結、値がなければ空） */
export function valueText(field: FieldDef, value: unknown, options: ValueTextOptions = {}): string {
  if (Array.isArray(value)) {
    if (field.type === 'object' || field.type === 'rich_text') return '';
    return value
      .map((v) => oneText(field, v, options))
      .filter(Boolean)
      .join(separatorOf(options.locale ?? DEFAULT_LOCALE));
  }
  return oneText(field, value, options);
}

const PLACEHOLDER = /\{([A-Za-z0-9_-]+)\}/g;

/** 表示名の雛形の {key} の項目の key */
export const labelTemplateKeysOf = (template: string): string[] => [...template.matchAll(PLACEHOLDER)].map((m) => m[1]!);

/** 表示名を決める項目の key（題の項目と雛形の {key}） */
export function labelKeysOf(collection: Collection): string[] {
  const title = titleFieldOf(collection)?.key;
  return [...new Set([...(title ? [title] : []), ...(collection.label_template ? labelTemplateKeysOf(collection.label_template) : [])])];
}

/** 雛形を値で埋めた文字（{key} の値がすべて空なら空） */
function filledTemplate(collection: Collection, template: string, values: Readonly<Record<string, unknown>>, options: ValueTextOptions): string {
  let filled = false;
  const text = template.replace(PLACEHOLDER, (_, key: string) => {
    const field = collection.fields.find((f) => f.key === key);
    const v = field ? valueText(field, values[key], options) : '';
    if (v) filled = true;
    return v;
  });
  return filled ? text.replace(/\s+/g, ' ').trim() : '';
}

/**
 * レコードの表示名（values は主体が読める値と _created_at。読めない項目は値がないものとして扱う）
 * 1. 表示名のフィールド（title_field）の値
 * 2. コレクションの表示名の雛形 label_template（{key} はレコードの値。値がすべて空なら次へ）
 * 3. コレクションの名前と作成の日付（作成の日時がなければコレクションの名前）
 */
export function recordLabelOf(collection: Collection, values: Readonly<Record<string, unknown>>, options: ValueTextOptions = {}): string {
  const title = titleFieldOf(collection);
  const titled = title ? valueText(title, values[title.key], options).trim() : '';
  if (titled) return titled;
  const templated = collection.label_template ? filledTemplate(collection, collection.label_template, values, options) : '';
  if (templated) return templated;
  const created = dateText(values._created_at, false, options);
  return created ? `${collection.label} ${created}` : collection.label;
}

/** 機械の識別子の項目か（宣言 machine_id か、外部 ID の項目 external_id） */
export const isMachineIdField = (f: FieldDef): boolean => f.machine_id === true || f.external_id === true;

/** 要約、主な項目、一覧の既定の列に使う項目（題の項目、機械の識別子、アプリが書く項目を除いた定義の順） */
export function summaryFieldsOf(collection: Collection): FieldDef[] {
  const title = titleFieldOf(collection)?.key;
  return collection.fields.filter((f) => f.key !== title && !isMachineIdField(f) && !f.app_written);
}
