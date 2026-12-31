import { compile, type JSONSchema } from 'json-schema-to-typescript';
import type { AppManifestChecked } from '../gen/console/types.gen.ts';
import type { Schema } from '../gen/workspace/types.gen.ts';
import { API_BASE } from '../internal/apiBase.ts';

/* 値の型の定義の生成（リポに置き、サーバーとのずれを検査で止める）。生成は json-schema-to-typescript、出力は安定した文字列（同じスキーマから同じ文）
   - typesSourceOf: get_schema の resolved_collections の delivered_values_schema（配信の値。record_values_schema と同じ値の型で、ファイルは実体、参照は { _id, _slug }。配信しないコレクションは null）から、tunasand types
   - appTypesSourceOf: check_organization_app_manifests の collections の record_values_schema（API が返す保存したレコードの値。項目は値か null、参照は { _id, _slug, _label }、要るキーは _id だけ）から、tunasand types --app */

/** 定義の名前が同じで中身の違う部品 */
export class ConflictingDefinitionError extends Error {
  readonly definition: string;
  constructor(definition: string) {
    super(`conflicting_definition: ${definition}`);
    this.definition = definition;
  }
}

const pascal = (key: string) => key.replace(/(^|[-_])(\w)/g, (_, __, ch: string) => ch.toUpperCase());

type Definitions = Record<string, JSONSchema>;
type ValuesSchemas = readonly (readonly [key: string, schema: JSONSchema])[];

/** コレクションのスキーマを1つの文書の $defs にまとめる（コレクションの $defs は同じ名前なら同じ中身） */
function bundled(root: string, collections: ValuesSchemas): JSONSchema {
  const defs: Definitions = {};
  const define = (name: string, schema: JSONSchema) => {
    if (name in defs && JSON.stringify(defs[name]) !== JSON.stringify(schema)) throw new ConflictingDefinitionError(name);
    defs[name] = schema;
  };
  for (const [key, { $defs, ...schema }] of collections) {
    for (const [name, def] of Object.entries(($defs ?? {}) as Definitions)) define(name, def);
    define(pascal(key), { ...schema, title: pascal(key) });
  }
  return {
    title: root,
    type: 'object',
    properties: Object.fromEntries(collections.map(([key]) => [key, { $ref: `#/$defs/${pascal(key)}` }])),
    required: collections.map(([key]) => key),
    additionalProperties: false,
    $defs: defs,
  };
}

/**
 * コレクションごとの値の JSON Schema から TypeScript の文（キーの順に、コレクションごとの型、全体の対応 root、キーの一覧 keys）
 * - 例外: 同じ名前の違う部品は ConflictingDefinitionError
 */
async function valuesTypesSourceOf(collections: ValuesSchemas, names: Readonly<{ root: string; keys: string; banner: string }>): Promise<string> {
  const sorted = [...collections].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const source = await compile(bundled(names.root, sorted), names.root, { bannerComment: names.banner, format: false, unreachableDefinitions: false });
  return `${source}
export const ${names.keys} = [${sorted.map(([key]) => JSON.stringify(key)).join(', ')}] as const;
`;
}

/** get_schema の応答から配信 API の値の型の定義（配信するコレクションだけ。ContentTypes と COLLECTION_SLUGS のキーはスラッグ） */
export function typesSourceOf(schema: Pick<Schema, 'schema' | 'resolved_collections'>): Promise<string> {
  const collections = schema.schema.collections.flatMap((c) => {
    const values = schema.resolved_collections[c.id]?.delivered_values_schema;
    return values ? [[c.slug, values as JSONSchema] as const] : [];
  });
  return valuesTypesSourceOf(collections, { root: 'ContentTypes', keys: 'COLLECTION_SLUGS', banner: `// Generated from the delivered values schema (GET ${API_BASE}/schema). Do not edit; regenerate with tunasand types.` });
}

/** マニフェストの検査の応答からアプリのコレクションのレコードの型の定義（records の口の AppRecordsPort<AppCollections>。AppCollections と COLLECTION_NAMES のキーはマニフェストのコレクションの name） */
export function appTypesSourceOf(checked: AppManifestChecked): Promise<string> {
  const collections = Object.entries(checked.collections).map(([name, c]) => [name, c.record_values_schema as JSONSchema] as const);
  return valuesTypesSourceOf(collections, { root: 'AppCollections', keys: 'COLLECTION_NAMES', banner: '// Generated from the record values schema of the app manifest collections (check_organization_app_manifests). Do not edit; regenerate with tunasand types --app.' });
}
