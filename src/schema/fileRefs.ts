import { mapBodyMedia } from '../rich-text/index.ts';
import { audienceOf, type Audience, type Collection, type FieldDef, innerAudienceOf, isDeliveredAudience, isDeliveredCollection } from './collection.ts';
import { isRecord } from './guards.ts';
import type { FileRef } from './file.ts';

/* 値にあるファイルの参照 { id }: 項目の定義の型（ファイル、リッチテキスト、まとまりの中）からだけ読む
   文字の中の JSON と、定義にない key の値は参照ではない（外から書ける値でファイルの公開を起こさせないため） */

type Walk = Readonly<{ replace: (ref: Readonly<Record<string, unknown>>) => unknown; included: (audience: Audience) => boolean; matches: (v: unknown) => v is Record<string, unknown> }>;

const isFileRef = (v: unknown): v is FileRef & Record<string, unknown> => isRecord(v) && typeof v.id === 'string';

const each = (value: unknown, map: (v: unknown) => unknown): unknown => (Array.isArray(value) ? value.map(map) : map(value));

function mapField(f: FieldDef, value: unknown, audience: Audience, walk: Walk): unknown {
  if (!walk.included(audience)) return value;
  const replace = (v: unknown) => (walk.matches(v) ? walk.replace(v) : v);
  switch (f.type) {
    case 'file':
      return each(value, replace);
    case 'rich_text':
      return mapBodyMedia(value, replace);
    case 'object':
      return each(value, (row) => (isRecord(row) ? mapped(f.fields, row, walk, (c) => innerAudienceOf(c, audience)) : row));
    default:
      return value;
  }
}

const mapped = (fields: readonly FieldDef[], values: Readonly<Record<string, unknown>>, walk: Walk, audience: (f: FieldDef) => Audience): Record<string, unknown> => ({
  ...values,
  ...Object.fromEntries(fields.flatMap((f) => (Object.hasOwn(values, f.key) ? [[f.key, mapField(f, values[f.key], audience(f), walk)]] : []))),
});

/**
 * ファイルの参照を置き換えた値
 * - expanded: 参照先のレコードに展開した項目の key と、参照先のコレクション（参照先の値は、参照先の定義で読む）
 */
export function mapFileRefs(collection: Collection, values: Readonly<Record<string, unknown>>, replace: (ref: FileRef & Readonly<Record<string, unknown>>) => unknown, expanded: ReadonlyMap<string, Collection> = new Map()): Record<string, unknown> {
  const out = mapped(collection.fields, values, { replace: replace as Walk['replace'], included: () => true, matches: isFileRef }, (f) => audienceOf(f, collection));
  for (const [key, to] of expanded) if (Object.hasOwn(out, key)) out[key] = each(out[key], (v) => (isRecord(v) ? mapFileRefs(to, v, replace) : v));
  return out;
}

/** 配信する項目の値にあるファイルの参照の ID（配信しないコレクションは空、values は保存の値の形） */
export function deliveredFileIds(collection: Collection, values: Readonly<Record<string, unknown>>): string[] {
  const ids = new Set<string>();
  if (isDeliveredCollection(collection)) mapped(collection.fields, values, { replace: (ref) => void ids.add(String(ref.id)), included: isDeliveredAudience, matches: isFileRef }, (f) => audienceOf(f, collection));
  return [...ids];
}

/** ファイルの位置（ファイル、リッチテキスト、まとまりの中）にある、matches に合う値を置き換えた値（インポートの行の印 { "$file" } の置き換え） */
export function mapFileValues(collection: Collection, values: Readonly<Record<string, unknown>>, matches: (v: unknown) => v is Record<string, unknown>, replace: (v: Readonly<Record<string, unknown>>) => unknown): Record<string, unknown> {
  return mapped(collection.fields, values, { replace, included: () => true, matches }, (f) => audienceOf(f, collection));
}
