import { audienceFindings, type AudienceHistoryEntry, type AudienceWidening } from './audience.ts';
import { sameJson } from './json.ts';
import { FILES_COLLECTION, isFilesCollection } from './filesCollection.ts';
import type { Problem } from '@tunasand/foundation/i18n';
import { schemaProblem, schemaProblemEnglish } from './problems.ts';
import { formBotChallengeOf, formFieldKeysOf } from './forms.ts';
import { kindOf } from './kinds.ts';
import { autoSlugOf, defaultPiiOf, isEndUserLinkedCollection, PII_STRENGTH, type CollectionSchema, type Collection, type FieldDef, hasPublication, isOptionField } from './collection.ts';

/* スキーマの変更の規則: 保存済みの版と新しい定義の差分を、反映の扱いごとに分類
   そのまま反映 safe: コレクション・項目の追加、表示名・説明・順序、選択肢の追加、必須を任意に、公開の管理の追加、表示名のフィールド
   影響を表示して確認 confirm: 必須にする・値の条件を厳しくする（一意の組の追加を含む）・選択肢の削除・項目の削除（値は残して非表示）・コレクションの削除・公開の管理の除外
   - 値の条件: 文字数・形式・数値の範囲・件数、既存の値は書き換えず、合わないレコードは次の保存で修正
   - コレクションの削除: レコードは残す
   禁止 forbidden: 互換のない種類の変更・参照先の変更・形式の変更・files のコレクションの変更
   - 互換の種類の変更: テキスト → テキストエリア、単一 → 複数
   - 値を写す種類の変更 field-type-converted は確認: 十進数 → 金額
   - 項目の対応: 最上位の項目は内部の id、まとまりの中は key。最上位の key の変更 field-key-changed は確認（配信の応答の key が変わる）
   - コレクションの id: 不変（コレクションは id で対応）。スラッグの変更 collection-slug-changed は確認（配信の経路が変わり、旧いスラッグの経路は404）
   - 削除した key の再利用: 過去の版の同じ key と互換のない種類で追加（削除しても値はレコードに残り、新しい項目の値になるため）
   - files のコレクション: 項目と形式は表 files の列のため、表示名・説明だけ変更可、削除と追加は不可
   見える範囲（audience.ts）
   - 広げる audience-widened は確認: 保存済みの同じ項目か、
       レジストリの同じコレクション × key（作り直しとゴミ箱から戻したコレクションも）より広い見える範囲。保存の側がレジストリに記録する
   - 個人の情報の分類を弱める pii-narrowed は確認（項目の分類が弱まる、コレクションが人に結び付かなくなる。分類の強さは collection.ts の PII_STRENGTH）
   - 機密だった key の種類替え confidential-key-reused は禁止: レジストリで本人かスタッフだったコレクション × key を、別の種類の項目として追加 */

/** 変更の扱い */
export type ChangeLevel = 'safe' | 'confirm' | 'forbidden';

/** 変更の種類 */
export type ChangeKind =
  | 'collection-added'
  | 'collection-removed'
  | 'collection-slug-changed'
  | 'collection-changed'
  | 'end-user-ops-added'
  | 'form-opened'
  | 'retention-shortened'
  | 'format-changed'
  | 'kind-changed'
  | 'publication-added'
  | 'publication-removed'
  | 'fixed-changed'
  | 'field-added'
  | 'field-removed'
  | 'field-changed'
  | 'field-key-changed'
  | 'field-managed-changed'
  | 'field-type-changed'
  | 'field-type-converted'
  | 'field-key-reused'
  | 'audience-widened'
  | 'pii-narrowed'
  | 'confidential-key-reused'
  | 'required-added'
  | 'constraint-tightened'
  | 'option-added'
  | 'option-removed'
  | 'component-added'
  | 'component-changed'
  | 'component-removed'
  | 'text-style-added'
  | 'text-style-changed'
  | 'text-style-removed';

