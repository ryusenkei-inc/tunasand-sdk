import type { AppDefinition, AppScope, AppServerContext } from '../server.ts';
import { newAppScope } from '../server/scope.ts';
import { memoryEvents, memoryFiles, memoryNotify, memoryState } from './ports.ts';
import { memoryRecords } from './records.ts';

/** 設定値 S とコレクションの型 C の定義（AppServerContext<typeof app> と同じ型になる） */
type Definition<S, C extends Record<never, never>> = AppDefinition<S, AppDefinition['routes'], AppDefinition['deliveryRoutes'], C>;

/** 口でない文脈の値（一部にせず、そのまま渡す） */
const CONTEXT_VALUES = ['settings', 'site', 'schema'] as const;
type ContextValue = (typeof CONTEXT_VALUES)[number];
const contextValues = new Set<string>(CONTEXT_VALUES);

/** 口のメソッドの一部（入れ子の口も一部。関数の口はそのまま） */
type PortPart<P> = P extends (...args: never[]) => unknown ? P : { readonly [K in keyof P]?: PortPart<P[K]> };

/** serverTestContext に渡す口と値（AppServerContext<A> の口ごとにメソッドの一部、settings、site、schema は値のまま） */
export type ServerTestPorts<A extends AppDefinition = AppDefinition> = { readonly [K in keyof AppServerContext<A>]?: K extends ContextValue ? AppServerContext<A>[K] : PortPart<AppServerContext<A>[K]> };

/** 試験の呼び出しの scope（口の偽は scope を読まない） */
export const testScope = (): AppScope => newAppScope();

/** 既定のサイトの設定（Asia/Tokyo、週の始まりは月曜） */
const TEST_SITE: AppServerContext['site'] = { id: 'site-test', name: 'test', time_zone: 'Asia/Tokyo', week_start: 1 };

const portUnset = (detail: Readonly<{ port: string; method?: string }>): never => {
  throw Object.assign(new Error('server_test_port_unset'), detail);
};

const isPort = (value: unknown): value is object => typeof value === 'object' && value !== null && !Array.isArray(value);

/** 渡したメソッドだけを持つ口（入れ子の口も同じ。渡さないメソッドを読むと server_test_port_unset で、method は口の中の道） */
function portPartOf(port: string, given: object, path: readonly string[] = []): object {
  const nested = Object.entries(given).flatMap(([key, value]) => (isPort(value) ? [[key, portPartOf(port, value, [...path, key])]] : []));
  return new Proxy(
    { ...given, ...Object.fromEntries(nested) },
    {
      get: (target, key) => {
        if (typeof key === 'symbol' || key === 'then' || key in target) return Reflect.get(target, key);
        return portUnset({ port, method: [...path, key].join('.') });
      },
    },
  );
}

/**
 * サーバーの部品の create の引数（AppServerContext<typeof app>）を試験で組む
 * - ports で渡した口と値が先で、渡さない records、state、events、notify、files はメモリの口、site は TEST_SITE、settings は定義の設定の解釈に空の入力を通した値
 * - 口はメソッドの一部を渡せ（入れ子の mail.domains ほかも一部）、渡さないメソッドを読むと server_test_port_unset の例外（port が口、method が口の中の道）
 * - ほかの渡さない口を読むと、server_test_port_unset の例外（port が名前）。使う口だけを渡す
 */
export function serverTestContext<S, C extends Record<never, never> = Record<never, never>>(app: Definition<S, C>, ports?: ServerTestPorts<Definition<S, C>>): AppServerContext<Definition<S, C>>;
// 渡さない口とメソッドは読んだ時に例外にするので、型は AppServerContext のままにする
export function serverTestContext<S>(app: Definition<S, Record<never, never>>, ports: ServerTestPorts<Definition<S, Record<never, never>>> = {}): unknown {
  const settings = (): S => ports.settings ?? app.settings.parse({});
  const given: ServerTestPorts<Definition<S, Record<never, never>>> = {
    records: memoryRecords(),
    state: memoryState(),
    events: memoryEvents(),
    notify: memoryNotify(),
    files: memoryFiles(),
    site: TEST_SITE,
    settingsOf: async () => settings(),
    ...ports,
  };
  const context = Object.fromEntries(Object.entries(given).map(([key, value]) => [key, !contextValues.has(key) && isPort(value) ? portPartOf(key, value) : value]));
  return new Proxy(context, {
    get: (target, key) => {
      if (key in target) return Reflect.get(target, key);
      if (key === 'settings') return settings();
      if (typeof key === 'symbol' || key === 'then') return undefined;
      return portUnset({ port: key });
    },
  });
}
