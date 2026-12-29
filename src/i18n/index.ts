import { createTranslator as createIntlTranslator } from 'use-intl/core';
import type * as Gen from '../gen/app/types.gen.ts';
import type { Immutable } from '../internal/immutable.ts';

/* 表示の文言の表とキーでの取り出し（画面・アプリが共有する形）
   文言の表: アプリごとの labels/<言語>.ts に as const で置く入れ子のオブジェクト。基準の言語は ja、ほかの言語は Catalog<typeof ja> で同じ形
   - グループに satisfies を付けるときは `as const satisfies`（satisfies だけでは文言が string に広がり、差し込みの型を失う）
   文言: ICU MessageFormat の文字列（関数を置かない。JSON にでき、翻訳のサービスにそのまま出せる）
   - 差し込み: {name}（アプリの manifest の messages と同じ形）、数は {n, number}
   - 複数形: {count, plural, one {# item} other {# items}}（ja は other だけ）
   - 選択: {kind, select, a {…} other {…}}
   - 記号の < > { } を文字として書くときは '<' のように ' で囲む（読めない文言は例外にならずキーが返る。表のテストで invalidMessages にかける）
   キー: 入れ子をドットでつないだ文字列（'production.close'）。無いキーと差し込みの名前の不足は型の誤り
   書式の実装: use-intl（このパッケージの型と関数だけを公開の契約にし、差し替えても使う側は変わらない）
   言語の選び方: chooseLocale の1か所（今は ja 固定） */

/** 扱う言語（足すときはここと各アプリの labels/<言語>.ts。en は API・MCP の既定の文） */
export const LOCALES = ['ja', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
/** 基準の言語（文言の表の形の元で、ほかの言語に無い文言の代わり） */
export const BASE_LOCALE: Locale = 'ja';

/** 文言の表（入れ子のグループ、値は ICU MessageFormat の文字列） */
export type Messages = { readonly [key: string]: string | Messages };

/** 文言の表の形（基準の言語の表 M から、値を任意の文字列にしたもの。ほかの言語の表の型） */
export type Catalog<M> = { readonly [K in keyof M]: M[K] extends string ? string : Catalog<M[K]> };

/** 文言の表のキー（入れ子をドットでつなぐ） */
export type MessageKey<M> = { [K in keyof M & string]: M[K] extends string ? K : `${K}.${MessageKey<M[K]>}` }[keyof M & string];

/** キーの文言 */
export type MessageAt<M, K extends string> = K extends `${infer H}.${infer R}` ? (H extends keyof M ? MessageAt<M[H], R> : never) : K extends keyof M ? M[K] : never;

type Trim<S extends string> = S extends ` ${infer R}` ? Trim<R> : S extends `${infer R} ` ? Trim<R> : S;
/** 数を受ける差し込みの種類 */
type NumericKind = 'number' | 'plural' | 'selectordinal';
/** 文言の中の差し込み（名前と種類の組）。文字ごとに読み、{ の後が名前（文の中）か選択肢の文（差し込みの選択肢の中）かを積んだ文脈で分ける。'…' の中は文字 */
type ArgsIn<S extends string, Ctx extends readonly ('m' | 'a')[] = ['m'], Acc = never> = S extends `'${'{' | '}'}${string}'${infer R}`
  ? ArgsIn<R, Ctx, Acc>
  : S extends `{${infer R}`
    ? Ctx extends ['m', ...unknown[]]
      ? R extends `${infer Head}}${infer Rest}`
        ? Head extends `${infer Name},${infer Kind},${string}`
          ? ArgsIn<R extends `${string},${string},${infer After}` ? After : never, ['a', ...Ctx], Acc | [Trim<Name>, Trim<Kind>]>
          : Head extends `${infer Name},${infer Kind}`
            ? ArgsIn<Rest, Ctx, Acc | [Trim<Name>, Trim<Kind>]>
            : ArgsIn<Rest, Ctx, Acc | [Trim<Head>, 'text']>
        : Acc
      : ArgsIn<R, ['m', ...Ctx], Acc>
    : S extends `}${infer R}`
      ? ArgsIn<R, Ctx extends [unknown, ...infer Up extends ('m' | 'a')[]] ? Up : Ctx, Acc>
      : S extends `${string}${infer R}`
        ? ArgsIn<R, Ctx, Acc>
        : Acc;
/** 差し込みの値 */
export type ParamValue = Immutable<Gen.ParamValue>;
/** 文言の差し込みの値の形（数の種類は number） */
export type ParamsOf<S> = S extends string ? { readonly [A in ArgsIn<S> as A extends [infer N extends string, unknown] ? N : never]: A extends [string, NumericKind] ? number : ParamValue } : never;
type UnionToIntersection<U> = (U extends unknown ? (u: U) => void : never) extends (i: infer I) => void ? I : never;
/** 文言の差し込みの値の形（キーが複数の文言の和のときは、どれかが使う差し込みを全部求める） */
type AllParamsOf<S> = UnionToIntersection<ParamsOf<S>>;
/** 取り出しの引数（差し込みがなければ省く） */
export type ParamsArg<S> = keyof AllParamsOf<S> extends never ? [] : [params: { readonly [N in keyof AllParamsOf<S>]: AllParamsOf<S>[N] }];

/** キーで文言を取り出す関数（has は実行時に組んだキーが表にあるか。通知の種類など、表の外の値も来るとき） */
export type Translate<M> = (<K extends MessageKey<M>>(key: K, ...params: ParamsArg<MessageAt<M, K>>) => string) & { has: <S extends string>(key: S) => key is S & MessageKey<M> };

/** 使う言語（ブラウザの言語やアカウントの設定から選ぶ関数。今は ja 固定） */
export function chooseLocale(_preferred?: readonly string[]): Locale {
  return BASE_LOCALE;
}

/** 基準の表に言語の表を重ねる（言語の表に無い文言は基準の表） */
function overlay(base: Messages, over: Messages | undefined): Messages {
  if (!over) return base;
  return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, typeof v === 'string' ? (typeof over[k] === 'string' ? over[k] : v) : overlay(v, over[k] as Messages | undefined)]));
}

/** 文言の表からキーで取り出す関数（catalogs は言語ごとの表、ja は必須。アプリの起動のときに1回作る） */
export function createTranslator<M extends Messages>(catalogs: Readonly<{ ja: M } & Partial<Record<Locale, Catalog<M>>>>, locale: Locale = chooseLocale()): Translate<M> {
  const messages = overlay(catalogs.ja, catalogs[locale] as Messages | undefined);
  const has = (key: string) => typeof key.split('.').reduce<Messages | string | undefined>((node, part) => (typeof node === 'object' ? node[part] : undefined), messages) === 'string';
  return Object.assign(translatorOf(messages, locale), { has }) as unknown as Translate<M>;
}

/** コレクションを外した取り出しの関数（書式は use-intl） */
type RawTranslate = (key: string, params?: Readonly<Record<string, ParamValue>>) => string;
const translatorOf = (messages: Messages, locale: Locale): RawTranslate => createIntlTranslator({ locale, messages: messages as never }) as unknown as RawTranslate;

/** 文言を1つ書式にする（表を持たない文言、エラーの既定の文言など） */
export function formatMessage(message: string, params: Readonly<Record<string, ParamValue>> = {}, locale: Locale = chooseLocale()): string {
  return translatorOf({ m: message }, locale)('m', params);
}

export { type Problem, problemFactory, problemMessage, problemText } from './problems.ts';
