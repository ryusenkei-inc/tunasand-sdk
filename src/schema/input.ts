import { valueText } from './problems.ts';
import { blockSchemaOf, type DeclaredComponent, resolveProfile } from '../rich-text/index.ts';
import { z } from 'zod';
import { isRecord } from './guards.ts';
import type { FieldDef, SchemaDeclarations } from './collection.ts';
import { isCalendarDate, parseInstant } from '../datetime/index.ts';
import { CALENDAR_DATE_PATTERN } from '../datetime/instants.ts';
import { fileValueOf } from './file.ts';
import { isEmailText, isUrlText, phoneE164Of } from './contact.ts';
import { DECIMAL_PATTERN, decimalOf, scaledOf } from './decimal.ts';
import { CURRENCY_CODES, isMoney } from '../money/index.ts';

/* 項目の定義から入力の検査を作成: API の zod と MCP のツールの JSON Schema
   値の形の検査: すべてのコレクションの項目で fieldZod だけ
   - checkFields（check.ts）: 条件・必須・未定・重複を判定し、値の形は fieldZod に委譲
   必須: 保存の時点で検査（提出の必須は stage が submit のときだけ）、任意の項目は空の値を受け付け
   任意の空の値: 文字は既定の ''、真偽は既定の false、複数の値は既定の []、ほかは null・''・省略
   本文: 標準のブロックを項目の本文の設定 profile で検査（rich-text の blockSchemaOf）
   ファイル: 実体の参照 { id } だけを残す
   日時: 時差つきの日時（RFC 3339）を UTC の時点に変換（toDateTime はプロジェクトの時計の解釈で、省くと厳密な解釈）
   文字の前後の空白: 必須の項目だけ除去して空を判定、任意の項目は送られた値のまま
   条件 when のある項目: zod は同じ階層の値を見ないため任意として作成し、必須は checkFields が検査、MCP の説明に条件を添える */

/** 検査の時点（保存か提出、提出は保存の必須も含む） */
type Stage = 'save' | 'submit';

/** 値の検査の設定（toDateTime は日時の変換で、プロジェクトのタイムゾーンを持つ側が指定、declared はスキーマで宣言した本文の部品と装飾） */
export type ValueOptions = Readonly<{ toDateTime?: (value: string) => string | null; declared?: SchemaDeclarations }>;

/** MCP のツールで入力する1項目の JSON Schema */
type JsonSchema = Readonly<Record<string, unknown>>;

const isNeeded = (f: FieldDef, stage: Stage) => f.required === 'save' || (f.required === 'submit' && stage === 'submit');

/** 未入力（undefined）と形の誤りで異なるメッセージの zod の error */
const errorOf = (missing: string, wrong: string) => ({ error: (iss: { input?: unknown }) => (iss.input === undefined ? missing : wrong) });

const fileRef = (f: FieldDef, missing: string) =>
  z.unknown().transform((v, ctx) => {
    const read = fileValueOf(v);
    if (read.kind === 'ref') return { id: read.id };
    ctx.addIssue({ code: 'custom', message: v === undefined ? missing : valueText('value_shape', f) });
    return z.NEVER;
  });

/** 形式の正規表現に全体が一致するか（不正な正規表現は検査しない、保存の前に parseSchema が検査） */
function matches(pattern: string, text: string): boolean {
  try {
    return new RegExp(`^(?:${pattern})$`, 'u').test(text);
  } catch {
    return true;
  }
}

/** 文字の字数と形式（空の文字は下限と形式を検査しない） */
function textRules<T extends z.ZodString>(f: Extract<FieldDef, { type: 'text' | 'long_text' }>, s: T) {
  const capped = f.max_length ? s.max(f.max_length, valueText('value_max_length', f, { max: f.max_length })) : s;
  const floored = f.min_length ? capped.refine((v) => !v || v.length >= f.min_length!, valueText('value_min_length', f, { min: f.min_length })) : capped;
  return f.pattern ? floored.refine((v) => !v || matches(f.pattern!, v), valueText('value_pattern', f)) : floored;
}

