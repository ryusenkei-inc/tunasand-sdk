import { CORE_COMPONENTS, declaredComponentsSchema } from '../rich-text/index.ts';
import { z } from 'zod';
import { freezeProblems } from './freeze.ts';
import { integrityProblems, transitionProblems } from './integrity.ts';
import { acceptsImage, acceptsTitle, withDisplayFields, AFTER_FREEZE, FREEZE_RETENTION_YEARS_MAX, SEQUENCE_ASSIGNS, STATUS_CATEGORIES, type Audience, AUDIENCES, SELF_OPS, narrower, cascadeDepths, cascadeTargetsOf, type CascadeCollection, SLUG_MODES, AUTO_SLUG_CHARS, AUTO_SLUG_LENGTH_MIN, AUTO_SLUG_LENGTH_MAX, isAudience, isPiiCollection, ON_DELETE, PII_CLASSES, isUuidShape, type CollectionSchema, type Collection, type FieldDef } from './collection.ts';
import { isRecord } from './guards.ts';
import { missingCapabilities } from './capabilities.ts';
import { sameJson } from './json.ts';
import { resolvedSchema } from './audience.ts';
import { selfWritableProblems, selfOpsProblems } from './selfOps.ts';
import { PHONE_REGION_IDS, URL_SCHEMES } from './contact.ts';
import { DECIMAL_SCALE_MAX } from './decimal.ts';
import { schemaProblemText as text } from './problems.ts';
import { withoutOwners } from './owner.ts';
import { withCreateTransitions } from './transitions.ts';
import { FIELD_ID_PATTERN, fieldIdProblems, type NewFieldId, withFieldIds, withoutFieldIds } from './fieldIds.ts';
import { FILES_COLLECTION_ID } from './filesCollection.ts';
import { FORM_SUBMITTERS, formProblems, MANAGED_FIELDS } from './forms.ts';
import { AGGREGATE_BUCKETS, AGGREGATE_OPS, DECLARED_COLLECTION_KINDS, kindProblems, unavailableKindProblems } from './kinds.ts';
import { indexProblems } from './indexes.ts';
import { labelTemplateKeysOf } from './display.ts';

/* 定義の検査: データベース・ファイルから読み込んだコンテンツスキーマの JSON が、定義の形に合うか
   コレクションの id: 英小文字・数字・アンダーライン
   項目の key: 英字・数字・アンダーライン・ハイフン（保存済みの JSON のキーと選択肢の値に合わせる）、コレクションの中で重複なし
   計算の項目 computed: 最上位だけ、from は同じコレクションで最上位の本文の項目
   - 値の種類: 抜粋が文字・読了の分が数値・リンク先が複数の文字
   参照の項目の参照先 to: スキーマのコレクションのいずれか（まとまりの中も）
   条件 when: 同じ階層の選択肢の項目を参照し、値は選択肢のいずれか
   決まる値 derive: 元の項目は同じ階層の選択肢の項目、決まる値は自分の選択肢のいずれか
   参照先で固定 fixed_by: 元の項目は同じ階層にある単数の参照、固定する値は自分の選択肢のいずれか
   - derive・fixed_by: 最上位の項目だけ（まとまりの中は拒否）
   被参照の件数 counts: 元のコレクション from にある最上位の参照 field がこのコレクションを指す、key は項目の key と重複なし
   ページ pages・画像の枠 frames の条件 when: 項目の条件と同じ規則（page.ts）
   表示名のフィールド title_field: 最上位の入力する1つの文字の項目（collection.ts の acceptsTitle）。保存で新しいコレクションにないときは推測で埋める
   サムネイルのフィールド image_field: 最上位の単数の画像の項目（collection.ts の acceptsImage）。推測は title_field と同じ時
   読み込み（parseSchema）と保存の検査（validateSchemaForSave）を分ける: 読み込みは寛容で例外を投げず、規則は保存の入力に当てる
   見える範囲 audience（audienceOf で読み替えた形に当てる）: エンドユーザーへの参照のフィールドは self か none、
   self の項目は本人の印 self のエンドユーザーへの参照のフィールドを持つコレクションだけ、
     まとまりの中は外側と同じか none（配信はまとまりの中の none だけを除くため）
   要る権利 entitlement: 最上位の公開かアクセス権の参照の項目
   非公開のコレクション private: 公開の管理なし・リスト形式・ページなし・要る権利なし（配信しないため）
   一意の組 unique・連番 sequence・遷移 transitions: integrity.ts の integrityProblems と transitionProblems
   指す先が消えたときの扱い on_delete（エンドユーザーへの参照のフィールドは必須、参照の項目はまとまりの中も任意）
   - エンドユーザーへの参照のフィールドに restrict は不可、必須の項目に clear・anonymize は不可
   - anonymize の項目: on_delete が anonymize の項目だけ、まとまりの中の参照でも同じコレクションの最上位の必須でない項目（本文・まとまり・結び付き・計算の項目を除く）
   - cascade の循環（参照の項目の cascade がたどるコレクションの輪）を拒み、人からの深さは MAX_CASCADE_DEPTH まで
   - 参照の cascade でたどるコレクションに本人の印のエンドユーザーへの参照のフィールドは置けない（ほかの人の記録を連鎖で消さない）
   - 件数の下限のある参照に clear・anonymize は不可
   - 人から cascade でたどれるコレクションを restrict で指す参照を拒む（人の削除の求めを止めない）
   人の操作 self_ops と本人が書ける印 self_writable（#712）: selfOps.ts の selfOpsProblems・selfWritableProblems
   フォーム form と仕組みが決める値 managed: forms.ts の formProblems
   種類 kind と時系列・集計の宣言: kinds.ts の kindProblems。置き場のない宣言の作成は保存の経路で拒む（unavailableKindProblems）
   保持の日数 retention_days: self_ops を足す・変える保存で必須（保存の経路だけ、retentionProblems。本人のコレクションの全部は #712の P4）
   - 保存の経路だけの検査（undeclaredDeleteProblems）:
     足したか変えたエンドユーザーへの参照のフィールドの宣言なしとオブジェクト形式のコレクションのエンドユーザーへの参照のフィールド、
     たどれるコレクションを指す宣言のない参照
     今のスキーマのまま変えていない宣言なしのエンドユーザーへの参照のフィールドは保存を止めない（無関係の変更で既存のプロジェクトの保存を止めない）
     読み込みは on_delete を持たない旧い保存も通し、宣言のないエンドユーザーへの参照のフィールドが指す人の削除は止める（core の endUsers/deletion.ts）
   本文の設定（body の profile）: 形の詳細は rich-text の RichTextProfile、ここでは使用できるものの一覧の有無だけ */

/** 保持の日数の上限（100年） */
export const RETENTION_DAYS_MAX = 36500;

/** 表示名の雛形の文字数の上限 */
export const LABEL_TEMPLATE_MAX_CHARS = 200;

/** コレクションのスラッグの形 */
export const COLLECTION_SLUG_PATTERN = /^[a-z][a-z0-9_]*$/;

