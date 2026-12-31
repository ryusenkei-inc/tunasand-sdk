import type { AppDefinition, AppScope, AppServerContext } from '../server.ts';
import { memoryEvents, memoryFiles, memoryNotify, memoryState } from './ports.ts';
import { memoryRecords } from './records.ts';

/** 設定値 S とコレクションの型 C の定義（AppServerContext<typeof app> と同じ型になる） */
type Definition<S, C extends Record<never, never>> = AppDefinition<S, AppDefinition['routes'], AppDefinition['deliveryRoutes'], C>;

/** 試験の呼び出しの scope（口の偽は scope を読まない） */
export const testScope = (): AppScope => ({}) as AppScope;

/** 既定のサイトの設定（Asia/Tokyo、週の始まりは月曜） */
const TEST_SITE: AppServerContext['site'] = { id: 'site-test', name: 'test', timeZone: 'Asia/Tokyo', weekStart: 1 };

/**
 * サーバーの部品の create の引数（AppServerContext<typeof app>）を試験で組む
 * - ports で渡した口と値が先で、渡さない records、state、events、notify、files はメモリの口、site は TEST_SITE、settings は定義の設定の解釈に空の入力を通した値
 * - ほかの渡さない口を読むと、server_test_port_unset の例外（port が名前）。使う口だけを渡す
 */
export function serverTestContext<S, C extends Record<never, never> = Record<never, never>>(app: Definition<S, C>, ports: Partial<AppServerContext<Definition<S, C>>> = {}): AppServerContext<Definition<S, C>> {
  const settings = (): S => ports.settings ?? app.settings.parse({});
  const given: Partial<AppServerContext<Definition<S, C>>> = {
    records: memoryRecords<C>(),
    state: memoryState(),
    events: memoryEvents(),
    notify: memoryNotify(),
    files: memoryFiles(),
    site: TEST_SITE,
    settingsOf: async () => settings(),
    ...ports,
  };
  return new Proxy(given, {
    get: (target, key) => {
      if (key in target) return Reflect.get(target, key);
      if (key === 'settings') return settings();
      if (typeof key === 'symbol' || key === 'then') return undefined;
      throw Object.assign(new Error('server_test_port_unset'), { port: key });
    },
  }) as AppServerContext<Definition<S, C>>;
}
