import type { z } from 'zod';
import type { AppDefinition, AppDefinitionInput, AppDeliveryRouteDeclaration, AppInputSchema, AppRouteDeclaration, AppRouteRequest } from './declarations.ts';
import type { AppCodeDeliveryRoute, AppCodeRoute, AppManifest, AppSchedule } from './types.ts';

/* アプリの定義（defineApp）: 宣言から完全なマニフェストを作る
   - 経路の宣言（routes、deliveryRoutes）と、マニフェストだけから決まる経路の行（list_values、route の指標）と集計の schedules を、マニフェストの routes、delivery_routes、schedules に足す
   - サーバーの create を呼ばない。tunasand build と tunasand types --app は同じマニフェストを読む
   束に入るモジュールなので、検証の定義（zod）は型でだけ引く */

/** 集計のコレクションのマニフェストの schedules の名前 */
export const aggregateScheduleNameOf = (collection: string): string => `aggregate-${collection}`;

/** マニフェストの集計のコレクションの名前 */
export const aggregateCollectionsOf = (manifest: Pick<AppManifest, 'collections'>): readonly string[] => (manifest.collections ?? []).filter((c) => c.kind === 'aggregate').map((c) => c.name);

/** 入力の宣言の JSON Schema（zod は入力の側で、$schema を除く。JSON Schema はそのまま） */
function inputSchemaOf(schema: z.ZodType | AppInputSchema): AppInputSchema {
  if (!('_zod' in schema)) return schema;
  const { $schema: _, ...rest } = (schema as z.ZodType).toJSONSchema({ io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
  return rest;
}

/** 本文を省ける宣言か（zod の optional か、JSON Schema の bodyOptional） */
const bodyOptionalOf = ({ body, bodyOptional }: AppRouteRequest): boolean => bodyOptional === true || (body !== undefined && '_zod' in body && (body as z.ZodType).safeParse(undefined).success);

/** 経路の宣言のマニフェストの形（資格は人のログインか、代理にも開くか。説明と入力は MCP の操作の一覧と、コアの受け付けの検査に使う） */
const codeRouteOf = ({ method, path, credentials, area, effect, summary, request }: AppRouteDeclaration): AppCodeRoute => ({
  method,
  path,
  credentials: (credentials as readonly string[]).includes('account_token') ? 'delegable' : 'person',
  ...(area !== undefined && { area }),
  ...(effect !== undefined && { effect }),
  summary,
  ...((request?.query || request?.body) && { request: { ...(request.query && { query: inputSchemaOf(request.query) }), ...(request.body && { body: inputSchemaOf(request.body), ...(bodyOptionalOf(request) && { body_optional: true as const }) }) } }),
});

/** 公開の API の経路の宣言のマニフェストの形（受ける主体のない経路は API の鍵とインストール） */
const codeDeliveryRouteOf = ({ method, path, callers, reach }: AppDeliveryRouteDeclaration): AppCodeDeliveryRoute => ({ method, path, callers: callers ?? ['api_key', 'installation'], ...(reach && { reach }) });

/** マニフェストの list_values の key ごとの経路の行（人のログインの GET） */
const listValuesRoutesOf = ({ list_values }: Pick<AppManifest, 'list_values'>): AppCodeRoute[] =>
  (list_values ?? []).map(({ key, route }) => ({ method: 'GET', path: route, credentials: 'person', summary: `Values of ${key} for listed records.` }));

/** マニフェストの route の指標ごとの経路の行（代理にも開く GET） */
const indicatorRoutesOf = ({ indicators }: Pick<AppManifest, 'indicators'>): AppCodeRoute[] =>
  Object.entries(indicators ?? {}).flatMap(([name, { source }]) => (source.kind === 'route' ? [{ method: 'GET', path: source.route, credentials: 'delegable', summary: `Value of the indicator ${name} for each range.` } as const] : []));

/** 集計のコレクションごとの schedules の行（間隔は frequent） */
const aggregateSchedulesOf = (manifest: Pick<AppManifest, 'collections'>): AppSchedule[] => aggregateCollectionsOf(manifest).map((collection) => ({ name: aggregateScheduleNameOf(collection), every: 'frequent' }));

/**
 * アプリの定義を作る（完全なマニフェストを持つ）
 * - routes と delivery_routes: 宣言（routes、deliveryRoutes）の並び、list_values の経路、route の指標の経路の順
 * - schedules: マニフェストの schedules に、集計のコレクションの aggregate-<名前>（間隔 frequent）を足す
 */
export function defineApp<S, const R extends string = never, const D extends string = never>(input: AppDefinitionInput<S, R, D>): AppDefinition<S, R, D> {
  const { manifest, routes = {} as Readonly<Record<R, AppRouteDeclaration>>, deliveryRoutes = {} as Readonly<Record<D, AppDeliveryRouteDeclaration>>, ...rest } = input;
  const codeRoutes = [...Object.values<AppRouteDeclaration>(routes).map(codeRouteOf), ...listValuesRoutesOf(manifest), ...indicatorRoutesOf(manifest)];
  const codeDeliveryRoutes = Object.values<AppDeliveryRouteDeclaration>(deliveryRoutes).map(codeDeliveryRouteOf);
  const schedules = [...(manifest.schedules ?? []), ...aggregateSchedulesOf(manifest)];
  return {
    ...rest,
    manifest: { ...manifest, ...(codeRoutes.length > 0 && { routes: codeRoutes }), ...(codeDeliveryRoutes.length > 0 && { delivery_routes: codeDeliveryRoutes }), ...(schedules.length > 0 && { schedules }) },
    routes,
    deliveryRoutes,
  };
}