const key = z.string().regex(COLLECTION_SLUG_PATTERN, text('invalid_collection_id'));
const fieldKey = z.string().regex(/^[a-z][a-zA-Z0-9_-]*$/, text('invalid_field_key'));
const condition = z.object({ key: fieldKey, in: z.array(z.string().min(1)).min(1) });
const computed = z.object({ kind: z.enum(['excerpt', 'read_min', 'links']), from: fieldKey });
const base = { id: z.string().regex(FIELD_ID_PATTERN, text('field_id_invalid')).optional(), key: fieldKey, label: z.string().min(1), description: z.string().optional(), required: z.union([z.literal('save'), z.literal('submit'), z.literal('page'), z.literal(false)]).optional(), when: condition.optional(), audience: z.enum(AUDIENCES).optional(), admin_only: z.boolean().optional(), self_writable: z.boolean().optional(), pending_until: fieldKey.optional(), computed: computed.optional(), managed: z.enum(MANAGED_FIELDS).optional(), identifying: z.boolean().optional(), external_id: z.boolean().optional(), machine_id: z.boolean().optional(), app_written: z.boolean().optional(), pii: z.enum(PII_CLASSES).optional(), index: z.boolean().optional(), search: z.boolean().optional(), after_freeze: z.enum(AFTER_FREEZE).optional() };
const frame = z.object({ when: condition.optional(), ratio: z.string().min(1), size: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }), label: z.string().min(1) });
const pageRule = z.union([
  z.object({ key: z.string().min(1), in: z.array(z.string()) }),
  z.object({ key: z.string().min(1), not_in: z.array(z.string()) }),
  z.object({ key: z.string().min(1), truthy: z.literal(true) }),
  z.object({ key: z.string().min(1), not_future: z.literal(true) }),
]);
const page = z.object({ when: condition.optional(), path: z.string().startsWith('/', text('page_path_slash')), public: z.array(pageRule).optional() });
const field: z.ZodType = z.lazy(() => fieldUnion);

/** 項目の宣言の形（アプリのマニフェストのコレクションの項目の検査に使う） */
export const fieldDefSchema = field;
const transition = z.object({ from: z.array(z.string().min(1).nullable()), to: z.string().min(1), by: z.object({ roles: z.array(z.string().min(1)).optional(), self: z.boolean().optional(), apps: z.array(z.string().min(1)).optional(), permissions: z.array(z.string().min(1)).optional(), fields: z.array(z.string().min(1)).optional(), distinct: z.boolean().optional() }).optional(), after_freeze: z.boolean().optional() });
const counts = { min_items: z.number().int().nonnegative().optional(), max_items: z.number().int().positive().optional() };
const regex = z.string().refine((p) => {
  try {
    new RegExp(p, 'u');
    return true;
  } catch {
    return false;
  }
}, text('invalid_pattern'));
const anonymize = z.array(fieldKey).min(1).optional();
const fieldUnion = z.discriminatedUnion('type', [
  z.object({ ...base, ...counts, type: z.enum(['text', 'long_text']), external_id: z.boolean().optional(), max_length: z.number().int().positive().optional(), min_length: z.number().int().positive().optional(), pattern: regex.optional(), guide_length: z.number().int().positive().optional(), multiple: z.boolean().optional() }),
  z.object({ ...base, type: z.literal('number'), min: z.number().optional(), max: z.number().optional(), sequence: z.boolean().optional(), gapless: z.boolean().optional(), assign: z.enum(SEQUENCE_ASSIGNS).optional(), partition_by: fieldKey.optional(), start: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional() }),
  z.object({ ...base, type: z.literal('decimal'), scale: z.number().int().min(0).max(DECIMAL_SCALE_MAX) }),
  z.object({ ...base, type: z.literal('money'), signed: z.boolean().optional() }),
  z.object({ ...base, type: z.literal('boolean') }),
  z.object({ ...base, type: z.literal('email') }),
  z.object({ ...base, type: z.literal('phone'), region: z.enum(PHONE_REGION_IDS).optional() }),
  z.object({ ...base, type: z.literal('url'), schemes: z.array(z.enum(URL_SCHEMES)).min(1).optional() }),
  z.object({ ...base, type: z.enum(['date', 'datetime']) }),
  z.object({ ...base, ...counts, type: z.literal('select'), options: z.array(z.object({ value: z.string().min(1), label: z.string().min(1), tone: z.enum(['positive', 'caution', 'neutral']).optional(), restricted: z.boolean().optional() })).min(1), initial: z.string().optional(), multiple: z.boolean().optional(), derive: z.object({ from: fieldKey, map: z.record(z.string(), z.string()), otherwise: z.string() }).optional(), fixed_by: z.object({ ref: fieldKey, key: fieldKey, map: z.record(z.string(), z.string()) }).optional(), transitions: z.array(transition).optional() })
    .refine((f) => f.initial === undefined || f.options.some((o) => o.value === f.initial), { message: text('initial_not_option'), path: ['initial'] })
    .refine((f) => !f.derive || [...Object.values(f.derive.map), f.derive.otherwise].every((v) => f.options.some((o) => o.value === v)), { message: text('derive_not_option'), path: ['derive'] })
    .refine((f) => !f.fixed_by || Object.values(f.fixed_by.map).every((v) => f.options.some((o) => o.value === v)), { message: text('fixed_not_option'), path: ['fixed_by'] }),
  z.object({ ...base, type: z.literal('status'), options: z.array(z.object({ value: z.string().min(1), label: z.string().min(1), category: z.enum(STATUS_CATEGORIES), tone: z.enum(['positive', 'caution', 'neutral']).optional() })).min(1), initial: z.string().optional(), transitions: z.array(transition).optional() })
    .refine((f) => f.initial === undefined || f.options.some((o) => o.value === f.initial), { message: text('initial_not_option'), path: ['initial'] }),
  z.object({ ...base, ...counts, type: z.literal('reference'), to: z.string().min(1), multiple: z.boolean().optional(), where: z.record(z.string(), z.string()).optional(), requests: z.boolean().optional(), empty_label: z.string().min(1).optional(), unique: z.boolean().optional(), published: z.boolean().optional(), linked_by: fieldKey.optional(), on_delete: z.enum(ON_DELETE).optional(), anonymize }).refine((f) => !f.requests || f.multiple === true, { message: text('requests_single'), path: ['requests'] }),
  z.object({ ...base, ...counts, type: z.literal('file'), accept: z.array(z.enum(['image', 'video'])).optional(), multiple: z.boolean().optional(), frames: z.array(frame).optional(), restricted_files: z.literal(true).optional() }),
  z.object({ ...base, type: z.literal('rich_text'), restricted_files: z.literal(true).optional(), profile: z.object({ headings: z.array(z.number()), marks: z.array(z.string()), components: z.array(z.string()) }).passthrough() }),
  z.object({ ...base, ...counts, type: z.literal('object'), fields: z.array(field), multiple: z.boolean().optional() }),
  z.object({ ...base, ...counts, type: z.literal('channel'), kind: z.string().min(1).optional(), capability: z.string().min(1).optional(), multiple: z.boolean().optional(), empty_label: z.string().min(1).optional() }),
  z.object({ ...base, ...counts, type: z.literal('account'), multiple: z.boolean().optional() }),
  z.object({ ...base, ...counts, type: z.literal('label'), multiple: z.boolean().optional() }),
  z.object({ ...base, ...counts, type: z.literal('segment'), multiple: z.boolean().optional() }),
  z.object({ ...base, type: z.literal('end_user'), unique: z.boolean().optional(), self: z.boolean().optional(), on_delete: z.enum(ON_DELETE).optional(), anonymize }).refine((f) => f.on_delete !== 'restrict', { message: text('end_user_restrict'), path: ['on_delete'] }),
]);
type Condition = { key: string; in: string[] };
type Parsed = { key: string; label: string; type: string; to?: string; multiple?: boolean; min_items?: number; required?: unknown; on_delete?: string; anonymize?: string[]; audience?: string; self?: boolean; when?: Condition; derive?: { from: string }; fixed_by?: { ref: string; key?: string }; options?: { value: string }[]; fields?: Parsed[]; frames?: { when?: Condition }[]; computed?: { kind: string; from: string } };

