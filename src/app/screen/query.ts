/* 画面の読みと書き込みの口（中は TanStack Query。公開の名前と型に TanStack を出さない）
   - QueryClient は画面のセッションごとに1つ（mountScreen が作り、screenElement が渡し、知らせ end で clear する）
   - 橋渡しの読みの key は ['tunasand.api', ...パスの区切り, { method, query, body }]。key が 'tunasand.' で始まる読みは SDK のもの
   - 読みは key の変化と画面の終わりで signal を取り消し、古い応答を捨てる */
import { hashKey, keepPreviousData, QueryClient, type QueryKey, useMutation, useMutationState, useQueries, useQuery, useQueryClient, type UseMutationOptions, type UseQueryOptions, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useId } from 'react';
import { DataApiError } from '../../internal/apiClient.ts';
import type { Bridge } from '../bridge/port.ts';
import type { BridgeApiMethod, BridgeCanArea, BridgeDisplayNameKind } from '../bridge/protocol.ts';
import { useBridge } from './bridge.ts';

/** 画面のセッションの QueryClient（再試行なし、見えない iframe なので画面の焦点で読み直さない） */
export const screenQueryClient = (): QueryClient => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

/** 部品の status の値 */
export type ScreenStatus = 'loading' | 'ready' | 'error';

/**
 * 読みの結果
 * - data: 最後に読めた値（失敗の後も前の値が残る）。error: 最後の失敗（2xx 以外の応答は DataApiError）
 * - status: 部品の status に渡す値。失敗は error、読む前と key を変えて前の値を出している間は loading。同じ key の読み直しは ready のまま fetching
 * - refetch: 読み直す。set: 値を書き換える（楽観的な更新。次の読みで読んだ値に戻る）
 */
export type Read<T> = Readonly<{
  data: T | undefined;
  error: Error | null;
  status: ScreenStatus;
  fetching: boolean;
  refetch: () => void;
  set: (update: T | ((current: T | undefined) => T)) => void;
}>;

/** 複数の読みをまとめた status（1つでも失敗なら error、なければ1つでも loading なら loading、なければ ready。読みがなければ ready） */
export const readsStatusOf = (reads: readonly Readonly<{ status: ScreenStatus }>[]): ScreenStatus =>
  reads.some((read) => read.status === 'error') ? 'error' : reads.some((read) => read.status === 'loading') ? 'loading' : 'ready';

/** 読みの指定（enabled が false の間は読まない。keepPrevious は key を変えた後も読めるまで前の値を出す。refetchInterval はミリ秒の周期の読み直し） */
export type ReadOptions = Readonly<{ enabled?: boolean; keepPrevious?: boolean; refetchInterval?: number }>;

/** 問い合わせの値（配列は同じ名前を並べる。undefined は送らない） */
export type ApiQuery = Readonly<Record<string, string | number | boolean | readonly (string | number | boolean)[] | undefined>>;

/** 橋渡しの API の読みの問い合わせ（path は /api/ の下で ? を含めない。POST は :query、:count、検索などの読み取り） */
export type ApiRequest = Readonly<{ method?: 'GET' | 'POST'; path: string; query?: ApiQuery; body?: unknown }>;

/** 橋渡しの API の読み */
export type ApiReadOptions = ReadOptions & ApiRequest;

/** 押した時の読み（cached が true なら同じ key の読めた値があるとき読まずにその値を返す。なければ常に読む） */
export type ApiFetchOptions = ApiRequest & Readonly<{ cached?: boolean }>;

/** 押した時の読み（読んだ値は同じ key の useApiRead に反映され、失敗は DataApiError で拒む。画面の終わりで取り消す） */
export type ApiFetch = <T = unknown>(read: ApiFetchOptions) => Promise<T>;

