import { richTextProblemText as text, componentText, guideText } from './problems.ts';
import { z } from 'zod';
import { type ComponentDef, RESERVED_BLOCK_NAMES, RESERVED_INLINE_NAMES } from './components.ts';
import { coreComponentOf } from './library.ts';

/* 導入先が宣言する本文の部品: 名前・表示名・説明・ブロックかインライン・引数の形（JSON Schema の部分集合）
   格納先: コンテンツスキーマの最上位の components（設定の移入でコレクションと一緒に適用）、本文の項目は profile.components に名前を並べて使用
   描画: 導入先のサイト（配信はブロック { type: 'component', name, props }、インライン { component, props, text }）
   検査: 宣言の形だけ（必須・型・選択肢）、参照する ID の存在などの値の正しさは導入先の外部関数
   インライン: 引数は文字列と選択肢だけ（インラインの部品の props は文字列の対応表）、本文の文字は text
   Markdown の記法: ブロックは `:::Name` と JSON のコードブロック1つ、インラインは `:Name[文字]{key="値"}` */

/** 引数の型 */
export type PropType = 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';

/** 1つの引数の形（title はワークスペースの項目名、enum は文字列の選択肢、items は配列の要素、properties・required はオブジェクトの中） */
export type PropSchema = Readonly<{
  type: PropType;
  title?: string;
  description?: string;
  enum?: readonly string[];
  items?: PropSchema;
  properties?: Readonly<Record<string, PropSchema>>;
  required?: readonly string[];
}>;

/** 引数の全体の形（最上位はオブジェクト） */
export type PropsSchema = Readonly<{ type: 'object'; properties: Readonly<Record<string, PropSchema>>; required?: readonly string[] }>;

/** 導入先が宣言する部品（label はワークスペースの表示名、inline の省略はブロック） */
export type DeclaredComponent = Readonly<{ name: string; label: string; description?: string; inline?: boolean; props: PropsSchema }>;

const NAME = /^[A-Za-z][A-Za-z0-9-]*$/;
const KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

const propSchema: z.ZodType<PropSchema> = z.lazy(() =>
  z
    .object({
      type: z.enum(['string', 'number', 'integer', 'boolean', 'array', 'object']),
      title: z.string().min(1).optional(),
      description: z.string().optional(),
      enum: z.array(z.string().min(1)).min(1).optional(),
      items: propSchema.optional(),
      properties: z.record(z.string().regex(KEY, text('prop_key_format')), propSchema).optional(),
      required: z.array(z.string()).optional(),
    })
    .strict()
    .superRefine((p, ctx) => {
      if (p.enum && p.type !== 'string') ctx.addIssue({ code: 'custom', message: text('prop_enum_string'), path: ['enum'] });
      if ((p.type === 'array') !== (p.items !== undefined)) ctx.addIssue({ code: 'custom', message: text('prop_items'), path: ['items'] });
      if ((p.properties || p.required) && p.type !== 'object') ctx.addIssue({ code: 'custom', message: text('prop_properties_object'), path: ['properties'] });
      for (const key of p.required ?? []) if (!p.properties?.[key]) ctx.addIssue({ code: 'custom', message: text('prop_required_missing', { key }), path: ['required'] });
    }),
);

const declaredComponent = z
  .object({
    name: z.string().regex(NAME, text('component_name_format')),
    label: z.string().min(1, text('component_label_missing')),
    description: z.string().optional(),
    inline: z.boolean().optional(),
    props: z.object({ type: z.literal('object'), properties: z.record(z.string().regex(KEY, text('prop_key_format')), propSchema), required: z.array(z.string()).optional() }).strict(),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (coreComponentOf(d.name) || RESERVED_BLOCK_NAMES.has(d.name) || RESERVED_INLINE_NAMES.has(d.name)) ctx.addIssue({ code: 'custom', message: text('component_name_reserved', { name: d.name }), path: ['name'] });
    for (const key of d.props.required ?? []) if (!d.props.properties[key]) ctx.addIssue({ code: 'custom', message: text('prop_required_missing', { key }), path: ['props', 'required'] });
    if (d.inline) for (const [key, p] of Object.entries(d.props.properties)) if (p.type !== 'string') ctx.addIssue({ code: 'custom', message: text('inline_prop_string', { key }), path: ['props', 'properties', key] });
  });