/** 条件が一覧にある選択肢の項目と値を指すか */
const conditionValid = (when: Condition | undefined, fields: readonly Parsed[]): boolean => {
  const target = when && fields.find((g) => g.key === when.key && g.type === 'select');
  return !when || (target !== undefined && when.in.every((v) => target.options!.some((o) => o.value === v)));
};

/** 条件が同じ階層の選択肢の項目と値を指すか（まとまりの中も） */
const conditionsValid = (fields: readonly Parsed[]): boolean =>
  fields.every((f) => conditionValid(f.when, fields) && (!f.derive || fields.some((g) => g.key === f.derive!.from && g.type === 'select')) && (!f.fixed_by || fields.some((g) => g.key === f.fixed_by!.ref && g.type === 'reference' && !g.multiple)) && (f.frames ?? []).every((fr) => conditionValid(fr.when, fields)) && conditionsValid(f.fields ?? []));

/** まとまりの中で決まる値・参照先で固定を持つ項目の key（宣言の適用 rules.ts が最上位の項目だけのため） */
const nestedRules = (fields: readonly Parsed[]): string[] =>
  fields.flatMap((f) => (f.fields ?? []).flatMap((c) => [...(c.derive || c.fixed_by ? [`${f.key}.${c.key}`] : []), ...nestedRules([c]).map((k) => `${f.key}.${k}`)]));

/** 計算の種類ごとに受け付ける項目の種類 */
const COMPUTED_TYPES: Readonly<Record<string, (f: Parsed) => boolean>> = {
  excerpt: (f) => (f.type === 'text' || f.type === 'long_text') && !f.multiple,
  read_min: (f) => f.type === 'number',
  links: (f) => f.type === 'text' && Boolean(f.multiple),
};

/** 計算の項目の誤り（最上位の項目と、まとまりの中にある計算の項目） */
function computedProblems(collection: string, fields: readonly Parsed[]): string[] {
  const nested = (fs: readonly Parsed[], path: string): string[] => fs.flatMap((f) => [...(f.computed ? [text('computed_nested', { collection, field: `${path}${f.key}` })] : []), ...nested(f.fields ?? [], `${path}${f.key}.`)]);
  return fields.flatMap((f) => {
    const inner = nested(f.fields ?? [], `${f.key}.`);
    if (!f.computed) return inner;
    const from = fields.find((g) => g.key === f.computed!.from);
    const problems = [...(from?.type === 'rich_text' ? [] : [text('computed_from_not_body', { collection, field: f.key, from: f.computed.from })]), ...(COMPUTED_TYPES[f.computed.kind]?.(f) ? [] : [text('computed_type_mismatch', { collection, field: f.key, kind: f.computed.kind, type: f.type })])];
    return [...problems, ...inner];
  });
}

/** 表示名のフィールドの誤り（最上位にない key・入力する1つの文字でない項目） */
function titleFieldProblems(collection: string, key: string | undefined, fields: readonly FieldDef[]): string[] {
  if (key === undefined) return [];
  const f = fields.find((g) => g.key === key);
  if (!f) return [text('title_field_not_top', { collection, field: key })];
  return acceptsTitle(f) ? [] : [text('title_field_mismatch', { collection, field: f.key, type: f.type })];
}

/** サムネイルのフィールドの誤り（最上位にない key・単数の画像でない項目） */
function imageFieldProblems(collection: string, key: string | undefined, fields: readonly FieldDef[]): string[] {
  if (key === undefined) return [];
  const f = fields.find((g) => g.key === key);
  if (!f) return [text('image_field_not_top', { collection, field: key })];
  return acceptsImage(f) ? [] : [text('image_field_mismatch', { collection, field: f.key, type: f.type })];
}

/** 表示名の雛形の誤り（{key} が最上位の値の項目でない。まとまりと本文は文字にしない） */
const labelTemplateProblems = (collection: string, template: string | undefined, fields: readonly FieldDef[]): string[] =>
  template === undefined ? [] : labelTemplateKeysOf(template).flatMap((key) => (fields.some((f) => f.key === key && f.type !== 'object' && f.type !== 'rich_text') ? [] : [text('label_template_key', { collection, key })]));

/** 見える範囲の宣言の誤り（エンドユーザーへの参照のフィールドは本人かスタッフ、本人の項目は本人の印を持つコレクション、まとまりの中は外側と同じかスタッフ、要る権利は配信する参照） */
function audienceProblems(collection: string, fields: readonly Parsed[], entitlement: string | undefined): string[] {
  const hasSelf = fields.some((f) => f.type === 'end_user' && f.self);
  const nested = (fs: readonly Parsed[], path: string, outer: string): string[] =>
    fs.flatMap((f) => {
      const own = f.audience ?? outer;
      return [...(own !== outer && own !== 'none' ? [text('audience_nested_wider', { collection, field: `${path}${f.key}` })] : []), ...nested(f.fields ?? [], `${path}${f.key}.`, own)];
    });
  const own = fields.flatMap((f) => [
    ...(f.type === 'end_user' && f.audience !== 'self' && f.audience !== 'none' ? [text('audience_end_user_field', { collection, field: f.key })] : []),
    ...nested(f.fields ?? [], `${f.key}.`, f.audience ?? 'public'),
  ]);
  const anySelf = (fs: readonly Parsed[]): boolean => fs.some((f) => f.audience === 'self' || anySelf(f.fields ?? []));
  const self = !hasSelf && anySelf(fields) ? [text('audience_self_without_marker', { collection })] : [];
  if (entitlement === undefined) return [...own, ...self];
  const ref = fields.find((f) => f.key === entitlement);
  return [...own, ...self, ...(ref?.type === 'reference' && (ref.audience === 'public' || ref.audience === 'entitled') ? [] : [text('entitlement_not_reference', { collection, entitlement })])];
}

