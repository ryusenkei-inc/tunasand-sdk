// 本文の値の型の生成: @tunasand/spec の schemas/rich-text.schema.json から src/gen/rich-text.ts（追跡しない。インストールと型検査とビルドで作り直す）
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { compile, type JSONSchema } from 'json-schema-to-typescript';

const schema = createRequire(import.meta.url)('@tunasand/spec/schemas/rich-text.schema.json') as JSONSchema;
const source = await compile(schema, 'RichText', { additionalProperties: false, bannerComment: '// This file is auto-generated from @tunasand/spec/schemas/rich-text.schema.json', format: false });
mkdirSync('src/gen', { recursive: true });
writeFileSync('src/gen/rich-text.ts', source);
