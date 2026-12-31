/* 画面の読み（TanStack Query）
   - QueryClient は画面のセッションごとに1つ（mountScreen が作り、screenElement が渡し、知らせ end で clear する）
   - key が 'tunasand.' で始まる読みは SDK のもの。アプリの key は '[資源の名前, ...引数]' にする */
import { keepPreviousData, QueryClient, skipToken, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { BridgeCanArea, BridgeDisplayNameKind } from '../bridge/protocol.ts';
import { useBridge } from './bridge.ts';

export { keepPreviousData, queryOptions, skipToken, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
export type { QueryClient, QueryKey, UseMutationOptions, UseMutationResult, UseQueryOptions, UseQueryResult } from '@tanstack/react-query';

/** 画面のセッションの QueryClient（再試行なし、見えない iframe なので画面の焦点で読み直さない） */
export const screenQueryClient = (): QueryClient => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

/** 部品の status の値 */
export type ScreenStatus = 'loading' | 'ready' | 'error';

/** 読みの結果を部品の status にする（失敗を先に見る。読み込み中と、key を変えて前の値を出している間は loading。同じ key の読み直しは ready のまま） */
export const screenStatusOf = (result: Readonly<{ isError: boolean; isPending: boolean; isPlaceholderData: boolean }>): ScreenStatus => (result.isError ? 'error' : result.isPending || result.isPlaceholderData ? 'loading' : 'ready');

const sorted = <T extends string>(values: readonly T[]): T[] => [...new Set(values)].sort();

/** ID の表示名（ids が空なら読まない。key は ['tunasand.displayNames', kind, 並べた ids]。ids が変わる間は前の名前を出す） */
export function useDisplayNames(ids: readonly string[], { kind = 'end_user' }: Readonly<{ kind?: BridgeDisplayNameKind }> = {}): UseQueryResult<Readonly<Record<string, string>>> {
  const bridge = useBridge();
  const unique = sorted(ids);
  return useQuery({
    queryKey: ['tunasand.displayNames', kind, unique],
    queryFn: unique.length ? ({ signal }) => bridge.displayNames(unique, { kind, signal }) : skipToken,
    placeholderData: keepPreviousData,
  });
}

/** 見ている人が操作できる領域（key は ['tunasand.can', 並べた areas]） */
export function useCan(areas: readonly BridgeCanArea[]): UseQueryResult<readonly BridgeCanArea[]> {
  const bridge = useBridge();
  const unique = sorted(areas);
  return useQuery({ queryKey: ['tunasand.can', unique], queryFn: ({ signal }) => bridge.can(unique, { signal }) });
}