/** 元の見える範囲 source が作る値の見える範囲 target より狭いか（読み替えたコレクション、宣言なしは公開） */
const narrowerThan = (source: string | undefined, target: string | undefined): boolean => {
  const a = (source ?? 'public') as Audience;
  const b = (target ?? 'public') as Audience;
  return a !== b && narrower(a, b) === a;
};

/** 雛形の {key} の key */
const placeholdersOf = (template: string): string[] => [...template.matchAll(/\{([A-Za-z0-9_-]+)\}/g)].map((m) => m[1]!);

/**
 * 値から作る値の見える範囲の誤り（読み替えたコレクション、作る値は元より広くできない）
 * - 計算の項目 computed の元、決まる値 derive の元、条件 when の元（条件に合わない値は保存で空になる）: 作る項目より狭い元は不可
 * - ページの雛形 pages.path と OG の雛形 og の {key}: 最上位の公開の項目（システムの値 _slug と被参照の件数は可）。{_id} は不可（UUID の URL になる）
 */
function derivedAudienceProblems(t: { id: string; slug: string; fields: readonly Parsed[]; pages?: readonly { path: string }[]; og?: string; counts?: readonly { key: string }[] }): string[] {
  const byKey = new Map(t.fields.map((f) => [f.key, f]));
  const narrowerSource = (f: Parsed, from: string, source: 'computed' | 'derive' | 'when') => (narrowerThan(byKey.get(from)?.audience, f.audience) && byKey.has(from) ? [text('audience_wider_than_source', { collection: t.slug, field: f.key, source, from })] : []);
  const own = t.fields.flatMap((f) => [
    ...(f.computed ? narrowerSource(f, f.computed.from, 'computed') : []),
    ...(f.derive ? narrowerSource(f, f.derive.from, 'derive') : []),
    ...(f.when ? narrowerSource(f, f.when.key, 'when') : []),
  ]);
  const allowed = new Set(['_slug', ...(t.counts ?? []).map((c) => c.key)]);
  const templates = [...(t.pages ?? []).map((p) => p.path), ...(t.og ? [t.og] : [])];
  const ids = templates.filter((tpl) => placeholdersOf(tpl).includes('_id')).map((tpl) => text('template_id_placeholder', { collection: t.slug, template: tpl }));
  const paths = templates.flatMap((tpl) => placeholdersOf(tpl).filter((k) => k !== '_id' && !allowed.has(k) && (byKey.get(k)?.audience ?? 'public') !== 'public').map((k) => text('template_private_placeholder', { collection: t.slug, template: tpl, key: k })));
  return [...own, ...ids, ...paths];
}

/** 参照先で固定 fixed_by と被参照の件数 counts の見える範囲の誤り（固定の元は固定する項目より狭くできない、件数は元のコレクションの公開の参照だけ） */
function crossCollectionAudienceProblems(collections: readonly { id: string; slug: string; fields: readonly Parsed[]; counts?: readonly { key: string; from: string; field: string }[] }[]): string[] {
  const fixed = collections.flatMap((t) =>
    t.fields.flatMap((f) => {
      if (!f.fixed_by) return [];
      const ref = t.fields.find((g) => g.key === f.fixed_by!.ref);
      const target = ref?.to ? collections.find((x) => x.id === ref.to)?.fields.find((g) => g.key === f.fixed_by!.key) : undefined;
      return [ref, target].some((src) => src && narrowerThan(src.audience, f.audience)) ? [text('fixed_by_wider', { collection: t.slug, field: f.key })] : [];
    }),
  );
  const counts = collections.flatMap((t) =>
    (t.counts ?? []).flatMap((c) => {
      const ref = collections.find((x) => x.id === c.from)?.fields.find((g) => g.key === c.field);
      return ref && (ref.audience ?? 'public') !== 'public' ? [text('count_reference_private', { collection: t.slug, key: c.key, fromCollection: collections.find((x) => x.id === c.from)?.slug ?? c.from, field: c.field })] : [];
    }),
  );
  return [...fixed, ...counts];
}

/** エンドユーザーへの参照のフィールドの誤り（まとまりの中に置かない） */
function endUserFieldProblems(collection: string, fields: readonly Parsed[]): string[] {
  const nested = (fs: readonly Parsed[], path: string): string[] => fs.flatMap((f) => [...(f.type === 'end_user' ? [text('end_user_field_nested', { collection, field: `${path}${f.key}` })] : []), ...nested(f.fields ?? [], `${path}${f.key}.`)]);
  return fields.flatMap((f) => nested(f.fields ?? [], `${f.key}.`));
}

/** 人から cascade でたどれる深さの上限（エンドユーザーへの参照のフィールドの cascade のコレクションを1とする） */
export const MAX_CASCADE_DEPTH = 4;

/** anonymize で空にできない項目の種類（本文・まとまり・結び付き） */
const UNCLEARABLE = new Set(['rich_text', 'object', 'end_user', 'reference']);

const isRequired = (f: Parsed): boolean => f.required !== undefined && f.required !== false;

/** 指す先が消えたときの扱いのコレクションの中の誤り（必須の項目の clear・anonymize、anonymize の項目。まとまりの中の参照も同じ規則、anonymize の項目は最上位） */
function onDeleteProblems(collection: string, fields: readonly Parsed[]): string[] {
  const walk = (fs: readonly Parsed[], path: string): string[] =>
    fs.flatMap((f) => {
      const field = `${path}${f.key}`;
      const inner = walk(f.fields ?? [], `${field}.`);
      if (f.type !== 'end_user' && f.type !== 'reference') return inner;
      const problems = [
        ...(isRequired(f) && (f.on_delete === 'clear' || f.on_delete === 'anonymize') ? [text('on_delete_required', { collection, field, on_delete: f.on_delete })] : []),
        ...((f.min_items ?? 0) > 0 && (f.on_delete === 'clear' || f.on_delete === 'anonymize') ? [text('on_delete_min_items', { collection, field, on_delete: f.on_delete })] : []),
        ...(f.anonymize && f.on_delete !== 'anonymize' ? [text('anonymize_without_on_delete', { collection, field })] : []),
        ...(f.anonymize ?? []).flatMap((k) => {
          const g = fields.find((x) => x.key === k);
          if (!g) return [text('anonymize_field_missing', { collection, field, target: k })];
          if (UNCLEARABLE.has(g.type) || g.computed) return [text('anonymize_field_unclearable', { collection, field, target: k, type: g.type })];
          return isRequired(g) ? [text('anonymize_field_required', { collection, field, target: k })] : [];
        }),
      ];
      return [...problems, ...inner];
    });
  return walk(fields, '');
}

/** 検査の前の定義のコレクション（cascade の計算と restrict の検査の形） */
type ParsedCollection = { id: string; slug: string; fields: Parsed[] };

