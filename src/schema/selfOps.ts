import { schemaProblemText as text } from './problems.ts';
import { uniqueDefsOf } from './integrity.ts';
import { formFieldKeysOf, formOwnerOf } from './forms.ts';
import { audienceOf, declaredAudienceOf, isSequenceField, isSingleton, isSurveyShape, END_USER_FIELD_TYPE, type Collection, type FieldDef, type EndUserField, type SelfOp } from './collection.ts';

/* 人の操作の宣言の読み替え（#712、#683の4）: コレクションが受ける人の操作と、本人が書ける項目を決める唯一の関数
   本人の確認の方法 proof: id_token は Tunasand が ID トークンで確認した本人（フォームの受付）、site はサイトが自分で確認して名乗った本人、
   token は Tunasand が ID トークンから発行したエンドユーザーのトークン（site と id_token の両方の操作を受ける）
   本人のエンドユーザーへの参照のフィールド: 本人の印 self のエンドユーザーへの参照のフィールド。宣言のないアンケートの形のコレクションの宣言のないエンドユーザーへの参照のフィールドも本人
   （audience.ts の読み替えと同じ）
   受ける操作
   - サイトの名乗り（site）: コレクションの宣言 self_ops（read_self・create_self・update_self・delete_self）
     宣言の条件（selfOpsProblems）を満たすときだけ
   - ID トークンの本人（id_token）: 送信者が end_user のフォーム（forms.ts）の submit だけ
   - 宣言は操作を分ける: サイトの作成は create_self で、エンドポイントの submit と同じ同意で満たさない
   本人が書ける項目（書き込みの種類 write ごと）
   - 宣言したコレクション（site）: 印 self_writable の項目。update では一意の組の項目を除く（レコードを別の組へ動かさない）
     印を付けられない項目: スタッフ・エンドユーザーへの参照のフィールド・計算・連番・管理者だけの項目、まとまり、ファイルと本文（人のアップロードのエンドポイントができるまで、ほかの実体を結ばせない）
   - フォーム（id_token の create）: 宣言 form の fields */

/** 本人の確認の方法（id_token は ID トークンで確認した、site はサイトが名乗った、token は ID トークンから発行したエンドユーザーのトークン） */
export type EndUserProof = 'id_token' | 'site' | 'token';

/** コレクションごとに受けるかが決まる人の操作（宣言の操作と、フォームの submit） */
export type EndUserOperation = SelfOp | 'submit';

/** 人の書き込みの種類（create は create_self と submit、update は update_self） */
export type SelfWrite = 'create' | 'update';

/** 本人のエンドユーザーへの参照のフィールドか（コレクションの最上位の項目） */
export const isSelfField = (f: FieldDef, collection: Pick<Collection, 'private' | 'fields'>): f is EndUserField =>
  f.type === END_USER_FIELD_TYPE && (f.self === true || (f.self === undefined && declaredAudienceOf(f) === undefined && isSurveyShape(collection)));

/** コレクションの本人のエンドユーザーへの参照のフィールド */
export const selfFieldsOf = (collection: Pick<Collection, 'private' | 'fields'>): EndUserField[] => collection.fields.filter((f): f is EndUserField => isSelfField(f, collection));

/** レコードの値で、本人がそのレコードの本人か（本人のエンドユーザーへの参照のフィールドのどれかが本人を指す。DM のように複数でも同じ） */
export const isSelfRow = (collection: Pick<Collection, 'private' | 'fields'>, values: Readonly<Record<string, unknown>>, endUserId: string): boolean =>
  endUserId !== '' && selfFieldsOf(collection).some((f) => values[f.key] === endUserId);

/** 本人が書ける印を付けられない項目の理由（付けられれば null） */
function selfWritableBlock(f: FieldDef, collection: Pick<Collection, 'private' | 'fields'>): string | null {
  if (f.type === END_USER_FIELD_TYPE) return 'end_user';
  if (f.type === 'object' || f.type === 'file' || f.type === 'rich_text') return f.type;
  if (audienceOf(f, collection) === 'none') return 'staff';
  if (f.admin_only) return 'admin_only';
  if (f.computed) return 'computed';
  if (isSequenceField(f)) return 'sequence';
  if (f.managed) return 'managed';
  return null;
}

