import { isRecord } from '../internal/guards.ts';
import type { QueryParams } from './query.ts';

/* 配信の GraphQL エンドポイント（GET <基点>/graphql）のリクエストの形
   ドキュメント: GraphQL Code Generator の client preset が生成する型付きのドキュメント
   （presetConfig の persistedDocuments の hashAlgorithm は sha256）
   - 永続化クエリの ID は __meta__.hash（`sha256:<16進数>`）。ID のないドキュメントはサンドボックスのプロジェクトだけで受ける任意のクエリとして送る
   - 変数の JSON はキーの順に並べ、同じ変数のリクエストの URL を同じにする（配信のキャッシュキーはパスとクエリ） */

/**
 * 型付きのドキュメント（client preset の TypedDocumentString と TypedDocumentNode が満たす形）
 * - __apiType: 変数から結果への型の印（値は持たない）
 * - __meta__.hash: 永続化クエリの ID
 */
export type GraphqlDocument<R = unknown, V = Record<string, unknown>> = Readonly<{
  __apiType?: (variables: V) => R;
  __meta__?: Readonly<Record<string, unknown>> | undefined;
}>;

/** 結果の型 */
export type GraphqlResultOf<D> = D extends GraphqlDocument<infer R, infer _V> ? R : never;
/** 変数の型 */
export type GraphqlVariablesOf<D> = D extends GraphqlDocument<infer _R, infer V> ? V : never;

/** エラーの1件（extensions は problem+json と同じ項目） */
export type GraphqlError = Readonly<{
  message: string;
  path?: readonly (string | number)[];
  locations?: readonly Readonly<{ line: number; column: number }>[];
  extensions?: Readonly<{ code?: string; request_id?: string; params?: Readonly<Record<string, unknown>>; issues?: readonly unknown[] }>;
}>;

/** レスポンスのコスト（estimated_records は見積もり、ほかは実行の計測。キャッシュのヒットは保存したときの値） */
export type GraphqlCost = Readonly<{ estimated_records: number; statements: number; rows_returned: number; rows_read?: number; db_ms: number }>;

/** レスポンス（data を返すレスポンスは200。フィールドのエラーは errors で、そのフィールドは null） */
export type GraphqlResponse<R> = Readonly<{ data?: R | null; errors?: readonly GraphqlError[]; extensions?: Readonly<{ cost?: GraphqlCost }> }>;

/** JSON の文字列（オブジェクトのキーを入れ子まで辞書の順に並べる） */
export function canonicalJson(value: unknown): string {
  const sorted = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sorted);
    if (!isRecord(v)) return v;
    return Object.fromEntries(Object.keys(v).sort().flatMap((k) => (v[k] === undefined ? [] : [[k, sorted(v[k])]])));
  };
  return JSON.stringify(sorted(value));
}

/** ドキュメントの永続化クエリの ID（なければ null） */
const graphqlDocumentIdOf = (document: GraphqlDocument<unknown, never>): string | null => {
  const hash = document.__meta__?.hash;
  return typeof hash === 'string' && hash !== '' ? hash : null;
};

/**
 * GraphQL エンドポイントのクエリ（documentId か query、variables、operationName）
 * - variables がないか空のオブジェクトなら送らない
 * @throws Error `graphql_document_unidentified`（ID がなく、文字列でもないドキュメント）
 */
export function graphqlParams<D extends GraphqlDocument<unknown, never>>(document: D, variables?: GraphqlVariablesOf<D>, operationName?: string): QueryParams {
  const id = graphqlDocumentIdOf(document);
  const text = typeof document === 'string' || document instanceof String ? String(document) : null;
  if (id === null && text === null) throw new Error('graphql_document_unidentified');
  return {
    ...(id !== null ? { documentId: id } : { query: text! }),
    ...(isRecord(variables) && Object.keys(variables).length > 0 ? { variables: canonicalJson(variables) } : {}),
    ...(operationName ? { operationName } : {}),
  };
}