/** cascade の循環、人からの深さ、参照の cascade でたどるコレクションの本人のエンドユーザーへの参照のフィールドの誤り */
function cascadeProblems(collections: readonly ParsedCollection[]): string[] {
  const holders = (to: string) => collections.filter((collection) => cascadeTargetsOf(collection).includes(to));
  const cycleFrom = (start: string): string[] | null => {
    const walk = (id: string, path: readonly string[]): string[] | null => {
      for (const h of holders(id)) {
        if (h.id === start) return [...path, h.id];
        if (path.includes(h.id)) continue;
        const found = walk(h.id, [...path, h.id]);
        if (found) return found;
      }
      return null;
    };
    return walk(start, [start]);
  };
  const cyclic = new Set<string>();
  const problems: string[] = [];
  for (const collection of collections) {
    const found = cyclic.has(collection.id) ? null : cycleFrom(collection.id);
    if (!found) continue;
    found.forEach((id) => cyclic.add(id));
    problems.push(text('cascade_cycle', { cycle: found.map((id) => collections.find((c) => c.id === id)?.slug ?? id).join(' → ') }));
  }
  if (problems.length) return problems;
  const depth = cascadeDepths(collections);
  const tooDeep = [...depth].filter(([, d]) => d > MAX_CASCADE_DEPTH).map(([id, d]) => text('cascade_too_deep', { collection: collections.find((c) => c.id === id)?.slug ?? id, depth: d, max: MAX_CASCADE_DEPTH }));
  const self = collections
    .filter((collection) => cascadeTargetsOf(collection).some((to) => depth.has(to)))
    .flatMap((collection) => collection.fields.filter((f) => f.type === 'end_user' && f.self).map((f) => text('cascade_self_end_user', { collection: collection.slug, field: f.key })));
  return [...tooDeep, ...self];
}

/** restrict の検査の項目の形（コレクションの項目と検査の前の定義の両方） */
type LinkShape = Readonly<{ key: string; type: string; to?: string; on_delete?: string; fields?: readonly LinkShape[] }>;

/** 人から cascade でたどれるコレクションを restrict で指す参照の項目の誤り（undeclared は宣言のない参照も拒む） */
function restrictProblems(collections: readonly (CascadeCollection & Readonly<{ slug: string; fields: readonly LinkShape[] }>)[], undeclared: boolean): string[] {
  const reachable = cascadeDepths(collections);
  const slugOf = (id: string) => collections.find((c) => c.id === id)?.slug ?? id;
  const walk = (slug: string, fields: readonly LinkShape[], path: string): string[] =>
    fields.flatMap((f) => {
      if (f.type === 'object') return walk(slug, f.fields ?? [], `${path}${f.key}.`);
      if (f.type !== 'reference' || !f.to || !reachable.has(f.to)) return [];
      if (f.on_delete === 'restrict') return [text('restrict_reachable', { collection: slug, field: `${path}${f.key}`, to: slugOf(f.to) })];
      if (undeclared && f.on_delete === undefined) return [text('on_delete_undeclared_reference', { collection: slug, field: `${path}${f.key}`, to: slugOf(f.to) })];
      return [];
    });
  return collections.flatMap((t) => walk(t.slug, t.fields, ''));
}

/** 非公開のコレクションの宣言の誤り（配信に関わる宣言と同時に付けない） */
function privateProblems(t: { id: string; slug: string; format?: string; publication?: boolean; pages?: unknown[]; entitlement?: string }): string[] {
  const collection = t.slug;
  return [
    ...(t.format === 'object' ? [text('private_object', { collection })] : []),
    ...(t.publication ? [text('private_publication', { collection })] : []),
    ...(t.pages?.length ? [text('private_pages', { collection })] : []),
    ...(t.entitlement !== undefined ? [text('private_entitlement', { collection })] : []),
  ];
}

/** 本文の項目が使用する部品の名前（まとまりの中も、key は項目の key） */
const richTextComponents = (fields: readonly Parsed[]): { key: string; name: string }[] =>
  fields.flatMap((f) => (f.type === 'rich_text' ? ((f as Parsed & { profile: { components: string[] } }).profile.components.map((name) => ({ key: f.key, name }))) : richTextComponents(f.fields ?? [])));

/** 本文の項目の本文の設定（まとまりの中も、key は項目の key） */
const richTextProfiles = (fields: readonly Parsed[]): { key: string; profile: Record<string, unknown> }[] =>
  fields.flatMap((f) => (f.type === 'rich_text' ? [{ key: f.key, profile: (f as Parsed & { profile: Record<string, unknown> }).profile }] : richTextProfiles(f.fields ?? [])));

/** 項目ごとに持つ名前のついた装飾の一覧（旧い形、今はスキーマの text_styles に1つ） */
const fieldStylesOf = (profile: Record<string, unknown>): unknown[] | undefined => {
  const styles = isRecord(profile.text_style) ? profile.text_style.styles : undefined;
  return Array.isArray(styles) ? styles : undefined;
};

/** 参照の項目の参照先（まとまりの中も） */
const referenceTargets = (fields: readonly Parsed[]): string[] => referenceFields(fields).map((f) => f.to!);

/** 参照の項目（まとまりの中も） */
const referenceFields = (fields: readonly Parsed[]): Parsed[] => fields.flatMap((f) => (f.type === 'reference' ? [f] : referenceFields(f.fields ?? [])));

const formDef = z.strictObject({
  submitter: z.enum(FORM_SUBMITTERS),
  bot_challenge: z.boolean().optional(),
  create_end_user: z.boolean().optional(),
  confirm_email: z.boolean().optional(),
  fields: z
    .array(
      z.strictObject({
        key: fieldKey,
        required_when: z.strictObject({ key: fieldKey, in: z.array(z.string().min(1)).min(1) }).optional(),
        hosts: z.strictObject({ site: z.boolean().optional(), exact: z.array(z.string()).optional(), subdomains_of: z.array(z.string()).optional() }).optional(),
      }),
    )
    .min(1),
  handled: z.strictObject({ field: fieldKey, done: z.array(z.string().min(1)).min(1), retention_days: z.number().int().positive().max(RETENTION_DAYS_MAX).optional() }).optional(),
});

