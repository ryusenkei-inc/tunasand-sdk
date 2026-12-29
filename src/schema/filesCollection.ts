import type { Collection } from './collection.ts';
import { PRODUCT_FIELD_LABELS as L } from './labels/ja.ts';

/* 組み込みのコレクション files: ファイルの1件が表 files の1行（種類 kind は image・video・other）
   - フィールドは表 files の列のため製品で固定（スキーマの変更の規則 changes.ts で変更不可）、内部の id を振らない
   - 使用する側: フィールドの種類 file で参照し、accept で受け付ける種類を指定 */

/** files のコレクションの id（`uuidV5Of('collection:files')`、contract の ids.test.ts で照合） */
export const FILES_COLLECTION_ID = '380c5450-9f5e-5b10-8273-c3e1d86aa266';

/** files のコレクション */
export const FILES_COLLECTION: Collection = {
  id: FILES_COLLECTION_ID,
  slug: 'files',
  label: L.files,
  description: L.filesDescription,
  fields: [
    { key: 'kind', label: L.kind, type: 'select', required: 'save', options: [{ value: 'image', label: L.image }, { value: 'video', label: L.video }, { value: 'other', label: L.other }] },
    { key: 'mime_type', label: L.mimeType, type: 'text', required: 'save', description: L.mimeTypeDescription },
    { key: 'size', label: L.size, type: 'number', required: 'save', description: L.sizeDescription },
    { key: 'width', label: L.width, type: 'number', description: 'px' },
    { key: 'height', label: L.height, type: 'number', description: 'px' },
    { key: 'alt', label: L.alt, type: 'text', description: L.altDescription },
    { key: 'duration', label: L.duration, type: 'number', description: L.durationDescription },
    { key: 'poster', label: L.poster, type: 'file', accept: ['image'], description: L.posterDescription },
  ],
};

/** files のコレクションか（レコードは表 files で、一覧・作成・配信の対象外） */
export const isFilesCollection = (collection: Collection): boolean => collection.id === FILES_COLLECTION_ID;
