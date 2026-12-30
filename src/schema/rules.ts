import type { CollectionSchema, FieldCondition, FieldDerive } from './collection.ts';
import { schemaProblemText as text } from './problems.ts';

type Values = Readonly<Record<string, unknown>>;

/* スキーマの宣言からフィールドの宣言
   宣言: 決まる値 derive・条件 when・限定の選択肢 restricted・アプリが書く値 app_written（derive と同じく auto で、入力と一覧の列の対象外）
   - 対象: コレクションの最上位の項目
   用途: アプリの宣言と同じ経路で適用（サーバーの保存の前・ワークスペースの入力の補正と欄の表示・MCP の候補）
   まとまりの中の項目: 対象外（条件 when は値の検査 checkFields が適用、derive・fixed_by は parseSchema が拒否） */

/** スキーマから作成したフィールドの宣言（type・key の項目に対する規則） */
export type SchemaRule = Readonly<{
  collection: string;
  key: string;
  auto?: boolean;
  derive?: FieldDerive;
  when?: FieldCondition;
  restricted?: Readonly<{ values: readonly string[]; message: string }>;
}>;

/** スキーマの宣言から作成したフィールドの宣言（宣言のない項目は含まない） */
export function schemaRulesOf(schema: CollectionSchema): SchemaRule[] {
  return schema.collections.flatMap((t) =>
    t.fields.flatMap((f): SchemaRule[] => {
      const derive = f.type === 'select' ? f.derive : undefined;
      const restricted = f.type === 'select' ? f.options.filter((o) => o.restricted).map((o) => o.value) : [];
      if (!derive && !f.when && !restricted.length && !f.app_written) return [];
      return [
        {
          collection: t.id,
          key: f.key,
          ...((derive || f.app_written) && { auto: true }),
          ...(derive && { derive }),
          ...(f.when && { when: f.when }),
          ...(restricted.length && { restricted: { values: restricted, message: text('option_restricted', { field: f.label }) } }),
        },
      ];
    }),
  );
}

const rulesFor = (rules: readonly SchemaRule[], collection: string) => rules.filter((r) => r.collection === collection);

/** 表示の条件に合わない項目の key */
export const hiddenFieldsOf = (rules: readonly SchemaRule[], collection: string, values: Values): ReadonlySet<string> =>
  new Set(rulesFor(rules, collection).filter((r) => r.when && !r.when.in.includes(String(values[r.when.key] ?? ''))).map((r) => r.key));

/** 値をアプリが決定する項目の key */
export const autoFieldsOf = (rules: readonly SchemaRule[], collection: string): ReadonlySet<string> => new Set(rulesFor(rules, collection).filter((r) => r.auto).map((r) => r.key));

/** 規則を適用した値（決まる値を設定し、表示の条件に合わない項目は空に） */
export function applyFieldRules<V extends Values>(rules: readonly SchemaRule[], collection: string, values: V): V {
  const next: Record<string, unknown> = { ...values };
  for (const r of rulesFor(rules, collection)) if (r.derive) next[r.key] = r.derive.map[String(next[r.derive.from] ?? '')] ?? r.derive.otherwise;
  for (const key of hiddenFieldsOf(rules, collection, next)) next[key] = Array.isArray(next[key]) ? [] : null;
  return next as V;
}

/** 選択できない選択肢の値（項目の key ごと、公開が可のアカウントでは空、AI の候補は publisher を false で判定） */
export function restrictedChoicesOf(rules: readonly SchemaRule[], collection: string, publisher: boolean): Readonly<Record<string, readonly string[]>> {
  if (publisher) return {};
  const out: Record<string, string[]> = {};
  for (const r of rulesFor(rules, collection)) if (r.restricted) (out[r.key] ??= []).push(...r.restricted.values);
  return out;
}

/** 選択できない選択肢を選択した値の問題（path は項目の key） */
export const restrictedProblemsOf = (rules: readonly SchemaRule[], collection: string, values: Values, publisher: boolean): Readonly<{ path: string; message: string }>[] =>
  publisher ? [] : rulesFor(rules, collection).flatMap((r) => (r.restricted?.values.includes(String(values[r.key] ?? '')) ? [{ path: r.key, message: r.restricted.message }] : []));