/**
 * スキーマの1つの変更（id は確認と置き換え先の指定で使用する識別子、path は項目の key を `.` で連結、value は削除した選択肢の値・コレクションの旧いスラッグ）
 * - readded: 過去の版にある id のコレクションの追加
 * - reason: 確認の変更の理由（TREATMENTS）
 * - code・params: 文言の表 labels/ja.ts のキーと差し込み（画面はこれで引く）、message は英語の文
 */
export type SchemaChange = Readonly<{ id: string; level: ChangeLevel; reason?: ChangeReason; kind: ChangeKind; collection: string; path?: string; value?: string; code: string; params?: Problem['params']; message: string; widening?: AudienceWidening; readded?: true }>;

/**
 * 差分の条件
 * - history: 保存済みの版より古い過去の版
 * - registry: 見える範囲の履歴（audience.ts）
 */
export type DiffOptions = Readonly<{ history?: readonly CollectionSchema[]; registry?: readonly AudienceHistoryEntry[] }>;

/**
 * 確認の変更の理由（承認の要否を決める）
 * - irreversible: 戻せない（値やレコードが消える、消える時期が早まる）
 * - widening: 権限や見える範囲を広げる（外から書ける、インストールが本人の代わりに読み書きできる、値が残る向きを含む）
 * - external: 外への送信
 * - reversible: 戻せるが、利用側（旧いスラッグ・key で読む経路、既存のレコードの次の保存）が失敗しうる。承認なしで通し、影響を warnings で返す
 */
export const CHANGE_REASONS = ['irreversible', 'widening', 'external', 'reversible'] as const;
export type ChangeReason = (typeof CHANGE_REASONS)[number];

/** 承認を要する理由 */
const APPROVAL_REASONS: ReadonlySet<ChangeReason> = new Set(['irreversible', 'widening', 'external']);

/** 変更の扱い（確認は理由を必ず持つ） */
type Treatment = Readonly<{ level: 'safe' | 'forbidden' }> | Readonly<{ level: 'confirm'; reason: ChangeReason }>;

const SAFE = { level: 'safe' } as const;
const FORBIDDEN = { level: 'forbidden' } as const;
const confirmBy = (reason: ChangeReason) => ({ level: 'confirm', reason }) as const;

const TREATMENTS = {
  'collection-added': SAFE,
  'collection-removed': confirmBy('irreversible'),
  'collection-slug-changed': confirmBy('reversible'),
  'collection-changed': SAFE,
  // 人の操作を足す: インストールが本人の代わりに読み書きできるようになる（#712）
  'end-user-ops-added': confirmBy('widening'),
  // フォームを足す・広げる: 外から書けるようになる
  'form-opened': confirmBy('widening'),
  // 保持の日数を縮める: 次の毎日の整理で日数を過ぎたレコードが消える
  'retention-shortened': confirmBy('irreversible'),
  'format-changed': FORBIDDEN,
  'kind-changed': FORBIDDEN,
  'publication-added': SAFE,
  // 公開の管理を外す: 公開の状態の値が消える
  'publication-removed': confirmBy('irreversible'),
  'fixed-changed': FORBIDDEN,
  'field-added': SAFE,
  'field-removed': confirmBy('irreversible'),
  'field-changed': SAFE,
  'field-key-changed': confirmBy('reversible'),
  // 仕組みが決める値の印を変える: 1回だけの判定と残す日数の基準が変わる
  'field-managed-changed': confirmBy('irreversible'),
  'field-type-changed': FORBIDDEN,
  // 十進数から金額: 値は同じ額の既定の通貨の金額に写す（端数で値を失う行は表の計画が件数で止める）。配信の応答の値の形が変わる
  'field-type-converted': confirmBy('reversible'),
  'field-key-reused': FORBIDDEN,
  'audience-widened': confirmBy('widening'),
  // 個人の情報の分類を弱める（項目の分類か、コレクションが人に結び付かなくなる）: 環境のコピーで値が残る向き
  'pii-narrowed': confirmBy('widening'),
  'confidential-key-reused': FORBIDDEN,
  // 必須と制約: 既存のレコードは次の保存で拒否されるが、値は消えない
  'required-added': confirmBy('reversible'),
  'constraint-tightened': confirmBy('reversible'),
  'option-added': SAFE,
  // 選択肢の削除: 値を置き換え先にするか空にする
  'option-removed': confirmBy('irreversible'),
  // 本文の部品の宣言（コレクションを持たない変更、type は空）: 削除は、その部品を使用する本文を次に保存するときに拒否される
  'component-added': SAFE,
  'component-changed': SAFE,
  'component-removed': confirmBy('reversible'),
  // 名前のついた装飾の一覧（同じ扱い）: 削除は、その装飾を使用する本文を次に保存するときに拒否される
  'text-style-added': SAFE,
  'text-style-changed': SAFE,
  'text-style-removed': confirmBy('reversible'),
} as const satisfies Record<ChangeKind, Treatment>;