const contentType = z
  .object({
    id: z.string().refine((v) => isUuidShape(v), text('collection_id_invalid')),
    slug: key,
    label: z.string().min(1),
    description: z.string().optional(),
    format: z.enum(['list', 'object']).optional(),
    publication: z.boolean().optional(),
    // 旧い名前は黙って捨てずに拒む（捨てると公開の管理のないコレクションになり、下書きが公開される）
    publishing: z.never({ message: text('publishing_renamed') }).optional(),
    fields: z.array(field),
    pages: z.array(page).optional(),
    counts: z.array(z.object({ key: fieldKey, from: z.string().min(1), field: fieldKey })).optional(),
    og: z.string().startsWith('/', text('og_path_slash')).optional(),
    label_template: z.string().min(1).max(LABEL_TEMPLATE_MAX_CHARS).optional(),
    slug_mode: z.enum(SLUG_MODES).optional(),
    auto_slug: z.strictObject({ length: z.number().int().min(AUTO_SLUG_LENGTH_MIN).max(AUTO_SLUG_LENGTH_MAX), chars: z.enum(AUTO_SLUG_CHARS) }).optional(),
    title_field: fieldKey.optional(),
    image_field: fieldKey.optional(),
    entitlement: fieldKey.optional(),
    // 旧い名前は黙って捨てずに拒む（捨てると要る権利のないコレクションになり、配信の _meta.requires が消えてエンドユーザーの出し分けが外れる）
    grant: z.never({ message: text('grant_renamed') }).optional(),
    private: z.boolean().optional(),
    unique: z.array(z.object({ key: fieldKey, fields: z.array(fieldKey), exact: z.boolean().optional() })).optional(),
    self_ops: z.array(z.enum(SELF_OPS)).optional(),
    form: formDef.optional(),
    retention_days: z.number().int().positive().max(RETENTION_DAYS_MAX).optional(),
    publish_checks: z.array(z.string().min(1)).optional(),
    freeze: z.object({ retention_years: z.number().int().min(1).max(FREEZE_RETENTION_YEARS_MAX) }).optional(),
    kind: z.enum(DECLARED_COLLECTION_KINDS).optional(),
    time: fieldKey.optional(),
    dimensions: z.array(fieldKey).optional(),
    subject: fieldKey.optional(),
    source: z.string().refine((v) => isUuidShape(v), text('collection_id_invalid')).optional(),
    bucket: z.enum(AGGREGATE_BUCKETS).optional(),
    measures: z.array(z.object({ field: fieldKey, op: z.enum(AGGREGATE_OPS) })).optional(),
  })
  .refine((t) => new Set(t.fields.map((f) => (f as { key: string }).key)).size === t.fields.length, { message: text('duplicate_field_key') })
  .refine((t) => conditionsValid(t.fields as Parsed[]), { message: text('condition_invalid') })
  .refine((t) => (t.pages ?? []).every((p) => conditionValid(p.when, t.fields as Parsed[])), { message: text('page_condition_invalid') })
  .superRefine((t, ctx) => {
    const fields = t.fields as Parsed[];
    const asCollection = t as unknown as Collection;
    for (const k of nestedRules(fields)) ctx.addIssue({ code: 'custom', message: text('nested_rule', { collection: t.slug, field: k }) });
    for (const m of titleFieldProblems(t.slug, t.title_field, t.fields as FieldDef[])) ctx.addIssue({ code: 'custom', message: m, path: ['title_field'] });
    for (const m of imageFieldProblems(t.slug, t.image_field, t.fields as FieldDef[])) ctx.addIssue({ code: 'custom', message: m, path: ['image_field'] });
    for (const m of labelTemplateProblems(t.slug, t.label_template, t.fields as FieldDef[])) ctx.addIssue({ code: 'custom', message: m, path: ['label_template'] });
    const problems = [
      ...computedProblems(t.slug, fields),
      ...audienceProblems(t.slug, fields, t.entitlement),
      ...derivedAudienceProblems({ ...t, fields }),
      ...endUserFieldProblems(t.slug, fields),
      ...integrityProblems(asCollection),
      ...freezeProblems(asCollection),
      ...transitionProblems(asCollection),
      ...onDeleteProblems(t.slug, fields),
      ...selfOpsProblems(asCollection),
      ...selfWritableProblems(asCollection),
      ...formProblems(asCollection),
      ...kindProblems(asCollection),
      ...indexProblems(asCollection),
    ];
    for (const m of problems) ctx.addIssue({ code: 'custom', message: m });
    for (const n of missingCapabilities({ collections: [asCollection] })) ctx.addIssue({ code: 'custom', message: text('capability_required', { collection: t.slug, declaration: n.declaration, capability: n.capability }), path: [n.declaration] });
    if (t.private) for (const m of privateProblems(t)) ctx.addIssue({ code: 'custom', message: m, path: ['private'] });
  });

const collectionSchemaShape = z
  .object({
    components: declaredComponentsSchema.optional(),
    text_styles: z
      .array(z.object({ name: z.string().min(1), label: z.string().min(1) }).strict())
      .superRefine((styles, ctx) => {
        for (const [i, s] of styles.entries()) if (styles.findIndex((x) => x.name === s.name) !== i) ctx.addIssue({ code: 'custom', message: text('text_style_duplicate', { name: s.name }) });
      })
      .optional(),
    collections: z
      .array(contentType)
      .refine((ts) => new Set(ts.map((t) => t.id)).size === ts.length, { message: text('duplicate_collection_id') })
      .refine((ts) => new Set(ts.map((t) => t.slug)).size === ts.length, { message: text('duplicate_collection_slug') })
      .superRefine((ts, ctx) => {
        const ids = new Set(ts.map((t) => t.id));
        // 画面は差し込みの値をそのまま出すので、コレクションとフィールドは表示名で渡す
        for (const t of ts) for (const f of referenceFields(t.fields as Parsed[])) if (!ids.has(f.to!)) ctx.addIssue({ code: 'custom', message: text('reference_target_missing', { collection: t.label, field: f.label }) });
        // files のコレクションへの参照はフィールドの種類 file（accept で種類を絞る）だけ
        for (const t of ts) if (t.source !== undefined && !ids.has(t.source)) ctx.addIssue({ code: 'custom', message: text('source_target_missing', { collection: t.label }) });
        for (const t of ts) for (const to of referenceTargets(t.fields as Parsed[])) if (to === FILES_COLLECTION_ID) ctx.addIssue({ code: 'custom', message: text('reference_to_files', { collection: t.slug }) });
        for (const t of ts) {
          const keys = new Set(t.fields.map((f) => (f as Parsed).key));
          for (const c of t.counts ?? []) {
            const from = ts.find((x) => x.id === c.from);
            const ref = from && (from.fields as Parsed[]).find((f) => f.key === c.field);
            if (ref?.type !== 'reference' || ref.to !== t.id) ctx.addIssue({ code: 'custom', message: text('count_reference_mismatch', { collection: t.slug, key: c.key, fromCollection: from?.slug ?? c.from, field: c.field }) });
            if (keys.has(c.key)) ctx.addIssue({ code: 'custom', message: text('count_key_duplicate', { collection: t.slug, key: c.key }) });
          }
        }
        const parsed = ts.map((t) => ({ id: t.id, slug: t.slug, fields: t.fields as Parsed[] }));
        for (const m of crossCollectionAudienceProblems(ts.map((t) => ({ id: t.id, slug: t.slug, fields: t.fields as Parsed[], counts: t.counts })))) ctx.addIssue({ code: 'custom', message: m });
        const cascade = cascadeProblems(parsed);
        for (const m of cascade) ctx.addIssue({ code: 'custom', message: m });
        if (!cascade.length) for (const m of restrictProblems(parsed, false)) ctx.addIssue({ code: 'custom', message: m });
      }),
  })
  .superRefine((m, ctx) => {
    const known = new Set([...CORE_COMPONENTS.map((c) => c.name), ...(m.components ?? []).map((c) => c.name)]);
    for (const t of m.collections) for (const { key, name } of richTextComponents(t.fields as Parsed[])) if (!known.has(name)) ctx.addIssue({ code: 'custom', message: text('component_unknown', { collection: t.slug, field: key, name }) });
    for (const t of m.collections) for (const { key, profile } of richTextProfiles(t.fields as Parsed[])) if (fieldStylesOf(profile)) ctx.addIssue({ code: 'custom', message: text('field_text_styles', { collection: t.slug, field: key }) });
  });

