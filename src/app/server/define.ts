import type { z } from 'zod';
import type { AppDefinition, AppDefinitionInput, AppDeliveryRouteDeclaration, AppDeliveryRouteDeclarations, AppInputSchema, AppRouteDeclaration, AppRouteDeclarations } from './declarations.ts';
import type { AppCodeDeliveryRoute, AppCodeRoute, AppManifest, AppSchedule } from './types.ts';

/* アプリの定義（defineApp）: 宣言から完全なマニフェストを作る
   - 経路の宣言（routes、deliveryRoutes）と、マニフェストだけから決まる経路の行（list_values、route の指標）と集計の schedules を、マニフェストの routes、delivery_routes、schedules に足す
   - サーバーの create を呼ばない。tunasand build と tunasand types --app は同じマニフェストを読む
   束に入るモジュールなので、検証の定義（zod）は型でだけ引く */

/** 集計のコレクションのマニフェストの schedules の名前 */
export const aggregateScheduleNameOf = (collection: string): string => `aggregate-${collection}`;

/** マニフェストの集計のコレクションの名前 */
export const aggregateCollectionsOf = (manifest: Pick<AppManifest, 'collections'>): readonly string[] => (manifest.collections ?? []).filter((c) => c.kind === 'aggregate').map((c) => c.name);

/** 入力の宣言の JSON Schema（入力の側で、$schema を除く） */
export function inputSchemaOf(schema: z.ZodType): AppInputSchema {
  const { $schema: _, ...rest } = schema.toJSONSchema({ io: 'input', unrepresentable: 'any' });
  return rest;
}

/** 経路の宣言のマニフェストの形（資格は人のログインか、代理にも開くか。説明と入力は MCP の操作の一覧と、コアの受け付けの検査に使う） */
const codeRouteOf = ({ method, path, credentials, area, effect, summary, request }: AppRouteDeclaration): AppCodeRoute => ({
  method,
  path,
  credentials: (credentials as readonly string[]).includes('account_token') ? 'delegable' : 'person',
  ...(area !== undefined && { area }),
  ...(effect !== undefined && { effect }),
  summary,
  ...((request?.query || request?.body) && { request: { ...(request.query && { query: inputSchemaOf(request.query) }), ...(request.body && { body: inputSchemaOf(request.body), ...(request.body.safeParse(undefined).success && { body_optional: true as const }) }) } }),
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

/** 宣言のない表 */
type NoDeclarations = Readonly<Record<never, never>>;

/** コレクションの型 C を結んだ定義を作る関数 */
type DefineAppOf<C> = <S, const R extends AppRouteDeclarations = NoDeclarations, const D extends AppDeliveryRouteDeclarations = NoDeclarations>(input: AppDefinitionInput<S, R, D>) => AppDefinition<S, R, D, C>;

/**
 * アプリの定義を作る（完全なマニフェストを持つ）
 * - defineApp(input) はコレクションの型のない定義、defineApp<AppCollections>()(input) は tunasand types --app の AppCollections を結んだ定義（サーバーの部品と口の型は定義から引く）
 * - routes と delivery_routes: 宣言（routes、deliveryRoutes）の並び、list_values の経路、route の指標の経路の順
 * - schedules: マニフェストの schedules に、集計のコレクションの aggregate-<名前>（間隔 frequent）を足す
 */
export function defineApp<C>(): DefineAppOf<C>;
export function defineApp<S, const R extends AppRouteDeclarations = NoDeclarations, const D extends AppDeliveryRouteDeclarations = NoDeclarations>(input: AppDefinitionInput<S, R, D>): AppDefinition<S, R, D>;
export function defineApp(input?: AppDefinitionInput<unknown, AppRouteDeclarations, AppDeliveryRouteDeclarations>): AppDefinition<unknown> | DefineAppOf<unknown> {
  return input === undefined ? definitionOf : definitionOf(input);
}

// 宣言を渡さない R と D は宣言のない表（NoDeclarations）
function definitionOf<S, R extends AppRouteDeclarations, D extends AppDeliveryRouteDeclarations>(input: AppDefinitionInput<S, R, D>): AppDefinition<S, R, D>;
function definitionOf(input: AppDefinitionInput<unknown, AppRouteDeclarations, AppDeliveryRouteDeclarations>): AppDefinition<unknown> {
  const { manifest, routes = {}, deliveryRoutes = {}, ...rest } = input;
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
