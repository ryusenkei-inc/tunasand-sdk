import { schemaProblemText as text } from './problems.ts';
import { createdStates, type StateTransition, transitionListed, transitionsBetween } from './transitions.ts';
import { isGaplessSequence, isListCollection, isSequenceField, END_USER_FIELD_TYPE, titleFieldOf, type Collection, type FieldDef } from './collection.ts';
import { epochMsOf, type Instant, instantOf } from '@tunasand/foundation/datetime';

/* レコードの整合の宣言（SQL の条件で守れる形だけ、守るのは主の DB）
   一意 unique: コレクションの最上位の1つか複数の項目の組。正規化した値をコレクションの表の列 uniques に持ち、組ごとの一意の索引で守る
   - エンドユーザーへの参照のフィールドの unique: true と連番の項目は、その項目だけの組（key は項目の key）
   - 空の項目を含む組は対象外（SQL の NULL と同じ）
   - 文字の比較: 既定は表記の揺れ（NFKC・ゼロ幅の文字・前後と連続の空白・大文字と小文字）を同じ値に、exact は前後の空白だけを除く
   - 表示名の組（LABEL_UNIQUE_KEY）: 表示名の項目だけの組。列 uniques に値を持ち、一意でない索引で作成の依頼の重複の判定だけが引く
   連番 sequence: 数値の項目。作成のときに番号の表から振り、使い回さない（入力の対象外）
   - 取り込みだけは移行元の番号を保てる（番号の表をその番号まで進める）。連番を後から足したコレクションの既存のレコードは空のまま
   - 欠番のない連番 gapless: 番号の行を確定の条件にし、確定と同じ一括で進める。採番の時点 assign、区分 partition_by、最初の番号 start を持てる
     区分のある連番の一意の組は（区分の項目、連番の項目） */

/** 一意の組（key は組の名前で、コレクションの中で項目の key と同じ文字の規則、exact は文字を表記の揺れで揃えない） */
export type UniqueDef = Readonly<{ key: string; fields: readonly string[]; exact?: boolean }>;

/** 1つの組に含められる項目の数 */
export const UNIQUE_FIELDS_MAX = 3;

/** 一意の組に含められる項目か（最上位・単数・入力する項目で、値を文字にできる種類） */
export function acceptsUnique(f: FieldDef): boolean {
  if (f.computed || ('multiple' in f && f.multiple)) return false;
  return ['text', 'email', 'phone', 'url', 'number', 'decimal', 'money', 'select', 'status', 'reference', 'date', 'datetime', END_USER_FIELD_TYPE, 'channel', 'account', 'label', 'segment'].includes(f.type);
}

/** 連番の区分の項目の key（区分のない連番と、連番でない項目は null） */
export const partitionOf = (f: FieldDef): string | null => (f.type === 'number' && isGaplessSequence(f) ? (f.partition_by ?? null) : null);

/** コレクションの一意の組（宣言 unique と、unique を付けたエンドユーザーへの参照のフィールドと、連番の項目） */
export const uniqueDefsOf = (collection: Collection): UniqueDef[] => [
  ...(collection.unique ?? []),
  ...collection.fields.flatMap((f) => ((f.type === END_USER_FIELD_TYPE && f.unique) || isSequenceField(f) ? [{ key: f.key, fields: partitionOf(f) ? [partitionOf(f)!, f.key] : [f.key], exact: true }] : [])),
];

/** 列 uniques の表示名の組の名前（項目の key の文字の規則の外の名前で、宣言の組と重ならない） */
export const LABEL_UNIQUE_KEY = '@label';

/** 表示名の組（表示名の項目が一意の組に含められない種類か、なければ null） */
export function labelUniqueOf(collection: Collection): UniqueDef | null {
  const f = titleFieldOf(collection);
  return f && acceptsUnique(f) ? { key: LABEL_UNIQUE_KEY, fields: [f.key] } : null;
}

/** 列 uniques に値を持つ組（一意の組と表示名の組） */
export const storedUniqueDefsOf = (collection: Collection): UniqueDef[] => {
  const label = labelUniqueOf(collection);
  return [...uniqueDefsOf(collection), ...(label ? [label] : [])];
};

// NFKC でも空白でも消えないゼロ幅の文字（ZWSP・ZWNJ・ZWJ・WORD JOINER・BOM）
const ZERO_WIDTH = /[​-‍⁠﻿]/g;

/**
 * 一意の比較に使う値（空は null、exact は文字を表記の揺れで揃えない、日時は UTC の ISO に揃える）
 * - 規則を変えるときは、保存済みの列 uniques を書き直す関数の migration を足す
 */
