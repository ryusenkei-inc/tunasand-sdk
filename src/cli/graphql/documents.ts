import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { SiteGraphqlDocument } from '../../gen/app/types.gen.ts';

/* ビルドの出力の永続化クエリ: GraphQL Code Generator の client preset の persisted-documents.json
   （presetConfig の persistedDocuments の hashAlgorithm は sha256。キーは `sha256:<16進数>`、値はドキュメント）
   - キーはドキュメントの SHA-256 と一致しなければならない（ID はサイトのコードに埋め込まれ、実行で送られる）
   - 16進数だけのキーも受ける（`sha256:` を付けない生成のツール） */

/** ドキュメントの永続化クエリの ID */
export const persistedDocumentIdOf = (document: string): string => `sha256:${createHash('sha256').update(document, 'utf8').digest('hex')}`;

/**
 * persisted-documents.json の値から、永続化クエリの一覧（ID の順）
 * @throws Error `invalid_documents`（キーと値が文字列のオブジェクトでない）、`document_id_mismatch`（キーがドキュメントの SHA-256 と違う）
 */
export function persistedDocumentsOf(json: unknown): readonly SiteGraphqlDocument[] {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) throw new Error('invalid_documents: persisted documents must be an object of id to document');
  const documents = Object.entries(json).map(([key, document]: [string, unknown]) => {
    if (typeof document !== 'string' || document === '') throw new Error(`invalid_documents: ${key}`);
    const id = persistedDocumentIdOf(document);
    if (key !== id && `sha256:${key}` !== id) throw new Error(`document_id_mismatch: ${key}（${id}）`);
    return { id, document };
  });
  return documents.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** persisted-documents.json を読む（例外は persistedDocumentsOf と、ファイルと JSON の読み取りの失敗） */
export const readPersistedDocuments = (file: string): readonly SiteGraphqlDocument[] => persistedDocumentsOf(JSON.parse(readFileSync(file, 'utf8')));