/** 承認を要する変更か（確認の変更のうち、理由が戻せない・広げる・外への送信のもの。禁止の変更は保存されないので含めない） */
export const needsApproval = (change: Pick<SchemaChange, 'level' | 'reason'>): boolean => change.level === 'confirm' && change.reason !== undefined && APPROVAL_REASONS.has(change.reason);

/** 変更の id（collection はコレクションの id、path は項目の key の並び、value は選択肢の値など） */
export const changeIdOf = (kind: ChangeKind, collection: string, path?: string, value?: string): string => [kind, collection, path ?? '', value ?? ''].join(':');

const change = (kind: ChangeKind, collection: string, problem: Problem, path?: string, value?: string): SchemaChange => ({
  id: changeIdOf(kind, collection, path, value),
  ...TREATMENTS[kind],
  kind,
  collection,
  ...(path !== undefined && { path }),
  ...(value !== undefined && { value }),
  code: problem.code,
  ...(Object.keys(problem.params).length > 0 && { params: problem.params }),
  message: schemaProblemEnglish(problem),
});

const same = sameJson;

const isMultiple = (f: FieldDef) => 'multiple' in f && Boolean(f.multiple);

/** 種類の変更が互換か（テキスト → テキストエリア、単一 → 複数、複数 → 単一は不可、参照先はコレクションの id で比較） */
function compatible(prev: FieldDef, next: FieldDef): boolean {
  const types = prev.type === next.type || (prev.type === 'text' && next.type === 'long_text');
  if (!types || (isMultiple(prev) && !isMultiple(next))) return false;
  if (prev.type === 'reference' && next.type === 'reference') return prev.to === next.to;
  if (prev.type === 'channel' && next.type === 'channel') return prev.kind === next.kind && prev.capability === next.capability;
  return true;
}

/** 値の条件を厳しくしたか（上限の引き下げ・追加、下限の引き上げ・追加、形式の変更・追加、十進数の小数の桁数の引き下げ） */
function tightened(prev: FieldDef, next: FieldDef): boolean {
  const p = prev as Readonly<Record<string, unknown>>;
  const n = next as Readonly<Record<string, unknown>>;
  const lower = (k: string) => typeof n[k] === 'number' && (typeof p[k] !== 'number' || (n[k] as number) < (p[k] as number));
  const higher = (k: string) => typeof n[k] === 'number' && (typeof p[k] !== 'number' || (n[k] as number) > (p[k] as number));
  return lower('max_length') || lower('max') || lower('scale') || lower('max_items') || higher('min_length') || higher('min') || higher('min_items') || (typeof n.pattern === 'string' && n.pattern !== p.pattern) || (n.unique === true && p.unique !== true) || (n.transitions !== undefined && !same(p.transitions, n.transitions));
}