export function uniquePartOf(f: FieldDef, v: unknown, exact = false): string | null {
  if (v === undefined || v === null) return null;
  if (f.type === 'number') return typeof v === 'number' && Number.isFinite(v) ? String(v) : null;
  if (typeof v !== 'string') return null;
  if (f.type === 'datetime') {
    const at = epochMsOf(v as Instant);
    return Number.isNaN(at) ? v.trim() || null : instantOf(at);
  }
  const text = f.type === 'text' && !exact ? v.normalize('NFKC').replace(ZERO_WIDTH, '').trim().replace(/\s+/g, ' ').toLowerCase() : v.trim();
  return text || null;
}

/** 組の値（項目の1つでも空なら null、複数の項目は JSON の配列） */
export function uniqueValueOf(collection: Collection, def: UniqueDef, values: Readonly<Record<string, unknown>>): string | null {
  const parts: string[] = [];
  for (const key of def.fields) {
    const f = collection.fields.find((x) => x.key === key);
    const part = f ? uniquePartOf(f, values[key], def.exact) : null;
    if (part === null) return null;
    parts.push(part);
  }
  return parts.length === 1 ? parts[0]! : JSON.stringify(parts);
}

/** 列 uniques の値（組の名前と値の JSON、組がないか値がすべて空なら null。defs は値を持つ組で、既定はコレクションの表の組） */
export function uniquesColumnOf(collection: Collection, values: Readonly<Record<string, unknown>>, defs: readonly UniqueDef[] = storedUniqueDefsOf(collection)): string | null {
  const pairs = defs.flatMap((d) => {
    const v = uniqueValueOf(collection, d, values);
    return v === null ? [] : [[d.key, v] as const];
  });
  return pairs.length ? JSON.stringify(Object.fromEntries(pairs)) : null;
}

/** 表示名の組の値の元の項目の値（label は表示名。表示名の組がなければ null） */
export function labelValuesOf(collection: Collection, label: unknown): Readonly<{ def: UniqueDef; values: Readonly<Record<string, unknown>> }> | null {
  const def = labelUniqueOf(collection);
  return def ? { def, values: { [def.fields[0]!]: label } } : null;
}

/** 作成の依頼の列 uniques の平文の値（表示名の組だけ、label は依頼の名前） */
export function requestUniquesOf(collection: Collection, label: unknown): string | null {
  const labelled = labelValuesOf(collection, label);
  return labelled ? uniquesColumnOf(collection, labelled.values, [labelled.def]) : null;
}

/** コレクションの連番の項目（最上位） */
export const sequenceFieldsOf = (collection: Collection): FieldDef[] => collection.fields.filter(isSequenceField);

/** コレクションの整合の宣言の誤り（スキーマの検査、schema.ts） */
export function integrityProblems(collection: Collection): string[] {
  const id = collection.slug;
  const problems: string[] = [];
  const defs = uniqueDefsOf(collection);
  if (collection.unique?.length && !isListCollection(collection)) problems.push(text('unique_list_only', { collection: id }));
  const names = defs.map((d) => d.key);
  for (const n of new Set(names)) if (names.filter((x) => x === n).length > 1) problems.push(text('unique_name_duplicate', { collection: id, key: n }));
  for (const d of collection.unique ?? []) {
    if (!d.fields.length || d.fields.length > UNIQUE_FIELDS_MAX) problems.push(text('unique_field_count', { collection: id, key: d.key, max: UNIQUE_FIELDS_MAX }));
    if (new Set(d.fields).size !== d.fields.length) problems.push(text('unique_field_duplicate', { collection: id, key: d.key }));
    for (const key of d.fields) {
      const f = collection.fields.find((x) => x.key === key);
      if (!f) problems.push(text('unique_field_not_top', { collection: id, key: d.key, field: key }));
      else if (!acceptsUnique(f)) problems.push(text('unique_field_unsupported', { collection: id, key: d.key, field: key, type: f.type }));
    }
  }
  const nested = (fields: readonly FieldDef[], path: string): string[] =>
    fields.flatMap((f) => [...(isSequenceField(f) ? [text('sequence_nested', { collection: id, field: `${path}${f.key}` })] : []), ...(f.type === 'object' ? nested(f.fields, `${path}${f.key}.`) : [])]);
  for (const f of collection.fields) {
    if (f.type === 'object') problems.push(...nested(f.fields, `${f.key}.`));
    if (f.type === 'number' && !isGaplessSequence(f) && (f.gapless !== undefined || f.assign !== undefined || f.partition_by !== undefined || f.start !== undefined)) problems.push(text('sequence_options_gapless', { collection: id, field: f.key }));
    if (!isSequenceField(f)) continue;
    if (!isListCollection(collection)) problems.push(text('sequence_list_only', { collection: id, field: f.key }));
    if (f.required || f.computed || f.when) problems.push(text('sequence_plain', { collection: id, field: f.key }));
    const partitionKey = partitionOf(f);
    const partition = partitionKey === null ? undefined : collection.fields.find((x) => x.key === partitionKey);
    if (partitionKey !== null && !(partition && (partition.type === 'text' || partition.type === 'select') && !('multiple' in partition && partition.multiple))) problems.push(text('sequence_partition_invalid', { collection: id, field: f.key, partition: partitionKey }));
  }
  return problems;
}