/** 書き込みの指定（path は入力から作ってよい。本文は body、なければ入力（DELETE は本文を送らない）。invalidates は成功の後に読み直すパスの前方一致で、なければセッションのすべての読み） */
export type ApiWriteOptions<I> = Readonly<{ method: Exclude<BridgeApiMethod, 'GET'>; path: string | ((input: I) => string); body?: (input: I) => unknown; invalidates?: readonly string[] }>;

/** 書き込み（run は応答の本文を返し、失敗は DataApiError で拒む。pending は run が1つでも動いている間、pendingOf(input) は同じ入力（構造が等しい）の run が動いている間（行ごとの操作の実行中）、error は最後の失敗） */
export type Write<I, T> = Readonly<{ run: (input: I) => Promise<T>; pending: boolean; pendingOf: (input: I) => boolean; error: Error | null }>;

/** パスの key の区切り（最後の区切りの :verb は分け、区切りごとに復号する） */
function pathKeyOf(path: string): string[] {
  const segments = path.split('/').filter(Boolean);
  const last = segments.pop();
  if (last === undefined) return [];
  const verb = last.indexOf(':');
  return [...segments, ...(verb > 0 ? [last.slice(0, verb), last.slice(verb)] : [last])].map(decodeURIComponent);
}

/** 橋渡しの読みの key */
export const apiReadKey = ({ method = 'GET', path, query, body }: ApiRequest): QueryKey => ['tunasand.api', ...pathKeyOf(path), { method, query, body }];

function searchOf(query: ApiQuery): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(name, String(v));
  return params.size ? `?${params}` : '';
}

/** 橋渡しの API の依頼の本文（2xx 以外は DataApiError） */
function apiBodyOf<T>(bridge: Bridge, method: BridgeApiMethod, path: string, body: unknown, signal?: AbortSignal): Promise<T>;
// 本文の形 T は、呼ぶ側が経路の応答の型から決める
async function apiBodyOf(bridge: Bridge, method: BridgeApiMethod, path: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
  const res = await bridge.request({ method, path, ...(body !== undefined && { body }), ...(signal && { signal }) });
  if (res.status < 200 || res.status >= 300) throw new DataApiError(`${method} ${path}`, res.status, res.body === undefined ? '' : JSON.stringify(res.body));
  return res.body;
}

const queryOf = <T>(queryKey: QueryKey, load: (signal: AbortSignal) => Promise<T>, { enabled = true, keepPrevious = false, refetchInterval }: ReadOptions): UseQueryOptions<T, Error, T, QueryKey> => ({
  queryKey,
  queryFn: ({ signal }) => load(signal),
  enabled,
  ...(keepPrevious && { placeholderData: keepPreviousData }),
  ...(refetchInterval !== undefined && { refetchInterval }),
});

const apiLoadOf = <T>(bridge: Bridge, read: ApiRequest) => (signal?: AbortSignal): Promise<T> => apiBodyOf<T>(bridge, read.method ?? 'GET', `${read.path}${searchOf(read.query ?? {})}`, read.body, signal);

/** 橋渡しの API の読みの指定 */
export const apiQueryOf = <T>(bridge: Bridge, read: ApiReadOptions): UseQueryOptions<T, Error, T, QueryKey> => queryOf<T>(apiReadKey(read), apiLoadOf<T>(bridge, read), read);

/** 橋渡しの API の押した時の読み（同じ key の読みと保持を共にする。signal を渡さないので、同じ key の読みが外れても取り消さず、画面の終わりの clear で拒む） */
export const apiFetchOf = (bridge: Bridge, client: QueryClient): ApiFetch => (read) =>
  client.fetchQuery({ queryKey: apiReadKey(read), queryFn: () => apiLoadOf(bridge, read)(), staleTime: read.cached ? Infinity : 0 });

const readOf = <T>(result: UseQueryResult<T, Error>, client: QueryClient, queryKey: QueryKey): Read<T> => ({
  data: result.data,
  error: result.error,
  status: result.isError ? 'error' : result.isPending || result.isPlaceholderData ? 'loading' : 'ready',
  fetching: result.isFetching,
  refetch: () => void result.refetch(),
  set: (update) => void client.setQueryData<T>(queryKey, update),
});

