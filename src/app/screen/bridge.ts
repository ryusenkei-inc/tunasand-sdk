/* remote DOM の画面の中の橋渡しの文脈（公開の入口は remote.ts）
   - 編集中のレコードの値は橋渡しが最後の知らせ values を持ち、useValues が描画の始まりで読む（描画の前に来た値も失わない） */
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ComponentType, createContext, createElement, type ReactElement, useCallback, useContext, useState, useSyncExternalStore } from 'react';
import { type Bridge, BridgeConnectError } from '../bridge/port.ts';
import type { BridgeRecordEdit } from '../bridge/protocol.ts';

const BridgeOf = createContext<Bridge | null>(null);

/** 画面の中の橋渡し（API の依頼、知らせ、確認、移動、文脈。startRemoteScreens の画面の中だけ） */
export function useBridge(): Bridge {
  const bridge = useContext(BridgeOf);
  if (!bridge) throw new BridgeConnectError('outside of a remote screen');
  return bridge;
}

/**
 * 編集中のレコードの値（パネルと項目の入力だけ。最後に受けた知らせ values の値で、知らせのたびに描き直す）
 * - 描画の前に届いた値も最初の描画で読める。まだ受けていなければ null
 */
export function useValues(): Readonly<Record<string, unknown>> | null {
  const bridge = useBridge();
  const subscribe = useCallback((notify: () => void) => bridge.on('values', notify), [bridge]);
  const snapshot = () => bridge.values;
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** 編集中のレコードの状態（知らせ values の record。編集の画面とその項目の入力だけ、受ける前は null） */
export function useRecordEdit(): BridgeRecordEdit | null {
  const bridge = useBridge();
  const subscribe = useCallback((notify: () => void) => bridge.on('values', notify), [bridge]);
  const snapshot = () => bridge.record;
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/**
 * メニューのページとアプリの設定の下のパス（先頭の / なし）と、パスを移す関数
 * - ワークスペースの側の移動（戻る、ListDetailItem のリンク）の知らせ route のたびに描き直す
 * - 移す関数は橋渡しの history でワークスペースの URL に写す
 */
export function usePath(): readonly [string, (path: string) => void] {
  const bridge = useBridge();
  const [, setMoved] = useState(0);
  const subscribe = useCallback((notify: () => void) => bridge.on('route', notify), [bridge]);
  const snapshot = () => bridge.context.path;
  const path = useSyncExternalStore(subscribe, snapshot, snapshot);
  const move = (next: string) => void bridge.history(next).then(() => setMoved((n) => n + 1), () => undefined);
  return [path, move];
}

/** 橋渡しと画面のセッションの QueryClient を渡した画面の要素 */
export const screenElement = (bridge: Bridge, Screen: ComponentType, queryClient: QueryClient): ReactElement => createElement(BridgeOf.Provider, { value: bridge }, createElement(QueryClientProvider, { client: queryClient }, createElement(Screen)));
