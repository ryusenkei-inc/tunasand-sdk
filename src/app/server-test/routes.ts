import type { z } from 'zod';
import type { AppContext, AppDeliveryContext, AppDeliveryRouteHandler, AppRouteHandler } from '../server.ts';
import { routeInputReaderOf } from '../server/code.ts';
import type { AppDeliveryRouteDeclarations, AppPathParams, AppRouteDeclaration, AppRouteDeclarations, AppRouteRequest } from '../server/declarations.ts';
import { testScope } from './context.ts';

/** 経路の宣言の呼び出しに使う所（管理の API と公開の API の経路に共通） */
type RouteShape = Readonly<{ method: string; path: `/${string}`; request?: AppRouteRequest; response: AppRouteDeclaration['response'] }>;

/** 宣言の入力の検査の前の値（宣言のない入力は undefined） */
type DeclaredInputOf<R, K extends keyof AppRouteRequest> = R extends Readonly<Record<K, infer T extends z.ZodType>> ? z.input<T> : undefined;

type ParamsOf<P extends string> = [keyof AppPathParams<P>] extends [never] ? undefined : AppPathParams<P>;

/** 省ける入力（params と body は undefined を受けるとき、query は空の値を受けるとき） */
type Field<K extends string, T, Omissible extends boolean> = Omissible extends true ? Readonly<{ [P in K]?: T }> : Readonly<{ [P in K]: T }>;

/**
 * 経路の宣言 D の呼び出しの入力（params はパスの区間の値、query と body は宣言の zod の入力の値、headers は要求のヘッダー）
 * - 本物の経路と同じく、query は URL に、body は JSON の本文にして、処理の前に宣言の zod で検査する
 */
export type ServerTestRouteInput<D extends RouteShape> = Field<'params', ParamsOf<D['path']>, undefined extends ParamsOf<D['path']> ? true : false> &
  Field<'query', DeclaredInputOf<D['request'], 'query'>, {} extends DeclaredInputOf<D['request'], 'query'> ? true : undefined extends DeclaredInputOf<D['request'], 'query'> ? true : false> &
  Field<'body', DeclaredInputOf<D['request'], 'body'>, undefined extends DeclaredInputOf<D['request'], 'body'> ? true : false> &
  Readonly<{ headers?: HeadersInit }>;

/** 応答の本文の型（宣言の response の body の zod の出力。宣言のない本文は unknown） */
type ResponseBodyOf<D extends RouteShape> = D['response'] extends Readonly<{ body: infer T extends z.ZodType }> ? z.output<T> : unknown;

/**
 * 経路の宣言 D の呼び出しの応答（status と headers は処理の応答のまま）
 * - ok が true（2xx）の body は JSON の本文で、宣言の response の body の zod で検査した値（合わなければ server_test_response_invalid の例外）
 * - ok が false の body は JSON の本文（problem+json ほか）
 * - JSON でない本文は文字列、空の本文は undefined
 */
export type ServerTestRouteResponse<D extends RouteShape> = Readonly<{ ok: true; status: number; headers: Headers; body: ResponseBodyOf<D> }> | Readonly<{ ok: false; status: number; headers: Headers; body: unknown }>;

type RouteArgs<D extends RouteShape> = {} extends ServerTestRouteInput<D> ? [input?: ServerTestRouteInput<D>] : [input: ServerTestRouteInput<D>];

/** 宣言の表 R の経路を名前で呼ぶ関数 */
export type ServerTestRouteCall<R extends Readonly<Record<string, RouteShape>>> = <N extends keyof R & string>(name: N, ...input: RouteArgs<R[N]>) => Promise<ServerTestRouteResponse<R[N]>>;

type LooseInput = Readonly<{ params?: Readonly<Record<string, string>>; query?: Readonly<Record<string, unknown>>; body?: unknown; headers?: HeadersInit }>;
type LooseResponse = Readonly<{ ok: boolean; status: number; headers: Headers; body: unknown }>;
type BoundHandler<X> = (request: Request, ctx: X & Readonly<{ params: Readonly<Record<string, string>>; query: unknown; body: unknown }>) => Promise<Response>;

const callUnset = (port: string, method?: string) => async (): Promise<never> => {
  throw Object.assign(new Error('server_test_port_unset'), method === undefined ? { port } : { port, method });
};

/** パスの `:<名前>` と `:<名前>:<操作>` の区間に値を入れる */
const pathOf = (path: string, params: Readonly<Record<string, string>>): string =>
  path
    .split('/')
    .map((segment) => {
      if (!segment.startsWith(':')) return segment;
      const verb = segment.indexOf(':', 1);
      const name = verb < 0 ? segment.slice(1) : segment.slice(1, verb);
      return encodeURIComponent(params[name] ?? '') + (verb < 0 ? '' : segment.slice(verb));
    })
    .join('/');

