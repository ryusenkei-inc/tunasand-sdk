import { isRecord } from './guards.ts';
import { sourcesFieldOf } from './traits.ts';
import type { FieldDef, LinkedFieldType } from './collection.ts';

/** 応答の参照の値（_id はレコードの id、_slug はレコードのスラッグ、_label は参照先の表示名で管理の API だけ） */
export type ReferenceValue = Readonly<{ _id: string; _slug: string; _label?: string }>;

/** 参照の入力の1つの値（{ _id, _slug } の形は id、{ _slug } はスラッグ、ほかはそのまま。応答の値をそのまま送り返せる） */
export const referenceInputOf = (value: unknown): unknown => (isRecord(value) ? (typeof value._id === 'string' ? value._id : typeof value._slug === 'string' ? value._slug : value) : value);

/** 参照の1つの値の参照先の id（{ _id } の形か id の文字、空と他の形は null） */
export const referenceIdOf = (value: unknown): string | null => {
  const id = isRecord(value) ? value._id : value;
  return typeof id === 'string' && id !== '' ? id : null;
};

/**
 * 人を指せるレコードの相手の名前（画面で共通。どれもなければ空で、画面は「名前なし」を弱い色で出す。ID は出さない）
 * - 人に結び付いていれば人の表示名だけ（names は人の ID から表示名で、読めない人は入らない）。レコードに写した値は出さない
 * - 結び付いていなければ copies（写した名前、メールアドレスの順）の最初の空でない値
 */
export const counterpartNameOf = (endUser: string | null, names: Readonly<Record<string, string>>, copies: readonly string[]): string =>
  endUser ? (names[endUser] ?? '') : (copies.map((c) => c.trim()).find(Boolean) ?? '');

/** 参照の項目の値の参照先の id（単数と複数） */
export const referenceIdsOf = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).flatMap((v) => referenceIdOf(v) ?? []);

/** 参照の項目の値の参照先の id から表示名 _label（_label のない値は入らない） */
export const referenceLabelsOf = (value: unknown): Map<string, string> =>
  new Map((Array.isArray(value) ? value : [value]).flatMap((v) => (isRecord(v) && typeof v._id === 'string' && typeof v._label === 'string' ? [[v._id, v._label] as const] : [])));

/** 参照の項目の値を入力の値（id）にした値（編集の入力は参照を id で持つ） */
export const referenceInputsOf = (fields: readonly FieldDef[], values: Readonly<Record<string, unknown>>): Record<string, unknown> => mapReferences(fields, values, (_, v) => referenceInputOf(v)) as Record<string, unknown>;

/** 本文の注のコンポーネントの名前（リッチテキストのパッケージの CITE と同じ） */
const CITE = 'cite';

/** 本文の注の props.id を置き換えた本文（map の結果が参照の値 { _id, _slug } なら props の id と slug に、undefined と null は注を変えない） */
function mapCites(value: unknown, map: (id: string) => unknown): unknown {
  if (Array.isArray(value)) return value.map((v) => mapCites(v, map));
  if (!isRecord(value)) return value;
  if (value.component === CITE && isRecord(value.props) && typeof value.props.id === 'string') {
    const next = map(value.props.id);
    if (next === undefined || next === null) return value;
    return { ...value, props: { ...value.props, ...(isRecord(next) ? { id: next._id, slug: next._slug } : { id: next }) } };
  }
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapCites(v, map)]));
}

/**
 * 参照の項目の値を要素ごとに置き換えた値（まとまりの中も、空の値はそのまま）
 * - map は参照先のコレクションと要素から新しい要素。undefined は複数から除き、単数は null
 * - 本文（rich_text）の注の出典の id も参照の値（参照先は出典の項目のコレクション、出典の項目がなければ対象外）
 */
export function mapReferences(fields: readonly FieldDef[], values: unknown, map: (toCollection: string, value: unknown) => unknown): unknown {
  const citeTo = sourcesFieldOf({ fields })?.to;
  const walk = (defs: readonly FieldDef[], current: unknown): unknown => {
    if (!isRecord(current)) return current;
    const next = { ...current };
    for (const f of defs) {
      const v = current[f.key];
      if (v === undefined || v === null) continue;
      if (f.type === 'object') next[f.key] = Array.isArray(v) ? v.map((item) => walk(f.fields, item)) : walk(f.fields, v);
      else if (f.type === 'reference') next[f.key] = Array.isArray(v) ? v.map((item) => map(f.to, item)).filter((item) => item !== undefined) : (map(f.to, v) ?? null);
      else if (f.type === 'rich_text' && citeTo) next[f.key] = mapCites(v, (id) => map(citeTo, id));
    }
    return next;
  };
  return walk(fields, values);
}

/** 参照の値の文字列を参照先のコレクションごとに（mapReferences と同じ範囲で本文の注も、重複は除く） */
export function referencedIdsOf(fields: readonly FieldDef[], values: unknown): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  mapReferences(fields, values, (to, v) => {
    if (typeof v === 'string' && v !== '') found.set(to, (found.get(to) ?? new Set()).add(v));
    return v;
  });
  return new Map([...found].map(([to, ids]) => [to, [...ids]]));
}

/** レコードの値の参照の ID を書き換えた値（rename は参照先のコレクションと ID から新しい ID、まとまりの中も。変化がなければ同じ値） */
export function renameRecordRefs(fields: readonly FieldDef[], values: unknown, rename: (toCollection: string, id: string) => string): unknown {
  const renamed = mapReferences(fields, values, (to, v) => (typeof v === 'string' ? rename(to, v) : v));
  return JSON.stringify(renamed) === JSON.stringify(values) ? values : renamed;
}

/** 値の中の実体（LINKED_FIELD_TYPES）の ID（まとまりの中も、path は key と行の番号の連結、空は除外） */
export function linkedIdsOf<T extends LinkedFieldType>(fields: readonly FieldDef[], values: unknown, type: T, prefix = ''): Readonly<{ field: Extract<FieldDef, { type: T }>; path: string; id: string }>[] {
  if (!isRecord(values)) return [];
  return fields.flatMap((f) => {
    const v = values[f.key];
    const path = prefix + f.key;
    if (f.type === type) return (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === 'string' && x !== '').map((id) => ({ field: f as Extract<FieldDef, { type: T }>, path, id }));
    if (f.type !== 'object') return [];
    return f.multiple && Array.isArray(v) ? v.flatMap((row, i) => linkedIdsOf(f.fields, row, type, `${path}.${i}.`)) : linkedIdsOf(f.fields, v, type, `${path}.`);
  });
}