const REQUIRED_RANK = { save: 3, submit: 2, page: 1 } as const;
const rank = (f: FieldDef) => (f.required ? REQUIRED_RANK[f.required] : 0);

/** key を `.` で連結した path の項目の定義（なければ undefined） */
function fieldAt(fields: readonly FieldDef[], path: string): FieldDef | undefined {
  const [head, ...rest] = path.split('.');
  const f = fields.find((x) => x.key === head);
  return !rest.length ? f : f?.type === 'object' ? fieldAt(f.fields, rest.join('.')) : undefined;
}

/** 過去の版にあるコレクションの項目の一覧（版の数だけ） */
type PastFields = readonly (readonly FieldDef[])[];

/** 追加の項目のうち、過去の版の同じ path と互換のない項目（まとまりの中も） */
function reusedKeys(collection: string, added: readonly FieldDef[], prefix: string, past: PastFields): SchemaChange[] {
  return added.flatMap((n) => {
    const path = prefix + n.key;
    const old = past.map((fields) => fieldAt(fields, path)).find((f) => f && !compatible(f, n));
    if (old) return [change('field-key-reused', collection, schemaProblem('field_key_reused', { label: n.label, key: n.key, type: old.type }), path)];
    return n.type === 'object' ? reusedKeys(collection, n.fields, `${path}.`, past) : [];
  });
}

/** 項目の一覧の差分（prefix は外側のまとまりの key、past は過去の版にあるコレクションの項目） */
function diffFields(collection: string, prev: readonly FieldDef[], next: readonly FieldDef[], prefix = '', past: PastFields = []): SchemaChange[] {
  const out: SchemaChange[] = [];
  const counterpart = (f: FieldDef, among: readonly FieldDef[]) => among.find((x) => (f.id && x.id ? x.id === f.id : x.key === f.key));
  for (const p of prev) if (!counterpart(p, next)) out.push(change('field-removed', collection, schemaProblem('field_removed', { label: p.label }), prefix + p.key));
  for (const [i, n] of next.entries()) {
    const path = prefix + n.key;
    const p = counterpart(n, prev);
    if (!p) {
      const reused = reusedKeys(collection, [n], prefix, past);
      if (reused.length) {
        out.push(...reused);
        continue;
      }
      out.push(change('field-added', collection, schemaProblem('field_added', { label: n.label }), path));
      if (n.required) out.push(change('required-added', collection, schemaProblem('field_added_required', { label: n.label }), path));
      continue;
    }
    if (p.key !== n.key) out.push(change('field-key-changed', collection, schemaProblem('field_key_changed', { label: n.label, from: p.key, to: n.key }), path, p.key));
    if (p.type === 'decimal' && n.type === 'money') {
      out.push(change('field-type-converted', collection, schemaProblem('field_type_converted', { label: n.label, from: p.type, to: n.type }), path));
      continue;
    }
    if (!compatible(p, n)) {
      out.push(change('field-type-changed', collection, schemaProblem('field_type_changed', { label: n.label, from: p.type, to: n.type }), path));
      continue;
    }
    if (rank(n) > rank(p)) out.push(change('required-added', collection, schemaProblem('field_required', { label: n.label }), path));
    // 宣言のない側は新しい項目の種類の既定で比べる（連番に替えるなど、宣言のない既定の違いだけでは弱めたとしない）
    if (PII_STRENGTH[n.pii ?? defaultPiiOf(n)] < PII_STRENGTH[p.pii ?? defaultPiiOf(n)] || (n.identifying && !p.identifying)) out.push(change('pii-narrowed', collection, schemaProblem('field_pii_narrowed', { label: n.label }), path));
    if (p.managed !== n.managed) out.push(change('field-managed-changed', collection, schemaProblem('field_managed_changed', { label: n.label }), path));
    if (tightened(p, n)) out.push(change('constraint-tightened', collection, schemaProblem('field_tightened', { label: n.label }), path));
    if (isOptionField(p) && isOptionField(n)) {
      for (const o of p.options) if (!n.options.some((x) => x.value === o.value)) out.push(change('option-removed', collection, schemaProblem('option_removed', { label: n.label, option: o.label }), path, o.value));
      for (const o of n.options) if (!p.options.some((x) => x.value === o.value)) out.push(change('option-added', collection, schemaProblem('option_added', { label: n.label, option: o.label }), path, o.value));
      const recategorized = p.type === 'status' && n.type === 'status' && n.options.some((o) => p.options.some((x) => x.value === o.value && x.category !== o.category));
      if (recategorized) out.push(change('field-changed', collection, schemaProblem('field_changed', { label: n.label }), path));
    }
    if (p.type === 'object' && n.type === 'object') out.push(...diffFields(collection, p.fields, n.fields, `${path}.`, past));
    const { id: _pi, key: _pk, options: _po, fields: _pf, required: _pr, ...pRest } = p as FieldDef & { options?: unknown; fields?: unknown };
    const { id: _ni, key: _nk, options: _no, fields: _nf, required: _nr, ...nRest } = n as FieldDef & { options?: unknown; fields?: unknown };
    const moved = prev.indexOf(p) !== i;
    if (!same(pRest, nRest) || moved || (rank(n) < rank(p))) out.push(change('field-changed', collection, schemaProblem('field_changed', { label: n.label }), path));
  }
  return out;
}