/** 宣言の一覧の検査（名前の重複も拒否） */
export const declaredComponentsSchema: z.ZodType<readonly DeclaredComponent[]> = z.array(declaredComponent).superRefine((list, ctx) => {
  const seen = new Set<string>();
  list.forEach((d, i) => {
    if (seen.has(d.name)) ctx.addIssue({ code: 'custom', message: text('component_name_duplicate', { name: d.name }), path: [i, 'name'] });
    seen.add(d.name);
  });
});

/** 1つの引数の検査（label はメッセージの項目名） */
function propZod(p: PropSchema, label: string): z.ZodType {
  const wrong = { error: (iss: { input?: unknown }) => (iss.input === undefined ? text('prop_missing', { label }) : text('prop_shape', { label })) };
  switch (p.type) {
    case 'string':
      return p.enum ? z.enum(p.enum as [string, ...string[]], wrong) : z.string(wrong);
    case 'number':
      return z.number(wrong);
    case 'integer':
      return z.number(wrong).int(text('prop_integer', { label }));
    case 'boolean':
      return z.boolean(wrong);
    case 'array':
      return z.array(propZod(p.items!, label), wrong);
    case 'object':
      return objectZod(p.properties ?? {}, p.required ?? [], wrong);
  }
}

/** オブジェクトの引数の検査（必須でない引数は省略可、宣言にない引数は除去） */
const objectZod = (properties: Readonly<Record<string, PropSchema>>, required: readonly string[], error: Parameters<typeof z.object>[1]) =>
  z.object(Object.fromEntries(Object.entries(properties).map(([key, p]) => [key, required.includes(key) ? propZod(p, p.title ?? key) : propZod(p, p.title ?? key).optional()])), error);

const propsCache = new WeakMap<DeclaredComponent, z.ZodType>();

/** 宣言した部品の引数の検査（宣言ごとに作成を再利用） */
export function declaredPropsZod(d: DeclaredComponent): z.ZodType {
  let schema = propsCache.get(d);
  if (!schema) propsCache.set(d, (schema = objectZod(d.props.properties, d.props.required ?? [], { error: () => text('component_props_shape', { label: d.label }) })));
  return schema;
}

/** 説明の例の値（選択肢は最初の値） */
const sampleOf = (p: PropSchema): unknown =>
  ({ string: p.enum?.[0] ?? '…', number: 0, integer: 0, boolean: false, array: [], object: Object.fromEntries(Object.entries(p.properties ?? {}).map(([k, c]) => [k, sampleOf(c)])) })[p.type];

/** 書き手と AI への説明の例（必須の引数だけ） */
function exampleOf(d: DeclaredComponent): string {
  const required = Object.entries(d.props.properties).filter(([key]) => d.props.required?.includes(key));
  if (d.inline) return `:${d.name}[${componentText('declaredInlineText')}]${required.length ? `{${required.map(([k, p]) => `${k}="${String(sampleOf(p))}"`).join(' ')}}` : ''}`;
  return `:::${d.name}\n\`\`\`json\n${JSON.stringify(Object.fromEntries(required.map(([k, p]) => [k, sampleOf(p)])))}\n\`\`\`\n:::`;
}

/** 引数の説明（名前・型・必須・選択肢） */
const propsLine = (d: DeclaredComponent): string =>
  Object.entries(d.props.properties)
    .map(([key, p]) => `${key}${d.props.required?.includes(key) ? componentText('declaredRequired') : ''}: ${p.enum ? p.enum.join('|') : p.type}${p.title ? ` ${p.title}` : ''}`)
    .join(guideText('listSeparator'));

/** 宣言から Markdown の変換と説明に使用する部品の定義（記法は既定の JSON） */
export const declaredDefOf = (d: DeclaredComponent): ComponentDef<never> => {
  const props = propsLine(d);
  return { name: d.name, inline: d.inline ?? false, description: [d.label, d.description, props && componentText('declaredProps', { props })].filter(Boolean).join(componentText('declaredJoin')), example: exampleOf(d) };
};
