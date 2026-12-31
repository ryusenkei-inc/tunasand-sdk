import type { AppEventsPort, AppFilesPort, AppHeldEvent, AppNotifyPort, AppNotifyRequest, AppRecordFilter, AppStatePort } from '../server.ts';

const ok = <T>(value: T) => ({ ok: true, value }) as const;

/**
 * メモリの state の口（試験の偽の口）
 * - 値は JSON にできる値で、渡した値と読んだ値は別のコピー。ないキーは null
 * - hold は同じ client の再取得を許し、ほかの client が持つレコードは held が false で holder にその client を返す
 */
export function memoryState(seed: Readonly<Record<string, unknown>> = {}): AppStatePort {
  const values = new Map(Object.entries(seed).map(([key, value]) => [key, structuredClone(value)]));
  const holders = new Map<string, string>();
  const read = (key: string) => structuredClone(values.get(key) ?? null);
  const holdKey = ({ collection, record }: Readonly<{ collection: string; record: string }>) => `${collection}/${record}`;
  return {
    get: async (_scope, key) => ok(read(key)),
    getMany: async (_scope, keys) => ok(Object.fromEntries(keys.map((key) => [key, read(key)]))),
    set: async (_scope, key, value) => (values.set(key, structuredClone(value)), ok(undefined)),
    delete: async (_scope, key) => (values.delete(key), ok(undefined)),
    hold: async (_scope, target) => {
      const holder = holders.get(holdKey(target));
      if (holder !== undefined && holder !== target.client) return ok({ held: false, holder });
      holders.set(holdKey(target), target.client);
      return ok({ held: true, holder: null });
    },
    release: async (_scope, target) => {
      if (holders.get(holdKey(target)) === target.client) holders.delete(holdKey(target));
      return ok(undefined);
    },
  };
}

/**
 * メモリの notify の口（試験の偽の口）
 * - 渡した配列に要求を足す。アカウントの宛先は全員 queued、@members は空の結果
 */
export function memoryNotify(requests: AppNotifyRequest[] = []): AppNotifyPort {
  return async (_scope, request) => {
    requests.push(request);
    return ok(request.accounts === '@members' ? [] : request.accounts.map((account) => ({ account, result: 'queued' }) as const));
  };
}

/**
 * メモリの events の口（試験の偽の口）
 * - holds は渡した判定（既定は常に成り立つ）、times はいつも null
 */
export function memoryEvents(holds: (event: AppHeldEvent, where?: AppRecordFilter) => boolean = () => true): AppEventsPort {
  return { holds: async (_scope, event, where) => holds(event, where), times: async () => null };
}

/**
 * メモリの files の口（試験の偽の口。キーは <コレクション>/<レコード>/<項目>）
 * - read は渡した実体（なければ null）、sign は https://files.example/<コレクション>/<レコード>/<項目>/<ファイル> を返す
 */
export function memoryFiles(files: Readonly<Record<string, Blob>> = {}): AppFilesPort {
  return {
    read: async (_scope, { collection, record, field }) => ok(files[`${collection}/${record}/${field}`] ?? null),
    sign: async (_scope, { collection, record, field, file }) => ok(`https://files.example/${collection}/${record}/${field}/${file}`),
  };
}