/** 過去の版にあるコレクションの項目（コレクションのない版は除外） */
const pastFieldsOf = (options: DiffOptions, id: string): PastFields => (options.history ?? []).flatMap((m) => m.collections.filter((collection) => collection.id === id).map((t) => t.fields ?? []));

/** files のコレクションで固定の部分（スラッグ・項目・形式・公開の管理、項目は見える範囲を書き込んだ形で比べる） */
const fileSkeleton = (collection: Collection) => ({ slug: collection.slug, fields: collection.fields, format: collection.format, publication: hasPublication(collection) });

/** 表示名・説明の変更（files のコレクションも変えられる） */
const labelChange = (p: Collection, n: Collection): SchemaChange[] => (p.label !== n.label || p.description !== n.description ? [change('collection-changed', n.id, schemaProblem('collection_label_changed', { label: n.label }))] : []);

/** コレクションの属性の比べ方（属性ごとの変更、変わらなければ空。separate は別の所で比べる属性） */
type AttrRule = ((prev: Collection, next: Collection) => SchemaChange[]) | 'separate';

/** 宣言の配列の変更で足した値があるか */
const addsTo = (prev: readonly unknown[] | undefined, next: readonly unknown[] | undefined): boolean => (next ?? []).some((n) => !(prev ?? []).some((p) => same(p, n)));

/**
 * コレクションの属性ごとの比べ方（ContentType のすべての属性を網羅する: 属性を足すと tsc がここを求める。比べ漏れは保存されないまま成功になるため）
 * - id は不変（コレクションの対応のキー）、fields は diffFields、description は label と1つの変更で比べる
 */
/** 時系列と集計の宣言の変更 */
const kindDeclarationChange = (p: Collection, n: Collection, key: 'time' | 'dimensions' | 'subject' | 'source' | 'bucket' | 'measures'): SchemaChange[] =>
  same(p[key] ?? null, n[key] ?? null) ? [] : [change('collection-changed', n.id, schemaProblem('collection_kind_declaration_changed', { label: n.label }), key)];