/** 選択肢の値の検査（未入力と選択肢にない値でメッセージが異なる） */
const optionZod = (f: Extract<FieldDef, { type: 'select' | 'status' }>, missing: string, allowEmpty = false) =>
  // 空の値は union でなく選択肢に含める（union は選択肢にない値の理由が汎用のメッセージになるため）
  z.enum([...(allowEmpty ? [''] : []), ...f.options.map((o) => o.value)] as [string, ...string[]], errorOf(missing, valueText('value_not_option', f)));

/** 参照の ID の検査 */
const idZod = (f: FieldDef, missing: string) => z.string(errorOf(missing, valueText('value_id', f))).min(1, missing);

/** 複数の値で1つ分を検査 */
function itemZod(f: FieldDef, stage: Stage, missing: string, options: ValueOptions): z.ZodType {
  switch (f.type) {
    case 'text':
    case 'long_text':
      return textRules(f, z.string(errorOf(missing, valueText('value_text', f))));
    case 'select':
    case 'status':
      return optionZod(f, missing);
    case 'reference':
    case 'channel':
    case 'account':
    case 'label':
    case 'segment':
      return z.string(errorOf(missing, valueText('value_id', f))).min(1, valueText('value_id', f));
    case 'file':
      return fileRef(f, missing);
    case 'object':
      return zodOf(f.fields, stage, options);
    default:
      throw new Error('field_not_multiple');
  }
}

/** 日時の検査（時差つきの日時を UTC の時点に変換、空の文字はそのまま） */
function dateTimeZod(f: FieldDef, needed: boolean, missing: string, options: ValueOptions): z.ZodType {
  const format = valueText('value_datetime', f);
  const text = z.string(errorOf(missing, format));
  const base = needed ? text.trim().min(1, missing) : text;
  const toDateTime = options.toDateTime ?? parseInstant;
  const checked = base.transform((v, ctx) => (!v ? v : toDateTime(v) || (ctx.addIssue({ code: 'custom', message: format }), z.NEVER)));
  return needed ? checked : checked.nullish();
}