/** query の値を URL の検索の値に（配列は繰り返しの値） */
const searchOf = (query: Readonly<Record<string, unknown>>): string => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) for (const one of [value].flat()) if (one !== undefined) search.append(key, String(one));
  const text = search.toString();
  return text === '' ? '' : `?${text}`;
};

async function bodyOf(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === '') return undefined;
  return /json/.test(response.headers.get('content-type') ?? '') ? JSON.parse(text) : text;
}

function routeCallOf<R extends Readonly<Record<string, RouteShape>>, X extends object>(declarations: R, handlers: Readonly<Record<string, BoundHandler<X> | undefined>>, context: X): ServerTestRouteCall<R> {
  function call<N extends keyof R & string>(name: N, ...input: RouteArgs<R[N]>): Promise<ServerTestRouteResponse<R[N]>>;
  async function call(name: string, input: LooseInput = {}): Promise<LooseResponse> {
    const declared = declarations[name];
    const handle = handlers[name];
    if (!declared || !handle) throw Object.assign(new Error('server_test_route_unset'), { route: name });
    const params = input.params ?? {};
    const headers = new Headers(input.headers);
    if (input.body !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json');
    const request = new Request(`https://app.test${pathOf(declared.path, params)}${searchOf(input.query ?? {})}`, { method: declared.method, headers, ...(input.body !== undefined && { body: JSON.stringify(input.body) }) });
    const read = routeInputReaderOf(declared.request);
    const values = read ? await read(request) : { query: undefined, body: undefined };
    const response = values instanceof Response ? values : await handle(request, { ...context, params, ...values });
    const body = await bodyOf(response);
    if (!response.ok) return { ok: false, status: response.status, headers: response.headers, body };
    const checked = declared.response.body?.safeParse(body);
    if (checked?.success === false) throw Object.assign(new Error('server_test_response_invalid'), { route: name, issues: checked.error.issues });
    return { ok: true, status: response.status, headers: response.headers, body: checked ? checked.data : body };
  }
  return call;
}

/**
 * 管理の API の経路の処理を、宣言の名前と型の付いた入力で呼ぶ（declarations は定義の routes、handlers はサーバーの routes の処理の一部）
 * - 本物の経路と同じく、処理の前に宣言の zod で query と body を検査し、誤りは処理を呼ばずに invalid_input の400
 * - context は経路の処理の文脈の一部。渡さない scope は testScope()、caller は null、workspace と egress は呼ぶと server_test_port_unset の例外
 * - handlers にない名前を呼ぶと server_test_route_unset の例外（route が名前）
 */
export function serverTestRoutes<R extends AppRouteDeclarations>(declarations: R, handlers: { readonly [K in keyof R]?: AppRouteHandler<R[K]> }, context?: Partial<AppContext>): ServerTestRouteCall<R>;
// 処理の入力の型は宣言の zod の出力で、呼び出しは同じ宣言で検査した値を渡す
export function serverTestRoutes(declarations: AppRouteDeclarations, handlers: Readonly<Record<string, BoundHandler<AppContext> | undefined>>, context: Partial<AppContext> = {}): unknown {
  const base: AppContext = { scope: testScope(), caller: null, workspace: { fetch: callUnset('workspace', 'fetch') }, egress: callUnset('egress'), ...context };
  return routeCallOf(declarations, handlers, base);
}

/**
 * 公開の API の経路の処理を、宣言の名前と型の付いた入力で呼ぶ（declarations は定義の deliveryRoutes、handlers はサーバーの deliveryRoutes の処理の一部）
 * - 入力の検査と例外は serverTestRoutes と同じ
 * - context は経路の処理の文脈の一部。渡さない scope と appScope は testScope()、endUser は null、visible は呼ぶと server_test_port_unset の例外
 */
export function serverTestDeliveryRoutes<R extends AppDeliveryRouteDeclarations>(declarations: R, handlers: { readonly [K in keyof R]?: AppDeliveryRouteHandler<R[K]> }, context?: Partial<AppDeliveryContext>): ServerTestRouteCall<R>;
export function serverTestDeliveryRoutes(declarations: AppDeliveryRouteDeclarations, handlers: Readonly<Record<string, BoundHandler<AppDeliveryContext> | undefined>>, context: Partial<AppDeliveryContext> = {}): unknown {
  const scope = testScope();
  const base: AppDeliveryContext = { scope, appScope: scope, endUser: null, visible: callUnset('visible'), ...context };
  return routeCallOf(declarations, handlers, base);
}