function formChanges(p: Collection, n: Collection): SchemaChange[] {
  if (same(p.form ?? null, n.form ?? null)) return [];
  const before = formFieldKeysOf(p);
  const opened = n.form !== undefined && (p.form?.submitter !== n.form.submitter || formFieldKeysOf(n).some((k) => !before.includes(k)));
  // ボット対策の検証を外す: ボットの送信も受け付けるようになるため、外から書ける範囲を広げる変更として確認
  const unguarded = !opened && p.form !== undefined && formBotChallengeOf(p) && !formBotChallengeOf(n) && n.form?.submitter === 'anyone';
  const days = n.form?.handled?.retention_days;
  const was = p.form?.handled?.retention_days;
  const shorter = days !== undefined && (was === undefined || days < was);
  return [
    ...(opened ? [change('form-opened', n.id, schemaProblem('collection_form_opened', { label: n.label }), 'form')] : []),
    ...(unguarded ? [change('form-opened', n.id, schemaProblem('collection_form_bot_challenge_removed', { label: n.label }), 'form')] : []),
    ...(shorter ? [change('retention-shortened', n.id, schemaProblem('collection_form_retention_shortened', { label: n.label, days }), 'form')] : []),
    ...(opened || unguarded || shorter ? [] : [change('collection-changed', n.id, schemaProblem('collection_form_changed', { label: n.label }), 'form')]),
  ];
}