/** 1項目の定義から入力の検査を作成（stage が save なら提出の必須は任意、options は日時の変換） */
export function fieldZod(field: FieldDef, stage: Stage, options: ValueOptions = {}): z.ZodType {
  const missing = valueText('value_missing', field);
  const needed = isNeeded(field, stage) && !field.when;
  if ('multiple' in field && field.multiple) {
    const item = itemZod(field, stage, missing, options);
    const { min_items: minItems, max_items: maxItems } = field as { min_items?: number; max_items?: number };
    const counted = <T extends z.ZodArray>(a: T) => {
      const withMax = maxItems !== undefined ? a.max(maxItems, valueText('value_max_items', field, { max: maxItems })) : a;
      return minItems ? withMax.refine((v) => !v.length || v.length >= minItems, valueText('value_min_items', field, { min: minItems })) : withMax;
    };
    const list = z.array(item, errorOf(missing, valueText('value_shape', field)));
    return needed ? counted(list.min(1, missing)) : counted(list).default([]);
  }
  switch (field.type) {
    case 'text':
    case 'long_text': {
      const value = z.string(errorOf(missing, valueText('value_text', field)));
      return needed ? textRules(field, value.trim().min(1, missing)) : textRules(field, value).default('');
    }
    case 'number': {
      const base = z.number(errorOf(missing, valueText('value_number', field)));
      const ranged = field.min !== undefined ? base.min(field.min, valueText('value_min', field, { min: field.min })) : base;
      const num = field.max !== undefined ? ranged.max(field.max, valueText('value_max', field, { max: field.max })) : ranged;
      return needed ? num : num.nullish();
    }
    case 'decimal': {
      // 同じ数を1つの文字列にそろえる（"1.5" と "1.50" を一意の組と変更の判定で同じにする）
      const shape = valueText('value_decimal', field, { scale: field.scale });
      const value = z.string(errorOf(missing, shape)).transform((v, ctx) => {
        const scaled = scaledOf(v, field.scale);
        return scaled === null ? (ctx.addIssue({ code: 'custom', message: shape }), z.NEVER) : decimalOf(scaled, field.scale);
      });
      return needed ? value : value.nullish();
    }
    case 'money': {
      // キーの順と余分なキーを除いた1つの形にそろえる（一意の組と変更の判定で同じ額を同じにする）
      const shape = valueText('value_money', field);
      const value = z.unknown().transform((v, ctx) => {
        if (v === undefined) return (ctx.addIssue({ code: 'custom', message: missing }), z.NEVER);
        if (!isMoney(v)) return (ctx.addIssue({ code: 'custom', message: shape }), z.NEVER);
        if (v.amount < 0 && !field.signed) return (ctx.addIssue({ code: 'custom', message: valueText('value_money_negative', field) }), z.NEVER);
        return { amount: v.amount || 0, currency: v.currency };
      });
      return needed ? value : value.nullish();
    }
    case 'boolean': {
      const flag = z.boolean(errorOf(missing, valueText('value_boolean', field)));
      return needed ? flag : flag.default(false);
    }
    case 'date': {
      const format = valueText('value_date', field);
      const day = z.string(errorOf(missing, format)).refine(isCalendarDate, format);
      return needed ? day : day.nullish().or(z.literal(''));
    }
    case 'datetime':
      return dateTimeZod(field, needed, missing, options);
    case 'email': {
      const email = z.string(errorOf(missing, valueText('value_text', field))).trim().toLowerCase();
      const checked = (s: typeof email) => s.refine((v) => !v || isEmailText(v), valueText('value_email', field));
      return needed ? checked(email.min(1, missing)) : checked(email).nullish();
    }
    case 'phone': {
      const phone = z.string(errorOf(missing, valueText('value_text', field))).trim();
      const e164 = (needed ? phone.min(1, missing) : phone).transform((v, ctx) => (!v ? v : (phoneE164Of(v, field.region) ?? (ctx.addIssue({ code: 'custom', message: valueText('value_phone', field) }), z.NEVER))));
      return needed ? e164 : e164.nullish();
    }
    case 'url': {
      const url = z.string(errorOf(missing, valueText('value_text', field))).trim();
      const checked = (s: typeof url) => s.refine((v) => !v || isUrlText(v, field.schemes), valueText('value_url', field));
      return needed ? checked(url.min(1, missing)) : checked(url).nullish();
    }
    case 'select':
    case 'status':
      return needed ? optionZod(field, missing) : optionZod(field, missing, true).nullish();
    case 'reference':
    case 'end_user':
    case 'channel':
    case 'account':
    case 'label':
    case 'segment':
      return needed ? idZod(field, missing) : z.string(errorOf(missing, valueText('value_id', field))).nullish();
    case 'file':
      return needed ? fileRef(field, missing) : fileRef(field, missing).nullish();
    case 'object': {
      const group = z.object(zodOf(field.fields, stage, options).shape, errorOf(missing, valueText('value_shape', field)));
      return needed ? group : group.nullish();
    }
    case 'rich_text': {
      const blocks = z.array(blockSchemaOf(resolveProfile(field.profile, options.declared?.text_styles), fileRef(field, missing), options.declared?.components), errorOf(missing, valueText('value_shape', field)));
      return needed ? blocks.min(1, missing) : blocks.default([]);
    }
  }
}

/** 項目の一覧から入力の検査を作成（key ごとに fieldZod を持つ object） */
export const zodOf = (fields: readonly FieldDef[], stage: Stage, options: ValueOptions = {}): z.ZodObject<Record<string, z.ZodType>> =>
  z.object(Object.fromEntries(fields.map((f) => [f.key, fieldZod(f, stage, options)])));

/**
 * 値を保存の形に整形（すべての格納先で共通、まとまりの中も）
 * - 日時: `ISO 8601` の UTC（options の toDateTime）、本文: 注の記法の変換と未知のキーの除去、ファイル: { id } だけ
 * - 形の誤りのある値: そのまま（checkFields が検出）
 * - 定義にないキー・項目を定義しないまとまり: そのまま
 */
