import { compile, type JSONSchema } from 'json-schema-to-typescript';
import type { Schema } from '../gen/workspace/types.gen.ts';
import { API_BASE } from '../internal/apiBase.ts';

/* 配信 API の値の型の定義の生成（導入先のリポに置き、サーバーとのずれを検査で止める）
   元: get_schema の resolved_collections の delivered_values_schema（配信の値の JSON Schema。配信しないコレクションは null）
   生成: json-schema-to-typescript。コレクションごとの型、全体の対応 ContentTypes（キーはスラッグ）、スラッグの一覧 COLLECTION_SLUGS
   出力: 安定した文字列（同じスキーマから同じ文、検査は文の一致） */

/** 定義の名前が同じで中身の違う部品 */
export class ConflictingDefinitionError extends Error {
  readonly definition: string;
  constructor(definition: string) {
    super(`conflicting_definition: ${definition}`);
    this.definition = definition;
  }
}

const pascal = (slug: string) => slug.replace(/(^|[-_])(\w)/g, (_, __, ch: string) => ch.toUpperCase());

type Definitions = Record<string, JSONSchema>;

/** コレクションのスキーマを1つの文書の $defs にまとめる（コレクションの $defs は同じ名前なら同じ中身） */
function bundled(collections: readonly (readonly [slug: string, schema: JSONSchema])[]): JSONSchema {
  const defs: Definitions = {};
  const define = (name: string, schema: JSONSchema) => {
    if (name in defs && JSON.stringify(defs[name]) !== JSON.stringify(schema)) throw new ConflictingDefinitionError(name);
    defs[name] = schema;
  };
  for (const [slug, { $defs, ...schema }] of collections) {
    for (const [name, def] of Object.entries(($defs ?? {}) as Definitions)) define(name, def);
    define(pascal(slug), { ...schema, title: pascal(slug) });
  }
  return {
    title: 'ContentTypes',
    type: 'object',
    properties: Object.fromEntries(collections.map(([slug]) => [slug, { $ref: `#/$defs/${pascal(slug)}` }])),
    required: collections.map(([slug]) => slug),
    additionalProperties: false,
    $defs: defs,
  };
}

/**
 * get_schema の応答から配信 API の値の型の定義（TypeScript の文）
 * - 配信するコレクション（delivered_values_schema が null でない）だけを、スラッグの順に
 * - 例外: 同じ名前の違う部品は ConflictingDefinitionError
 */
export async function typesSourceOf(schema: Pick<Schema, 'schema' | 'resolved_collections'>): Promise<string> {
  const collections = schema.schema.collections
    .flatMap((c) => {
      const values = schema.resolved_collections[c.id]?.delivered_values_schema;
      return values ? [[c.slug, values as JSONSchema] as const] : [];
    })
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const source = await compile(bundled(collections), 'ContentTypes', { bannerComment: `// Generated from the delivered values schema (GET ${API_BASE}/schema). Do not edit; regenerate with tunasand types.`, format: false, unreachableDefinitions: false });
  return `${source}\nexport const COLLECTION_SLUGS = [${collections.map(([slug]) => JSON.stringify(slug)).join(', ')}] as const;\n`;
}