/** 一意の組で値が重なるレコード（key は組の名前、ids は重なるレコードの ID） */
export type UniqueDuplicate = Readonly<{ collection: string; key: string; ids: readonly string[] }>;

/** コレクションのレコードのうち、一意の組で値が重なるレコード（rows はレコードの ID と項目の値） */
export function uniqueDuplicatesOf(collection: Collection, rows: readonly Readonly<{ id: string; values: Readonly<Record<string, unknown>> }>[]): UniqueDuplicate[] {
  return uniqueDefsOf(collection).flatMap((d) => {
    const holders = new Map<string, string[]>();
    for (const r of rows) {
      const v = uniqueValueOf(collection, d, r.values);
      if (v !== null) holders.set(v, [...(holders.get(v) ?? []), r.id]);
    }
    return [...holders.values()].filter((ids) => ids.length > 1).map((ids) => ({ collection: collection.id, key: d.key, ids }));
  });
}

/* 遷移 transitions: 単数の選択肢の項目と状態の項目で、移れる先と移せる者の宣言（宣言のある項目は、宣言にない値の変更をどの経路でも拒む）
   形と判定は transitions.ts（コアの表の状態の列と共通）。作成で置ける値は from に null を含む遷移の to で、初期値 initial はその中の既定
   by: 移せる者（なしは誰でも）。roles はアカウントのロールの ID、self は本人の人（エンドユーザーへの参照のフィールドの self の印）
     apps は登録簿のアプリの ID（'*' はすべてのアプリ）
     permissions はアプリが定義する権限 `@app:<アプリの ID>:<key>`
     （持つかの判定は kernel の write/transitions.ts が contract の authorizeAppPermission で行う）
     fields はレコードの最上位のアカウントの項目の key で、項目が指すアカウント（複数なら、いずれか）が移せる
     （更新は保存の前の値で、作成は置く値で判定する。指すかの判定は kernel の write/transitions.ts）
   distinct: 項目を今の値（from）にした主体と別の主体だけが移せる（職務の分離。主体の比較は kernel の write/transitions.ts が遷移の表で行う）
     移せる者の指定がなく distinct だけの by は、項目を書ける誰でも（別の主体に限る）
   - 主体 system（コアが自分で行う操作）は宣言によらず移せる
   確かめる場所: run の書き込みの規則の段の1か所。更新は読んだ版を確定の条件にするので、同時の書き込みでも許されない遷移は通らない */

/** 遷移を移せる者 */
export type TransitionActors = Readonly<{ roles?: readonly string[]; self?: boolean; apps?: readonly string[]; permissions?: readonly string[]; fields?: readonly string[]; distinct?: boolean }>;

/** 1つの遷移（after_freeze は凍結の後も許す遷移、freeze.ts） */
export type Transition = StateTransition & Readonly<{ by?: TransitionActors; after_freeze?: boolean }>;

/**
 * 遷移を求める主体（self は保存するレコードの本人の人、app は登録簿のアプリの ID、permissions は主体が持つアプリが定義する権限の名前）
 * account の fields は、レコードのアカウントの項目のうち、この主体のアカウントを指す項目の key
 */
export type TransitionActor = Readonly<{ kind: 'account'; role: string; permissions: readonly string[]; fields?: readonly string[] } | { kind: 'self' } | { kind: 'app'; app: string; permissions: readonly string[] } | { kind: 'system' }>;

/** 遷移の宣言を持つ項目 */
export type TransitionField = Extract<FieldDef, { type: 'select' | 'status' }> & Readonly<{ transitions: readonly Transition[] }>;

/** 遷移の宣言を持つ項目か */
export const hasTransitions = (f: FieldDef): f is TransitionField => (f.type === 'select' || f.type === 'status') && f.transitions !== undefined;

/** 遷移の by.fields に書けるアカウントの項目の key（最上位） */
export const transitionAccountFieldsOf = (collection: Collection): string[] => collection.fields.flatMap((f) => (f.type === 'account' ? [f.key] : []));

