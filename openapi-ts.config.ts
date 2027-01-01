import { createRequire } from 'node:module';
import { defineConfig, type Plugins } from '@hey-api/openapi-ts';

/* 公開の SDK の型とクライアント（src/gen/<文書>、追跡しない。インストールと型検査とビルドで作り直す）
   - 元は本体が書き出す文書（@tunasand/spec）。SDK は本体のコードを読まず、文書から生成する
   - 呼び先は接続の設定の基点（文書の servers を使わない）
   - 冪等の鍵はクライアントが付ける（生成の引数では任意） */

/** 文書のファイル（依存 @tunasand/spec の openapi/<名前>.json） */
const documentOf = (name: string): string => createRequire(import.meta.url).resolve(`@tunasand/spec/openapi/${name}.json`);

/** 契約の値（部品の JSON Schema を schemas.gen.ts の <名前>Schema に as const で。列挙、const、上限は SDK に写さずここから読む） */
const CONTRACT_VALUES = { name: '@hey-api/schemas' as const, type: 'json' as const };

/** 経路を持つ文書（型、関数、fetch のクライアント） */
const HTTP_DOCUMENTS = ['workspace', 'console'] as const;

/** 本体が型の文書に書くテンプレートリテラルの埋め込みの pattern（zod の文字列の穴は ${string}） */
const TEMPLATE_HOLES = [['[\\s\\S]{0,}', 'string']] as const;

/** 正規表現で文字そのものを表すときにエスケープする文字 */
const ESCAPED = '\\^$.*+?()[]{}|';

/** pattern がテンプレートリテラルの形なら型を戻す（ほかの pattern は既定の文字列） */
const templateType: NonNullable<Plugins.HeyApiTypeScript.Resolvers['string']> = (ctx) => {
  const pattern = ctx.schema.pattern;
  if (!pattern?.startsWith('^') || !pattern.endsWith('$')) return undefined;
  const template = ctx.$.type.template();
  let text = '';
  let holes = 0;
  for (let i = 1; i < pattern.length - 1; ) {
    const hole = TEMPLATE_HOLES.find(([p]) => pattern.startsWith(p, i));
    if (hole) {
      if (text) template.add(text);
      template.add(ctx.$.type(hole[1]));
      text = '';
      holes++;
      i += hole[0].length;
    } else if (pattern[i] === '\\' && i + 1 < pattern.length - 1) {
      text += pattern[i + 1];
      i += 2;
    } else if (ESCAPED.includes(pattern[i]!)) {
      return undefined;
    } else {
      text += pattern[i];
      i++;
    }
  }
  if (!holes) return undefined;
  if (text) template.add(text);
  return template;
};

type Operation = { 'x-tunasand-kind'?: string; parameters?: { in?: string; name?: string; required?: boolean }[] };
type Spec = { paths?: Record<string, Record<string, Operation>> };

/** 外に出す操作だけを残す（区分 x-tunasand-kind が public。/v0 と、外に渡す版のない経路） */
const publicOperations = (spec: Spec): void => {
  const paths = spec.paths ?? {};
  for (const [path, item] of Object.entries(paths)) {
    for (const [method, operation] of Object.entries(item)) if (operation['x-tunasand-kind'] !== 'public') delete item[method];
    if (!Object.keys(item).length) delete paths[path];
  }
};

/** 冪等の鍵のヘッダーを任意の引数にする（クライアントが GET でない要求に付ける。呼ぶ側は業務で決まる鍵と再試行の鍵だけを渡す） */
const optionalIdempotencyKey = (spec: Spec): void => {
  for (const item of Object.values(spec.paths ?? {}))
    for (const operation of Object.values(item))
      for (const p of operation.parameters ?? []) if (p.in === 'header' && p.name?.toLowerCase() === 'idempotency-key') p.required = false;
};

type Webhook = { post: { requestBody: { content: { 'application/json': { schema: object } } }; responses: Record<string, unknown> } };
type AppSpec = { webhooks?: Record<string, Webhook>; components: { schemas: Record<string, object> } };

/** 文書の webhooks（ポートの操作。キーは <ポート>/<操作>）を部品 PortOperations にする（input は要求の本文、job は 202 の応答があるか。schemas.gen.ts の PortOperationsSchema） */
const portOperations = (spec: AppSpec): void => {
  const operations = Object.entries(spec.webhooks ?? {}).map(([key, { post }]) => [key, { type: 'object', properties: { input: post.requestBody.content['application/json'].schema, job: { const: '202' in post.responses } } }]);
  spec.components.schemas.PortOperations = { type: 'object', properties: Object.fromEntries(operations), additionalProperties: false };
};

export default defineConfig([
  ...HTTP_DOCUMENTS.map((name) => ({
    input: documentOf(name),
    output: { path: `src/gen/${name}`, importFileExtension: '.ts' },
    // 使う操作のない部品は生成しない（orphans）
    parser: { filters: { orphans: false }, patch: { input: (spec: object) => [publicOperations, optionalIdempotencyKey].forEach((patch) => patch(spec as Spec)) } },
    plugins: [
      { name: '@hey-api/client-fetch' as const, baseUrl: false, throwOnError: true },
      { name: '@hey-api/sdk' as const, auth: false, responseStyle: 'data' as const },
      ...(name === 'workspace' ? [CONTRACT_VALUES] : []),
    ],
  })),
  // ファイルの配信の URL の問い合わせの型（配信のホストの操作 get_delivered_file。画像の変換の parameters）
  { input: documentOf('workspace'), output: { path: 'src/gen/delivery', importFileExtension: '.ts' }, parser: { filters: { operations: { include: ['GET /{file}'] }, orphans: false } }, plugins: [{ name: '@hey-api/typescript' as const }] },
  // コアとアプリのコードが受け渡す値の型（部品だけの文書）
  { input: documentOf('app'), output: { path: 'src/gen/app', importFileExtension: '.ts' }, parser: { patch: { input: (spec: object) => portOperations(spec as AppSpec) } }, plugins: [{ name: '@hey-api/typescript' as const, $resolvers: { string: templateType } }, CONTRACT_VALUES] },
]);
