import type { Record as DeliveredRecord } from '../gen/workspace/types.gen.ts';
import type { Collection, FieldDef } from '../internal/schemaDocument.ts';
import type { DeliveredFile } from './media.ts';
import type { Body } from './richTextHtml.ts';
import type { Money } from '@tunasand/spec/tax';

/* 配信 API の値の型: 項目の種類ごとの値と、コレクションの宣言から導く1件の値
   値の形: サーバーが保存の時にスキーマで検査済み、値のない項目は null
   ファイル: 参照は実体 DeliveredFile に解決済み（見つからない実体は null）
   コレクションの宣言から導く型: スキーマを TypeScript の定数（as const）で持つときだけ項目の key と選択肢の値まで絞り込み、JSON の宣言では文字列の key の値
   システムの値: Tunasand がレコードに付ける_で始まる値（作成・更新の日時、公開の管理があるコレクションの公開日時、
   エンドユーザーの出し分けの宣言があるコレクションの要る権利。項目の key は英字で始まるため衝突なし）
   アクセス権の項目（audience が entitled）: 鍵の操作 read_entitled を持つ鍵の応答にだけあるため省略可 */

/** 配信 API の1件の値（_id・_slug・項目の key・システムの値） */
export type Item = Readonly<Record<string, unknown>>;

/** 参照の値（参照先のレコードの _id と _slug、突き合わせは _id で） */
export type RecordRef = Readonly<{ _id: string; _slug: string }>;

/** 項目の1つ分の値（複数の値を持つ項目は FieldValue が配列に、query.ts の絞り込みの値と共通） */
export type SingleValue<F extends FieldDef> = F extends { type: 'text' | 'long_text' | 'email' | 'phone' | 'url' | 'decimal' | 'channel' | 'account' | 'label' | 'segment' }
  ? string
  : F extends { type: 'number' }
    ? number
    : F extends { type: 'money' }
    ? Money
    : F extends { type: 'boolean' }
      ? boolean
      : F extends { type: 'date' }
        ? string
        : F extends { type: 'datetime' }
          ? string
          : F extends { type: 'select' | 'status'; options: readonly (infer O extends { value: string })[] }
            ? O['value']
            : F extends { type: 'reference' }
              ? RecordRef
              : F extends { type: 'file' }
                ? DeliveredFile | null
                : F extends { type: 'rich_text' }
                  ? Body
                  : F extends { type: 'object'; fields: readonly (infer G extends FieldDef)[] }
                    ? GroupValue<G>
                    : unknown;

/** まとまりの値（中の項目の key ごと） */
type GroupValue<G extends FieldDef> = { readonly [K in G as K['key']]: FieldValue<K> };

/**
 * 項目の値（種類ごと: 文字は string、日付は YYYY-MM-DD、日時は `ISO 8601` の UTC、参照は参照先の { _id, _slug }、ファイルは実体、本文は標準のブロック）
 * - multiple の項目: 値の配列
 * - 値なし: null
 */
export type FieldValue<F extends FieldDef> = (F extends { multiple: true } ? readonly SingleValue<F>[] : SingleValue<F>) | null;

/** コレクションの項目 */
export type FieldsOf<T extends Collection> = T['fields'][number];

/** アクセス権の項目の宣言 */
export type EntitledField = { audience: 'entitled' };

/** 配信しない項目の宣言（本人とスタッフ） */
export type UndeliveredField = { audience: 'self' | 'none' };

/**
 * 1件のシステムの値（作成・更新の日時、公開日時は公開の管理があるコレクションだけで未公開は null、日時は `ISO 8601` の UTC）
 * - _requires: エンドユーザーの出し分けの宣言があるコレクションだけ。エンドユーザーだけの項目を見るのに要る権利の対象のレコードの _id で、空は有効な権利を1つでも持つ人
 * - _state、_changes、_path、_public_path: サーバーがスキーマから決めた公開の状態、下書きの有無、ページのパス、公開のパス（文書のレコードの型）
 */
export type ItemSystemValues = Readonly<{ _id: string; _slug: string; _created_at: string; _updated_at: string; _published_at?: string | null; _requires?: readonly string[] } & Pick<DeliveredRecord, '_state' | '_changes' | '_path' | '_public_path'>>;

/** コレクションの宣言から導く1件の値（システムの値と項目の key ごとの値） */
export type ItemOf<T extends Collection> = Readonly<
  ItemSystemValues & { [F in Exclude<FieldsOf<T>, EntitledField> as F['key']]: FieldValue<F> } & { [F in Extract<FieldsOf<T>, EntitledField> as F['key']]?: FieldValue<F> }
>;