const COLLECTION_ATTRS: { readonly [K in keyof Required<Collection>]: AttrRule } = {
  id: 'separate',
  slug: (p, n) => (p.slug !== n.slug ? [change('collection-slug-changed', n.id, schemaProblem('collection_slug_changed', { label: n.label, from: p.slug, to: n.slug }), undefined, p.slug)] : []),
  fields: 'separate',
  description: 'separate',
  format: (p, n) => ((p.format ?? 'list') !== (n.format ?? 'list') ? [change('format-changed', n.id, schemaProblem('collection_format_changed', { label: n.label }))] : []),
  publication: (p, n) => {
    if (hasPublication(p) === hasPublication(n)) return [];
    return [!hasPublication(n) ? change('publication-removed', n.id, schemaProblem('collection_publication_removed', { label: n.label })) : change('publication-added', n.id, schemaProblem('collection_publication_added', { label: n.label }))];
  },
  label: (p, n) => labelChange(p, n),
  slug_mode: (p, n) => ((p.slug_mode ?? 'auto') !== (n.slug_mode ?? 'auto') ? [change('collection-changed', n.id, schemaProblem('collection_slug_mode', { label: n.label, mode: n.slug_mode ?? 'auto' }), 'slug_mode')] : []),
  auto_slug: (p, n) => {
    const next = autoSlugOf(n);
    return !same(autoSlugOf(p), next) ? [change('collection-changed', n.id, schemaProblem('collection_auto_slug', { label: n.label, length: next.length, chars: next.chars }), 'auto_slug')] : [];
  },
  title_field: (p, n) => (p.title_field !== n.title_field ? [change('collection-changed', n.id, schemaProblem('collection_title_field_changed', { label: n.label }), 'title_field')] : []),
  image_field: (p, n) => (p.image_field !== n.image_field ? [change('collection-changed', n.id, schemaProblem('collection_image_field_changed', { label: n.label }), 'image_field')] : []),
  label_template: (p, n) => (p.label_template !== n.label_template ? [change('collection-changed', n.id, schemaProblem('collection_label_template_changed', { label: n.label }), 'label_template')] : []),
  private: (p, n) => [
    ...(Boolean(p.private) !== Boolean(n.private) ? [change('collection-changed', n.id, schemaProblem('collection_private_changed', { label: n.label, private: n.private ? 'yes' : 'no' }), 'private')] : []),
    ...(isEndUserLinkedCollection(p) && !isEndUserLinkedCollection(n) ? [change('pii-narrowed', n.id, schemaProblem('collection_unlinked', { label: n.label }), 'private')] : []),
  ],
  entitlement: (p, n) => (p.entitlement !== n.entitlement ? [change('collection-changed', n.id, schemaProblem('collection_entitlement_changed', { label: n.label }), 'entitlement')] : []),
  unique: (p, n) => {
    if (same(p.unique ?? [], n.unique ?? [])) return [];
    return [addsTo(p.unique, n.unique) ? change('constraint-tightened', n.id, schemaProblem('collection_unique_added', { label: n.label }), 'unique') : change('collection-changed', n.id, schemaProblem('collection_unique_removed', { label: n.label }), 'unique')];
  },
  pages: (p, n) => (!same(p.pages ?? [], n.pages ?? []) ? [change('collection-changed', n.id, schemaProblem('collection_pages_changed', { label: n.label }), 'pages')] : []),
  counts: (p, n) => (!same(p.counts ?? [], n.counts ?? []) ? [change('collection-changed', n.id, schemaProblem('collection_counts_changed', { label: n.label }), 'counts')] : []),
  og: (p, n) => (p.og !== n.og ? [change('collection-changed', n.id, schemaProblem('collection_og_changed', { label: n.label }), 'og')] : []),
  self_ops: (p, n) => {
    if (same(p.self_ops ?? [], n.self_ops ?? [])) return [];
    return [addsTo(p.self_ops, n.self_ops) ? change('end-user-ops-added', n.id, schemaProblem('collection_self_ops_added', { label: n.label }), 'self_ops') : change('collection-changed', n.id, schemaProblem('collection_self_ops_removed', { label: n.label }), 'self_ops')];
  },
  form: (p, n) => formChanges(p, n),
  publish_checks: (p, n) => (!same(p.publish_checks ?? [], n.publish_checks ?? []) ? [change('collection-changed', n.id, schemaProblem('collection_publish_checks_changed', { label: n.label }), 'publish_checks')] : []),
  freeze: (p, n) => (!same(p.freeze ?? null, n.freeze ?? null) ? [change('collection-changed', n.id, schemaProblem('collection_freeze_changed', { label: n.label }), 'freeze')] : []),
  retention_days: (p, n) => {
    if (p.retention_days === n.retention_days) return [];
    const shorter = n.retention_days !== undefined && (p.retention_days === undefined || n.retention_days < p.retention_days);
    return [shorter ? change('retention-shortened', n.id, schemaProblem('collection_retention_shortened', { label: n.label, days: n.retention_days! }), 'retention_days') : change('collection-changed', n.id, schemaProblem('collection_retention_changed', { label: n.label }), 'retention_days')];
  },
  kind: (p, n) => (kindOf(p) !== kindOf(n) ? [change('kind-changed', n.id, schemaProblem('collection_kind_changed', { label: n.label }))] : []),
  time: (p, n) => kindDeclarationChange(p, n, 'time'),
  dimensions: (p, n) => kindDeclarationChange(p, n, 'dimensions'),
  subject: (p, n) => kindDeclarationChange(p, n, 'subject'),
  source: (p, n) => kindDeclarationChange(p, n, 'source'),
  bucket: (p, n) => kindDeclarationChange(p, n, 'bucket'),
  measures: (p, n) => kindDeclarationChange(p, n, 'measures'),
};

/** コレクションの属性の変更（TYPE_ATTRS の順） */
const attrChanges = (prev: Collection, next: Collection): SchemaChange[] => Object.values(COLLECTION_ATTRS).flatMap((rule) => (rule === 'separate' ? [] : rule(prev, next)));

/** コレクションの差分 */
function diffCollection(prev: Collection, next: Collection, options: DiffOptions): SchemaChange[] {
  if (isFilesCollection(next)) {
    const out: SchemaChange[] = [];
    if (!same(fileSkeleton(prev), fileSkeleton(next))) out.push(change('fixed-changed', next.id, schemaProblem('file_fixed', { label: next.label })));
    return [...out, ...labelChange(prev, next)];
  }
  return [...attrChanges(prev, next), ...diffFields(next.id, prev.fields, next.fields, '', pastFieldsOf(options, next.id))];
}