/** 関数の読み（橋渡しの API の外の読み。key はアプリの '[資源の名前, ...引数]'、load は signal を依頼に渡す） */
export function useRead<T>(key: readonly unknown[], load: (signal: AbortSignal) => Promise<T>, options: ReadOptions = {}): Read<T> {
  const query = queryOf(key, load, options);
  return readOf(useQuery(query), useQueryClient(), key);
}

/** 橋渡しの API の読み */
export function useApiRead<T = unknown>(read: ApiReadOptions): Read<T> {
  const query = apiQueryOf<T>(useBridge(), read);
  return readOf(useQuery(query), useQueryClient(), query.queryKey);
}

/** 橋渡しの API の押した時の読み（イベントの中で1回読み、結果を待つ） */
export function useApiFetch(): ApiFetch {
  const bridge = useBridge();
  const client = useQueryClient();
  return useCallback(apiFetchOf(bridge, client), [bridge, client]);
}

/** 橋渡しの API の読みを並べる（レコードごとの GET など。結果は reads と同じ順） */
export function useApiReads<T = unknown>(reads: readonly ApiReadOptions[]): readonly Read<T>[] {
  const bridge = useBridge();
  const client = useQueryClient();
  const queries = reads.map((read) => apiQueryOf<T>(bridge, read));
  return useQueries({ queries }).map((result, i) => readOf(result, client, queries[i]!.queryKey));
}

/** 橋渡しの API の書き込みの指定（成功の後に invalidates の読みを読み直し、読み直すまで終わらない） */
export const apiWriteOf = <I, T>(bridge: Bridge, client: QueryClient, { method, path, body, invalidates }: ApiWriteOptions<I>): UseMutationOptions<T, Error, I> => ({
  mutationFn: (input) => apiBodyOf<T>(bridge, method, typeof path === 'string' ? path : path(input), body ? body(input) : method === 'DELETE' ? undefined : input),
  onSuccess: () => (invalidates ? Promise.all(invalidates.map((p) => client.invalidateQueries({ queryKey: ['tunasand.api', ...pathKeyOf(p)] }))) : client.invalidateQueries()),
});

/** 橋渡しの API の書き込み */
export function useApiWrite<I = void, T = unknown>(options: ApiWriteOptions<I>): Write<I, T> {
  const mutationKey = ['tunasand.write', useId()];
  const mutation = useMutation({ ...apiWriteOf<I, T>(useBridge(), useQueryClient(), options), mutationKey });
  const running = useMutationState({ filters: { mutationKey, status: 'pending' }, select: (pending) => pending.state.variables });
  return { run: mutation.mutateAsync, pending: running.length > 0, pendingOf: (input) => running.some((variables) => hashKey([variables]) === hashKey([input])), error: mutation.error };
}

const sorted = <T extends string>(values: readonly T[]): T[] => [...new Set(values)].sort();

/** ID の表示名（ids が空なら読まない。key は ['tunasand.displayNames', kind, 並べた ids]。ids が変わる間は前の名前を出す） */
export function useDisplayNames(ids: readonly string[], { kind = 'end_user' }: Readonly<{ kind?: BridgeDisplayNameKind }> = {}): Read<Readonly<Record<string, string>>> {
  const bridge = useBridge();
  const unique = sorted(ids);
  return useRead(['tunasand.displayNames', kind, unique], (signal) => bridge.displayNames(unique, { kind, signal }), { enabled: unique.length > 0, keepPrevious: true });
}

/** 見ている人が操作できる領域（key は ['tunasand.can', 並べた areas]） */
export function useCan(areas: readonly BridgeCanArea[]): Read<readonly BridgeCanArea[]> {
  const bridge = useBridge();
  const unique = sorted(areas);
  return useRead(['tunasand.can', unique], (signal) => bridge.can(unique, { signal }));
}