/**
 * 宣言の必須の誤り（スキーマの保存の経路だけ、schema は保存する parseSchema の結果、prev は今の版）
 * - 足したか変えたエンドユーザーへの参照のフィールドの on_delete の宣言なし（今のスキーマと同じ宣言なしは通す。on_delete のない旧い保存を読めるよう、
 *   parseSchema では拒まない）
 * - 足したか変えたオブジェクト形式のコレクションのエンドユーザーへの参照のフィールド（版の履歴を人の削除で扱えないため。今のスキーマにあるものは人の削除を止める）
 *   コレクションの形式 format を変えたコレクションのエンドユーザーへの参照のフィールドは変えたとみなす
 * - 人から cascade でたどれるコレクションを指す、on_delete の宣言のない参照の項目
 */
export function undeclaredDeleteProblems(schema: CollectionSchema, prev: CollectionSchema): string[] {
  const unchanged = (collection: Collection, f: FieldDef) => {
    const was = prev.collections.find((p) => p.id === collection.id);
    const before = was?.fields.find((g) => g.key === f.key);
    return before !== undefined && (was!.format ?? 'list') === (collection.format ?? 'list') && JSON.stringify(before) === JSON.stringify(f);
  };
  const changed = schema.collections.flatMap((t) => t.fields.filter((f) => f.type === 'end_user' && !unchanged(t, f)).map((f) => ({ t, f })));
  const endUser = changed.filter(({ f }) => f.type === 'end_user' && f.on_delete === undefined).map(({ t, f }) => text('end_user_on_delete_undeclared', { collection: t.slug, field: f.key }));
  const object = changed.filter(({ t }) => t.format === 'object').map(({ t, f }) => text('end_user_in_object_collection', { collection: t.slug, field: f.key }));
  return [...endUser, ...object, ...restrictProblems(schema.collections, true)];
}

/**
 * 保持の日数の宣言の必須の誤り（スキーマの保存の経路だけ、#683の5）
 * - 人の操作 self_ops を足すか変える保存に retention_days を求める
 * - 本人のエンドユーザーへの参照のフィールドを持つコレクションの全部に広げるのは、画面で日数を入れられるマイルストーン（#712の P4）。それまでは画面で作るアンケートの保存を止めない
 */
export function retentionProblems(schema: CollectionSchema, prev: CollectionSchema): string[] {
  return schema.collections.flatMap((t) => {
    if (!t.self_ops?.length || t.retention_days !== undefined) return [];
    const was = prev.collections.find((p) => p.id === t.id);
    return sameJson(was?.self_ops ?? [], t.self_ops) ? [] : [text('retention_days_undeclared', { collection: t.slug })];
  });
}

/** コレクションの一覧として読めるか（コレクションごとに id・スラッグと項目の配列） */
const readable = (json: unknown): json is CollectionSchema =>
  isRecord(json) && Array.isArray(json.collections) && json.collections.every((t) => isRecord(t) && typeof t.id === 'string' && typeof t.slug === 'string' && Array.isArray(t.fields) && t.fields.every(isRecord));

/** まとまりの中も項目のレコードの配列か（保存の入力の形） */
const fieldsReadable = (fields: readonly unknown[]): boolean => fields.every((f) => isRecord(f) && (f.type !== 'object' || (Array.isArray(f.fields) && fieldsReadable(f.fields))));

/**
 * 保存した版とファイルの読み込み（寛容: 旧い語を今の名前にした値をそのまま返し、規則で拒まない、既定を書き込まない）
 * - コレクションの一覧として読めない値だけ例外（壊れた版）
 * - 見える範囲などの読み替えは audienceOf と resolvedSchema（保存の形には書き戻さない）
 */
export function parseSchema(json: unknown): CollectionSchema {
  if (!readable(json)) throw new Error('schema_unreadable');
  return withProjectTextStyles(withCreateTransitions(withoutOwners(json)));
}

/** 項目ごとの装飾の一覧（旧い形）をスキーマの text_styles に移し、項目は使えるか（true）だけに（同じ名前は先に出たものを残す） */
export function withProjectTextStyles(schema: CollectionSchema): CollectionSchema {
  const lifted = [...(schema.text_styles ?? [])];
  let found = false;
  const liftFields = (fields: readonly Parsed[]): Parsed[] =>
    fields.map((f) => {
      if (f.type !== 'rich_text') return Array.isArray(f.fields) ? { ...f, fields: liftFields(f.fields) } : f;
      const profile = (f as Parsed & { profile: Record<string, unknown> }).profile;
      const styles = fieldStylesOf(profile);
      if (!styles) return f;
      found = true;
      for (const s of styles) if (isRecord(s) && typeof s.name === 'string' && typeof s.label === 'string' && !lifted.some((x) => x.name === s.name)) lifted.push({ name: s.name, label: s.label });
      return { ...f, profile: { ...profile, text_style: { ...(profile.text_style as Record<string, unknown>), styles: true } } };
    });
  const collections = schema.collections.map((t) => ({ ...t, fields: liftFields(t.fields as unknown as Parsed[]) as unknown as FieldDef[] }));
  return found ? { ...schema, collections, text_styles: lifted } : schema;
}

/** 保存の検査の問題（path はコレクションの id と項目の key をドットで連結、message は問題の英語の既定の文か zod の文） */
export type SaveIssue = Readonly<{ path: string; message: string }>;

/** zod の issue の path をコレクションの id と項目の key に（配列の位置は名前に） */
function pathOf(path: readonly PropertyKey[], schema: CollectionSchema): string {
  const out: string[] = [];
  let at: unknown = schema;
  for (const k of path) {
    at = isRecord(at) || Array.isArray(at) ? (at as Record<PropertyKey, unknown>)[k as never] : undefined;
    const name = typeof k === 'number' && isRecord(at) ? (typeof at.id === 'string' && 'fields' in at ? (typeof at.slug === 'string' ? at.slug : at.id) : typeof at.key === 'string' ? at.key : String(k)) : String(k);
    if (k !== 'collections' && k !== 'fields') out.push(name);
  }
  return out.join('.');
}

/** 規則の問題（読み替えた定義に全部の規則を当てる、差を見ない: コードの定義とテンプレートの検査にも使う） */
export function ruleIssues(schema: CollectionSchema): SaveIssue[] {
  const result = collectionSchemaShape.safeParse(resolvedSchema(schema));
  return result.success ? [] : result.error.issues.map((i) => ({ path: pathOf(i.path, schema), message: i.message }));
}

/** 足すか変える項目（top は最上位、path はまとまりの中をドットで連結、added は今の版のコレクションにない path） */
type ChangedField = Readonly<{ collection: Collection; field: FieldDef; path: string; top: boolean; added: boolean }>;

/** まとまりの中の項目の path（今の版のコレクション、key をドットで連結） */
const nestedPaths = (fields: readonly FieldDef[], prefix: string): string[] =>
  fields.flatMap((f) => (f.type === 'object' && Array.isArray(f.fields) ? f.fields.flatMap((c) => [`${prefix}${f.key}.${c.key}`, ...nestedPaths([c], `${prefix}${f.key}.`)]) : []));

