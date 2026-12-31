import type { CollectionSchema, Collection, FieldDef } from '../internal/schemaDocument.ts';
import type { EntitledField, FieldsOf, FieldValue, ItemOf, ItemSystemValues, UndeliveredField } from './values.ts';

/* 配信 API の項目の選択と参照の展開（クエリ fields）の型: 選択から応答の1件の型を導く
   文法: サーバーの配信の fields と同じ（選択した key だけを返す、展開は深さ1）
   型: スキーマを TypeScript の定数（as const）で持つときだけ絞り込み、参照先のコレクションは M（コンテンツスキーマ）から引く
   - M なし: 展開した参照の値は _id・_slug と unknown の値の組 */

type PublicField<T extends Collection> = Exclude<FieldsOf<T>, UndeliveredField>;
type KeyOf<T extends Collection> = PublicField<T>['key'];
type RefField<T extends Collection> = Extract<PublicField<T>, { type: 'reference' }>;

/** fields に書ける1つの指定（項目の key・システムの値・*、参照の項目は `key.sub` か `key.*`） */
export type FieldPath<T extends Collection = Collection> = keyof ItemSystemValues | '*' | KeyOf<T> | `${RefField<T>['key']}.${string}`;

/** 選択に含む最上位の key（`key.sub` は key） */
type Head<P> = P extends `${infer K}.${string}` ? K : P;

/** 参照の項目 K の展開の指定（`K.sub` の sub） */
type SubOf<P, K extends string> = P extends `${K}.${infer S}` ? S : never;

/** 参照先のコレクション（M がなければ汎用のコレクション） */
type TargetOf<F extends FieldDef, M> = M extends CollectionSchema ? (F extends { to: infer To } ? Extract<M['collections'][number], { id: To }> : never) : never;

/** 展開した参照先の1件（_id・_slug と選択した項目、* はすべての項目） */
type Expanded<To, S> = [To] extends [never]
  ? Readonly<{ _id: string; _slug: string } & Record<string, unknown>>
  : To extends Collection
    ? Readonly<{ _id: string; _slug: string } & ('*' extends S ? Omit<ItemOf<To>, keyof ItemSystemValues> : Pick<ItemOf<To>, Extract<S, keyof ItemOf<To>>>)>
    : never;

/** 選択した1つの項目の値（展開する参照は参照先の1件、単数は null を含み、複数は配列） */
type SelectedValue<F extends FieldDef, P, M> = [SubOf<P, F['key']>] extends [never] ? FieldValue<F> : F extends { multiple: true } ? readonly Expanded<TargetOf<F, M>, SubOf<P, F['key']>>[] : Expanded<TargetOf<F, M>, SubOf<P, F['key']>> | null;

/**
 * fields の選択から導く1件の型
 * - T: コレクションの宣言、P: fields の配列の要素（`as const` の配列の `[number]`）、M: 参照先のコレクションを引くコンテンツスキーマ
 */
export type Selected<T extends Collection, P extends string, M = never> = Readonly<
  ('*' extends P ? ItemSystemValues : Pick<ItemSystemValues, Extract<P, keyof ItemSystemValues>>) & {
    [F in Exclude<PublicField<T>, EntitledField> as F['key'] extends Head<P> ? F['key'] : '*' extends P ? F['key'] : never]: SelectedValue<F, P, M>;
  } & {
    [F in Extract<PublicField<T>, EntitledField> as F['key'] extends Head<P> ? F['key'] : '*' extends P ? F['key'] : never]?: SelectedValue<F, P, M>;
  }
>;
