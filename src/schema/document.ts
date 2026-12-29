import type { SchemaDocument } from '../gen/workspace/types.gen.ts';
import type { CollectionSchema } from './collection.ts';

/** getSchema の応答の schema（サーバーが保存の形を今の形に読み替えた値。文書の SchemaDocument は形の一部だけを表す） */
export const collectionSchemaOf = (document: SchemaDocument): CollectionSchema => document as unknown as CollectionSchema;