/** コレクションの遷移の宣言を持つ項目（最上位） */
export const transitionFieldsOf = (collection: Collection): TransitionField[] => collection.fields.filter(hasTransitions);

/** アプリが定義する権限の名前の形（`@app:<アプリの ID>:<key>`、contract の appPermissions.ts と同じ形） */
const APP_PERMISSION_NAME = /^@app:[^:]+:[a-z][a-z0-9_]{0,39}$/;

/** 移せる者の指定があるか（distinct だけの by は誰でも） */
const namesActors = (by: TransitionActors): boolean => Boolean(by.roles?.length || by.self || by.apps?.length || by.permissions?.length || by.fields?.length);

const actorAllowed = (by: TransitionActors | undefined, actor: TransitionActor): boolean => {
  if (!by || !namesActors(by)) return true;
  if (actor.kind === 'self') return by.self === true;
  if (actor.kind === 'system') return false;
  if (by.permissions?.some((p) => actor.permissions.includes(p))) return true;
  if (actor.kind === 'app') return Boolean(by.apps?.includes('*') || by.apps?.includes(actor.app));
  return Boolean(by.roles?.includes(actor.role) || by.fields?.some((f) => actor.fields?.includes(f)));
};

/**
 * 値 from から to への変更を actor に許すか（from の null は作成）
 * - 変わらない値と主体 system は常に可
 * - distinct の遷移も可に数える（別の主体かは transitionNeedsDistinct で呼び出し元が確かめる）
 */
export const transitionAllowed = (field: TransitionField, from: string | null, to: string, actor: TransitionActor): boolean =>
  actor.kind === 'system' || transitionListed(field.transitions, from, to, (t) => actorAllowed(t.by, actor));

/** 許す遷移のすべてが distinct か（別の主体の確認が要るか。transitionAllowed が可の変更だけに使う） */
export function transitionNeedsDistinct(field: TransitionField, from: string | null, to: string, actor: TransitionActor): boolean {
  if (from === to || from === null || actor.kind === 'system') return false;
  const matched = transitionsBetween(field.transitions, from, to).filter((t) => actorAllowed(t.by, actor));
  return matched.length > 0 && matched.every((t) => t.by?.distinct === true);
}

/** 値 from から actor が移れる先（画面とアプリの候補、from の null は作成） */
export function transitionTargets(field: TransitionField, from: string | null, actor: TransitionActor): string[] {
  return field.options.map((o) => o.value).filter((v) => v !== from && transitionAllowed(field, from, v, actor));
}

/** 遷移の宣言の誤り（スキーマの検査） */
export function transitionProblems(collection: Collection): string[] {
  const id = collection.slug;
  const nested = (fields: readonly FieldDef[], path: string): string[] =>
    fields.flatMap((f) => [...((f.type === 'select' || f.type === 'status') && f.transitions ? [text('transition_nested', { collection: id, field: `${path}${f.key}` })] : []), ...(f.type === 'object' ? nested(f.fields, `${path}${f.key}.`) : [])]);
  const accountKeys = new Set(transitionAccountFieldsOf(collection));
  return collection.fields.flatMap((f) => {
    if (f.type === 'object') return nested(f.fields, `${f.key}.`);
    if ((f.type !== 'select' && f.type !== 'status') || !f.transitions) return [];
    const values = new Set(f.options.map((o) => o.value));
    const problems: string[] = [];
    if (f.type === 'select' && (f.multiple || f.derive || f.fixed_by)) problems.push(text('transition_field_kind', { collection: id, field: f.key }));
    const initial = f.initial ?? f.options[0]?.value;
    if (initial !== undefined && !createdStates(f.transitions).includes(initial)) problems.push(text('transition_initial_not_created', { collection: id, field: f.key, initial }));
    for (const [i, t] of f.transitions.entries()) {
      const at = { collection: id, field: f.key, index: i + 1 };
      if (!values.has(t.to)) problems.push(text('transition_to_not_option', { ...at, to: t.to }));
      if (!t.from.length) problems.push(text('transition_from_empty', at));
      for (const v of t.from) if (v !== null && !values.has(v)) problems.push(text('transition_from_not_option', { ...at, value: v }));
      if (t.by && !namesActors(t.by) && !t.by.distinct) problems.push(text('transition_no_actor', at));
      if (t.by?.distinct && t.from.includes(null)) problems.push(text('transition_distinct_create', at));
      for (const p of t.by?.permissions ?? []) if (!APP_PERMISSION_NAME.test(p)) problems.push(text('transition_permission_name', { ...at, permission: p }));
      for (const k of t.by?.fields ?? []) if (!accountKeys.has(k)) problems.push(text('transition_field_not_account', { ...at, key: k }));
    }
    return problems;
  });
}