export function normalizeValues(fields: readonly FieldDef[], values: Readonly<Record<string, unknown>>, options: ValueOptions): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values).map(([key, v]) => {
      const f = fields.find((x) => x.key === key);
      if (!f || v === null || v === undefined) return [key, v];
      if (f.type === 'object') {
        if (!f.fields.length) return [key, v];
        const row = (r: unknown) => (isRecord(r) ? normalizeValues(f.fields, r, options) : r);
        return [key, Array.isArray(v) ? v.map(row) : row(v)];
      }
      const parsed = fieldZod({ ...f, required: false }, 'save', options).safeParse(v);
      return [key, parsed.success ? parsed.data : v];
    }),
  );
}

/** 説明に添える必須の時点（保存の必須は添えない） */
const requirementNote = (f: FieldDef) => (f.required === 'submit' ? ' (required on submit)' : f.required === 'page' ? ' (required to publish the page)' : f.required ? '' : ' (optional)');

/** 説明に添える条件（同じ階層の項目の key と値） */
const conditionNote = (f: FieldDef) => (f.when ? ` (when ${f.when.key} is ${f.when.in.join(', ')})` : '');

/** 複数の値の1つ分か、単数の値の JSON Schema（説明なし） */
function valueSchemaOf(f: FieldDef): JsonSchema {
  switch (f.type) {
    case 'text':
    case 'long_text':
      return { type: 'string', ...(f.max_length && { maxLength: f.max_length }) };
    case 'number':
      return { type: 'number' };
    case 'decimal':
      return { type: 'string', pattern: DECIMAL_PATTERN };
    case 'money':
      return { type: 'object', properties: { amount: { type: 'integer', ...(!f.signed && { minimum: 0 }), description: 'amount in the currency minor unit (JPY 9800 is 9800, USD 98.50 is 9850)' }, currency: { type: 'string', enum: [...CURRENCY_CODES] } }, required: ['amount', 'currency'], additionalProperties: false };
    case 'boolean':
      return { type: 'boolean' };
    case 'email':
      return { type: 'string', format: 'email' };
    case 'phone':
      return { type: 'string' };
    case 'url':
      return { type: 'string', format: 'uri' };
    case 'date':
      return { type: 'string', pattern: CALENDAR_DATE_PATTERN };
    case 'datetime':
      return { type: 'string' };
    case 'select':
    case 'status':
      return { type: 'string', enum: f.options.map((o) => o.value) };
    case 'reference':
    case 'end_user':
    case 'channel':
    case 'account':
    case 'label':
    case 'segment':
      return { type: 'string' };
    case 'file':
      return { type: 'object', properties: { id: { type: 'string', minLength: 1, description: 'file ID' } }, required: ['id'], additionalProperties: false };
    case 'object':
      return { type: 'object', properties: Object.fromEntries(f.fields.map((c) => [c.key, jsonSchemaOf(c)])), required: f.fields.filter((c) => c.required === 'save' && !c.when).map((c) => c.key), additionalProperties: false };
    case 'rich_text':
      return { type: 'array', items: { type: 'object' } };
  }
}

/** 説明の名前（ID を持つ項目は指す先を添える） */
function idNameOf(field: FieldDef): string {
  if (field.type === 'reference' || field.type === 'end_user') return `${field.label} (ID)`;
  if (field.type === 'channel') return `${field.label} (channel ID${field.kind ? ` of kind ${field.kind}` : ''}${field.capability ? ` with capability ${field.capability}` : ''})`;
  if (field.type === 'account' || field.type === 'label' || field.type === 'segment') return `${field.label} (${field.type} ID)`;
  return field.label;
}

/** 項目の定義から MCP のツールで入力する JSON Schema を作成（説明は表示名・説明・必須の時点、参照は ID の文字列） */
export function jsonSchemaOf(field: FieldDef): JsonSchema {
  const name = idNameOf(field);
  const description = `${field.description ? `${name}: ${field.description}` : name}${conditionNote(field)}${requirementNote(field)}`;
  const value = valueSchemaOf(field);
  return 'multiple' in field && field.multiple ? { type: 'array', items: value, description } : { ...value, description };
}