/** 保存済みの版 prev から新しい定義 next への変更（コレクションの順、項目の順） */
export function diffSchema(prev: CollectionSchema, next: CollectionSchema, options: DiffOptions = {}): SchemaChange[] {
  const out: SchemaChange[] = [];
  for (const p of prev.collections) {
    if (next.collections.some((collection) => collection.id === p.id)) continue;
    out.push(isFilesCollection(p) ? change('fixed-changed', p.id, schemaProblem('file_not_removable', { label: p.label })) : change('collection-removed', p.id, schemaProblem('collection_removed', { label: p.label })));
  }
  for (const n of next.collections) {
    const p = prev.collections.find((collection) => collection.id === n.id);
    if (p) {
      out.push(...diffCollection(p, n, options));
      continue;
    }
    const product = isFilesCollection(n) ? FILES_COLLECTION : undefined;
    out.push(product && !same(fileSkeleton(product), fileSkeleton(n)) ? change('fixed-changed', n.id, schemaProblem('file_defined', { label: n.label })) : { ...change('collection-added', n.id, schemaProblem('collection_added', { label: n.label })), ...((options.history ?? []).some((m) => m.collections.some((collection) => collection.id === n.id)) && { readded: true as const }) });
    // 削除したコレクションのレコードも残るため、同じ id のコレクションの再追加は項目の key の再利用と同じ検査
    out.push(...reusedKeys(n.id, n.fields, '', pastFieldsOf(options, n.id)));
  }
  out.push(...audienceChanges(prev, next, options));
  out.push(...componentChanges(prev.components ?? [], next.components ?? []));
  out.push(...textStyleChanges(prev.text_styles ?? [], next.text_styles ?? []));
  return out;
}

/** 見える範囲の変更（広げる・機密だった key の種類替え、audience.ts の audienceFindings） */
function audienceChanges(prev: CollectionSchema, next: CollectionSchema, options: DiffOptions): SchemaChange[] {
  const { widened, reused } = audienceFindings(prev, next, options.registry ?? []);
  return [
    ...reused.map((r) => change('confidential-key-reused', r.collection, schemaProblem('confidential_key_reused', { field: r.path, type: r.previousType }), r.path)),
    ...widened.map((w) => ({ ...change('audience-widened', w.collection, schemaProblem('audience_widened', { field: w.path, from: w.from, to: w.audience }), w.path, w.audience), widening: w })),
  ];
}

/** 名前のついた装飾の一覧の差分（名前で対応、表示名の変更は1つの変更） */
function textStyleChanges(prev: NonNullable<CollectionSchema['text_styles']>, next: NonNullable<CollectionSchema['text_styles']>): SchemaChange[] {
  return [
    ...prev.filter((p) => !next.some((n) => n.name === p.name)).map((p) => change('text-style-removed', '', schemaProblem('text_style_removed', { label: p.label }), p.name)),
    ...next.flatMap((n) => {
      const p = prev.find((x) => x.name === n.name);
      if (!p) return [change('text-style-added', '', schemaProblem('text_style_added', { label: n.label }), n.name)];
      return same(p, n) ? [] : [change('text-style-changed', '', schemaProblem('text_style_changed', { label: n.label }), n.name)];
    }),
  ];
}

/** 部品の宣言の差分（名前で対応、表示名・引数の形などの変更は1つの変更） */
function componentChanges(prev: NonNullable<CollectionSchema['components']>, next: NonNullable<CollectionSchema['components']>): SchemaChange[] {
  return [
    ...prev.filter((p) => !next.some((n) => n.name === p.name)).map((p) => change('component-removed', '', schemaProblem('component_removed', { label: p.label }), p.name)),
    ...next.flatMap((n) => {
      const p = prev.find((x) => x.name === n.name);
      if (!p) return [change('component-added', '', schemaProblem('component_added', { label: n.label }), n.name)];
      return same(p, n) ? [] : [change('component-changed', '', schemaProblem('component_changed', { label: n.label }), n.name)];
    }),
  ];
}
