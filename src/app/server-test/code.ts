import type { CodeChecked, CodeHandler, CodeOperations } from '../code.ts';
import type { AppDefinition, AppServer, AppServerContext, AppServerParts } from '../server.ts';
import { appServerCode } from '../server/code.ts';
import type { UnexpectedHandlers } from '../server/declarations.ts';
import { API_BASE } from '../../internal/apiBase.ts';
import type { AppCaller, AppDeliveryEndUser } from '../../gen/app/types.gen.ts';

/**
 * 偽の公開の API が受ける要求（コードの操作 open('api', …) の入力）
 * - path は /v0 からの相対で、検索の部分を含む。url はその URL（pathname と searchParams を読む）
 * - body は送った本文の文字列（本文のない要求は null）
 */
export type ServerTestApiRequest = Readonly<{ method: string; path: string; url: URL; headers: Headers; body: string | null }>;

/**
 * serverTestCode に渡すコードの操作（渡さない call、fetch、公開の API を呼ぶと server_test_operation_unset の例外で、operation が操作の名前）
 * - api: 公開の API（操作 open の api）
 * - log: 渡さなければ何もしない
 */
export type ServerTestOperations = Readonly<{
  api?: (request: ServerTestApiRequest) => Response | Promise<Response>;
  call?: CodeOperations['call'];
  fetch?: CodeOperations['fetch'];
  log?: CodeOperations['log'];
}>;

/** 管理の API の経路の要求（caller は呼んだ人で、省くと人のない呼び出し） */
export type ServerTestRequestInit = RequestInit & Readonly<{ caller?: AppCaller }>;
/** 公開の API の経路の要求（endUser はエンドユーザーの代理の本人で、省くと本人のない呼び出し） */
export type ServerTestDeliveryInit = RequestInit & Readonly<{ endUser?: AppDeliveryEndUser | null }>;

/**
 * 試験のコード（配る入口と同じ appServerCode の変換を、偽の操作の上で呼ぶ）
 * - code と operations: 変換したコードと渡す操作（ほかの種類の呼び出しは code(call, operations) で呼ぶ）
 * - request(route, init?)、deliver(route, init?): 管理の API と公開の API の経路（route は /v0/apps/<短い名前> からの相対）
 * - provide(port, method, input): コアが呼ぶポートの操作（input は JSON にする値か、multipart の FormData）
 * - screen(apiOrigin?): エンドユーザーの画面の部品の要求
 * - check(name, input): 保存と公開の前の検査
 */
export type ServerTestCode = Readonly<{
  code: CodeHandler;
  operations: CodeOperations;
  request: (route: string, init?: ServerTestRequestInit) => Promise<Response>;
  deliver: (route: string, init?: ServerTestDeliveryInit) => Promise<Response>;
  provide: (port: string, method: string, input: unknown) => Promise<Response>;
  screen: (apiOrigin?: string) => Promise<Response>;
  check: (name: string, input: unknown) => Promise<CodeChecked>;
}>;

const APP_ORIGIN = 'https://app.invalid';
const API_ORIGIN = 'https://api.invalid';
const SCREEN_API_ORIGIN = 'https://api.example.jp';

const operationUnset = (operation: string): never => {
  throw Object.assign(new Error('server_test_operation_unset'), { operation });
};

/** 操作 open('api', …) の入力（コードが組む { method, path, headers, body }） */
function apiRequestOf(input: unknown): ServerTestApiRequest {
  if (typeof input !== 'object' || input === null || !('method' in input) || !('path' in input) || typeof input.method !== 'string' || typeof input.path !== 'string') throw new Error('server_test_api_input_invalid');
  const headers = new Headers('headers' in input && Array.isArray(input.headers) ? input.headers : []);
  const body = 'body' in input && typeof input.body === 'string' ? input.body : null;
  return { method: input.method, path: input.path, url: new URL(`${API_ORIGIN}${input.path}`), headers, body };
}

const responseOf = async (answer: ReturnType<CodeHandler>): Promise<Response> => {
  const response = await answer;
  if (!(response instanceof Response)) throw new Error('server_test_response_expected');
  return response;
};

/**
 * サーバー（AppServer<typeof app>）を、配る入口と同じ変換（appServerCode）で偽の操作の上で呼ぶ
 * - 公開の API は operations.api の偽、外への要求は operations.fetch、同意した操作は operations.call
 * - 応答でない答え（検査の答え）を返す呼び出しは server_test_response_expected、検査で検査の答えでなければ server_test_checked_expected の例外
 */
export function serverTestCode<A extends AppDefinition, P extends AppServerParts<A>>(
  server: Omit<AppServer<A>, 'create'> & Readonly<{ create(ctx: AppServerContext<A>): P & UnexpectedHandlers<P, A> }>,
  { api, call, fetch, log }: ServerTestOperations = {},
): ServerTestCode {
  const code = appServerCode<A, P>(server);
  const operations: CodeOperations = {
    call: call ?? (async (name) => operationUnset(name)),
    open: async (name, input) => (name === 'api' && api ? api(apiRequestOf(input)) : operationUnset(`open:${name}`)),
    fetch: fetch ?? (async () => operationUnset('fetch')),
    log: log ?? (async () => {}),
  };
  const routeUrl = (route: string) => `${APP_ORIGIN}${API_BASE}/apps/${server.app.name}${route}`;
  return {
    code,
    operations,
    request: (route, { caller, ...init } = {}) => responseOf(code({ trigger: 'request', ...(caller && { caller }), request: new Request(routeUrl(route), init) }, operations)),
    deliver: (route, { endUser = null, ...init } = {}) => responseOf(code({ trigger: 'request', delivery: { end_user: endUser }, request: new Request(routeUrl(route), init) }, operations)),
    provide: (port, method, input) => {
      const init = input instanceof FormData ? { body: input } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) };
      return responseOf(code({ trigger: 'request', provide: { port, method }, request: new Request(routeUrl(`/.ports/${port}/${method}`), { method: 'POST', ...init }) }, operations));
    },
    screen: (apiOrigin = SCREEN_API_ORIGIN) => responseOf(code({ trigger: 'request', screen: { api_origin: apiOrigin }, request: new Request(`${APP_ORIGIN}/`) }, operations)),
    check: async (name, input) => {
      const answer = await code({ trigger: 'check', name, input }, operations);
      if (answer instanceof Response || !('issues' in answer)) throw new Error('server_test_checked_expected');
      return answer;
    },
  };
}