/**
 * 足すか変える項目（項目の JSON で比べる、
 * コレクションの属性と項目の索引の宣言の変化では変えたとみなさない: 読みが広がる変更は audience-widened の確認とレジストリ、索引は見える範囲に関わらない）
 * - 最上位の足す・変える項目と、個人の情報を持つコレクションではまとまりの中に足す項目も（まとまりの中は外側を継ぐため、足した項目に明示を求める）
 */
const withoutIndex = ({ index: _index, ...rest }: FieldDef): Omit<FieldDef, 'index'> => rest;

function changedFields(prev: CollectionSchema, next: CollectionSchema): ChangedField[] {
  return next.collections.flatMap((t) => {
    const p = prev.collections.find((x) => x.id === t.id);
    const before = new Set(p ? nestedPaths(p.fields, '') : []);
    const inner = (fields: readonly FieldDef[], prefix: string): ChangedField[] =>
      fields.flatMap((f) => (f.type === 'object' && Array.isArray(f.fields) ? f.fields.flatMap((c) => {
        const path = `${prefix}${f.key}.${c.key}`;
        return [...(before.has(path) ? [] : [{ collection: t, field: c, path, top: false, added: true }]), ...inner([c], `${prefix}${f.key}.`)];
      }) : []));
    return t.fields.flatMap((f) => {
      const saved = p?.fields.find((g) => g.key === f.key);
      const top = saved && sameJson(withoutIndex(saved), withoutIndex(f)) ? [] : [{ collection: t, field: f, path: f.key, top: true, added: saved === undefined }];
      return [...top, ...(isPiiCollection(t) ? inner([f], '') : [])];
    });
  });
}

/**
 * 足す・変える項目の見える範囲の明示の問題
 * - 不正な値: どの入力も拒む
 * - 足す・変える最上位の項目: 明示を求める
 * - 個人の情報を持つコレクション（isPiiCollection）: まとまりの中の足す項目にも明示を求める
 */
function audienceIssues(changed: readonly ChangedField[]): SaveIssue[] {
  return changed.flatMap(({ collection, field, path: at, top, added }) => {
    const path = `${collection.slug}.${at}`;
    if (field.audience !== undefined && !isAudience(field.audience)) return [{ path, message: text('audience_invalid', { collection: collection.slug, field: at }) }];
    if (field.audience !== undefined) return [];
    if (top) return [{ path, message: text('audience_undeclared', { collection: collection.slug, field: at }) }];
    if (added && isPiiCollection(collection)) return [{ path, message: text('audience_undeclared_personal', { collection: collection.slug, field: at }) }];
    return [];
  });
}

/** 問題の照合の鍵 */
const issueKey = (i: SaveIssue): string => `${i.path}|${i.message}`;

/** 保存の検査の結果（stored は保存する入力の形） */
export type SaveCheck = Readonly<{ ok: true; stored: CollectionSchema }> | Readonly<{ ok: false; issues: readonly SaveIssue[] }>;

/**
 * スキーマの保存の検査（すべての保存の経路が通る、prev は今の版の読み込んだ形）
 * - 入力は旧い語を今の名前にした形のまま保存する（既定を書き込まない）。規則は audienceOf で読み替えた形に当てる
 * - 規則の問題: 今の版にもある問題は止めない（変えていない項目には形だけ、無関係の変更で既存の保存を止めない）
 * - 見える範囲: 足す・変える最上位の項目に明示を求める（audienceIssues）
 * - エンドユーザーへの参照のフィールドの on_delete とたどれるコレクションの参照の宣言: undeclaredDeleteProblems
 * - newFieldId: id のない新しいフィールドの内部の id の払い出し（UUID v7）
 * - restoring: ゴミ箱から戻すコレクション（削除のときの定義、コレクションの中の差はなし）
 * - 表示名とサムネイルのフィールド: 今の版にない新しいコレクションで title_field・image_field がなければ、推測（withDisplayFields）を書いて保存する
 * - 禁止の変更・確認の変更は changes.ts の diffSchema（呼び出し元が過去の版と合わせて求める）
 */
export function validateSchemaForSave(prev: CollectionSchema, input: unknown, { newFieldId, restoring }: Readonly<{ newFieldId: NewFieldId; restoring?: Collection }>): SaveCheck {
  if (!readable(input) || !input.collections.every((collection) => fieldsReadable(collection.fields))) return { ok: false, issues: [{ path: '', message: text('schema_unreadable_input') }] };
  const stored = withNewDisplayFields(prev, withFieldIds(restoring ? { ...prev, collections: [...prev.collections, restoring] } : prev, input, newFieldId));
  const ids = fieldIdProblems(stored).map((p) => ({ path: p.path, message: text(p.code) }));
  if (ids.length) return { ok: false, issues: ids };
  // 規則の検査は内部の id を除いた形で比べる（id を振っただけの保存を変更として数えない）
  const issues = ruleIssuesForSave(withoutFieldIds(prev), withoutFieldIds(input), restoring && withoutFieldIds({ collections: [restoring] }).collections[0]);
  return issues.length ? { ok: false, issues } : { ok: true, stored };
}

/**
 * 今の版にない新しいコレクションに、表示名とサムネイルのフィールドの推測を書いた定義（推測は定義の時だけ。表示は title_field・image_field だけを読む）
 * - 定義の時: スキーマの保存、最初の版の記録、版のない環境のコードの定義の読み込み
 */
export function withNewDisplayFields(prev: Pick<CollectionSchema, 'collections'>, next: CollectionSchema): CollectionSchema {
  const known = new Set(prev.collections.map((c) => c.id));
  return { ...next, collections: next.collections.map((c) => (known.has(c.id) ? c : withDisplayFields(c))) };
}

function ruleIssuesForSave(prev: CollectionSchema, stored: CollectionSchema, restoring: Collection | undefined): SaveIssue[] {
  // ゴミ箱から戻すコレクション: コレクションの中だけの問題（path がコレクションの id で始まる問題）は削除のときの定義との差なしとして止めない
  // 参照先・cascade・被参照の件数などのコレクションをまたぐ問題（path が空）は、今のスキーマとの間に足した辺とみなして止める
  const base = restoring ? { ...prev, collections: [...prev.collections, restoring] } : prev;
  const own = restoring ? ruleIssues({ collections: [restoring] }).filter((i) => i.path === restoring.slug || i.path.startsWith(`${restoring.slug}.`)) : [];
  const existing = new Set([...ruleIssues(prev), ...own].map(issueKey));
  const rules = ruleIssues(stored).filter((i) => !existing.has(issueKey(i)));
  const declared = audienceIssues(changedFields(base, stored));
  const deletion = [...undeclaredDeleteProblems(stored, base), ...retentionProblems(stored, base), ...unavailableKindProblems(stored.collections)].map((message) => ({ path: '', message }));
  return [...declared, ...rules, ...deletion];
}