/**
 * 人の操作の宣言の誤り（配信しない一覧のコレクション、本人のエンドユーザーへの参照のフィールドがちょうど1つで on_delete は cascade か anonymize、
 * 一意の組はすべて本人のエンドユーザーへの参照のフィールドを含む）
 */
export function selfOpsProblems(collection: Collection): string[] {
  if (!collection.self_ops?.length) return [];
  const self = selfFieldsOf(collection);
  const at = { collection: collection.slug };
  const problems: string[] = [];
  if (collection.private !== true) problems.push(text('self_ops_private_only', at));
  if (isSingleton(collection)) problems.push(text('self_ops_list_only', at));
  if (collection.publication || collection.fields.some((f) => f.key === 'published' && f.type === 'boolean')) problems.push(text('self_ops_unpublished', at));
  if (self.length !== 1) problems.push(text('self_ops_one_self', at));
  const key = self.length === 1 ? self[0]!.key : null;
  if (key && self[0]!.on_delete !== 'cascade' && self[0]!.on_delete !== 'anonymize') problems.push(text('self_ops_on_delete', { ...at, field: key }));
  for (const d of uniqueDefsOf(collection)) if (key && !d.fields.includes(key)) problems.push(text('self_ops_unique', { ...at, key: d.key, field: key }));
  return problems;
}

/** 本人が書ける印の誤り（付けられない項目、まとまりの中、create_self か update_self を受けないコレクション） */
export function selfWritableProblems(collection: Collection): string[] {
  const nested = (fields: readonly FieldDef[], path: string): string[] =>
    fields.flatMap((f) => [...(f.self_writable !== undefined ? [text('self_writable_nested', { collection: collection.slug, field: `${path}${f.key}` })] : []), ...(f.type === 'object' ? nested(f.fields, `${path}${f.key}.`) : [])]);
  const writes = collection.self_ops?.some((op) => op === 'create_self' || op === 'update_self') ?? false;
  return collection.fields.flatMap((f) => {
    const inner = f.type === 'object' ? nested(f.fields, `${f.key}.`) : [];
    if (!f.self_writable) return inner;
    const block = selfWritableBlock(f, collection);
    return [...(block ? [text('self_writable_blocked', { collection: collection.slug, field: f.key, block })] : []), ...(writes ? [] : [text('self_writable_without_ops', { collection: collection.slug, field: f.key })]), ...inner];
  });
}

/** コレクションが本人の確認の方法 proof で受ける人の操作 */
export function selfOpsOf(collection: Collection, proof: EndUserProof): EndUserOperation[] {
  // エンドユーザーのトークン（token）は Tunasand が確認した本人なので、サイトの名乗りの宣言の操作とフォームの送信の両方を受ける
  if (collection.self_ops?.length) return proof !== 'id_token' && !selfOpsProblems(collection).length ? [...new Set(collection.self_ops)] : [];
  return proof !== 'site' && formOwnerOf(collection) ? ['submit'] : [];
}

/**
 * 作成で本人を入れるエンドユーザーへの参照のフィールド（site は本人のエンドユーザーへの参照のフィールド、
 * id_token のフォームは formOwnerOf。受けないコレクションは null）
 */
export function ownerFieldOf(collection: Collection, proof: EndUserProof): EndUserField | null {
  const ops = selfOpsOf(collection, proof);
  if (ops.includes('create_self')) return selfFieldsOf(collection)[0] ?? null;
  return ops.includes('submit') ? formOwnerOf(collection) : null;
}

/** 本人が書ける最上位の項目か（本人の確認の方法 proof と書き込みの種類 write で読み替える） */
export function selfWritableOf(f: FieldDef, collection: Collection, proof: EndUserProof, write: SelfWrite): boolean {
  const ops = selfOpsOf(collection, proof);
  if (ops.includes('submit')) return write === 'create' && formFieldKeysOf(collection).includes(f.key);
  if (!ops.includes(write === 'create' ? 'create_self' : 'update_self')) return false;
  if (f.self_writable !== true || selfWritableBlock(f, collection) !== null) return false;
  return write === 'create' || !uniqueDefsOf(collection).some((d) => d.fields.includes(f.key));
}

/** 本人が書ける最上位の項目の key */
export const selfWritableKeysOf = (collection: Collection, proof: EndUserProof, write: SelfWrite): string[] => collection.fields.filter((f) => selfWritableOf(f, collection, proof, write)).map((f) => f.key);
