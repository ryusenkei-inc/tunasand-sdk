import { endUserFieldsOf, isStoredCollection, titleFieldOf, type Collection, type EndUserField, type FieldDef } from './collection.ts';
import { uniqueDefsOf } from './integrity.ts';
import { kindOf } from './kinds.ts';

/** 1件だけを指す一意のエンドユーザーへの参照のフィールド（組がほかの項目を含むものは除く） */
export const personFieldOf = (collection: Collection): EndUserField | undefined =>
  endUserFieldsOf(collection).find((f) => f.unique && uniqueDefsOf(collection).some((d) => d.key === f.key && d.fields.length === 1));

/** プロフィールのコレクションになれるか（保存するコレクションで集計でなく、1人に1件の参照と表示名のフィールドを持つ） */
export const isProfileCollection = (collection: Collection): boolean =>
  isStoredCollection(collection) && kindOf(collection) !== 'aggregate' && personFieldOf(collection) !== undefined && titleFieldOf(collection) !== null;

/** 姓名のフィールドの決まった key（人の属性のコレクションの姓、名、セイ、メイ） */
export const PERSON_NAME_KEYS = { familyName: 'family_name', givenName: 'given_name', familyNameKana: 'family_name_kana', givenNameKana: 'given_name_kana' } as const;

/** 姓名の部分にできる項目（入力する複数でない文字の項目） */
const personNamePart = (f: FieldDef | undefined): FieldDef | null => (f && f.type === 'text' && !f.multiple && !f.computed && !f.managed ? f : null);

/** 人の名前の項目（姓と名は決まった key の項目、なければ null。題は表示名のフィールド） */
export type PersonNameFields = Readonly<{ title: FieldDef | null; familyName: FieldDef | null; givenName: FieldDef | null }>;

/** コレクションの人の名前の項目 */
export const personNameFieldsOf = (collection: Collection): PersonNameFields => {
  const part = (key: string) => personNamePart(collection.fields.find((f) => f.key === key));
  return { title: titleFieldOf(collection), familyName: part(PERSON_NAME_KEYS.familyName), givenName: part(PERSON_NAME_KEYS.givenName) };
};

/** 名前の項目（姓、名、題） */
export const nameFieldsOf = ({ familyName, givenName, title }: PersonNameFields): FieldDef[] => [familyName, givenName, title].filter((f): f is FieldDef => f !== null);

/** 人の名前（姓と名の項目を「{姓} {名}」でつなぎ、どちらも空なら題。usable は使ってよい項目。名前がなければ null） */
export function personNameOf(names: PersonNameFields, values: Readonly<Record<string, unknown>>, usable: (f: FieldDef) => boolean = () => true): string | null {
  const text = (f: FieldDef | null): string => {
    const v = f && usable(f) ? values[f.key] : undefined;
    return typeof v === 'string' ? v.trim() : '';
  };
  const full = [text(names.familyName), text(names.givenName)].filter((part) => part !== '').join(' ');
  return full || text(names.title) || null;
}
