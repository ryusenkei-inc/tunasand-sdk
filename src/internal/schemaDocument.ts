import type * as Gen from '../gen/app/types.gen.ts';
import type * as Api from '../gen/workspace/types.gen.ts';
import type { Immutable } from './immutable.ts';
import { isUuid } from './wire.ts';

/* プロジェクトのスキーマの文書の型（文書から生成した型の読み取り専用）。スキーマから決まる事実は get_schema の resolved_collections */

export type CollectionSchema = Immutable<Gen.CollectionSchema>;
export type Collection = Immutable<Gen.Collection>;
export type FieldDef = Immutable<Gen.FieldDef>;
export type SelectOption = Immutable<Gen.SelectOption>;
export type FormDef = Immutable<Gen.FormDef>;
export type FormFieldDef = Immutable<Gen.FormFieldDef>;
export type FormSubmitter = Immutable<Gen.FormSubmitter>;
export type PageDef = Immutable<Gen.PageDef>;
export type PageRecord = Immutable<Gen.PageRecord>;
export type ResolvedCollection = Immutable<Api.ResolvedCollection>;
export type ResolvedField = Immutable<Api.ResolvedField>;

/** コレクション（UUID の形なら id、ほかはスラッグで引く。なければ undefined） */
export const collectionByRef = (schema: CollectionSchema, ref: string): Collection | undefined => schema.collections.find(isUuid(ref) ? (c) => c.id === ref : (c) => c.slug === ref);

/** 最上位の項目（UUID の形なら内部の id、ほかは key で引く。なければ undefined） */
export const fieldByRef = (collection: Collection, ref: string): FieldDef | undefined => collection.fields.find(isUuid(ref) ? (f) => f.id === ref : (f) => f.key === ref);
