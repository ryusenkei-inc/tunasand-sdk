import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BRIDGE_NAMESPACE, BRIDGE_VERSION, type BridgeContext } from '../bridge/protocol.ts';
import { type Bridge, type BridgeWindow, connectBridgePort } from '../bridge/port.ts';
import { screenElement } from './bridge.ts';
import { queryOptions, screenQueryClient, screenStatusOf, useCan, useDisplayNames } from './query.ts';

const context: BridgeContext = { version: 2, project: 'p', embed: { id: 'e', label: 'e' }, slot: 'page', collection: null, record: null, path: '', account: { id: 'a' }, locale: 'ja', region: { currency: 'jpy', timeZone: 'Asia/Tokyo' }, theme: { scheme: 'light', tokens: {} }, dialog: null, records: [] };

/** ワークスペースの代わり（受けた依頼を記録し、応答は reply で返す）と、つないだ橋渡し */
async function connectedBridge() {
  const listeners = new Set<(e: MessageEvent) => void>();
  const hellos: Readonly<Record<string, unknown>>[] = [];
  const parent = { postMessage: (message: unknown) => void hellos.push(message as Record<string, unknown>) };
  const win: BridgeWindow = { parent, addEventListener: (_t, l) => void listeners.add(l), removeEventListener: (_t, l) => void listeners.delete(l) };
  const connecting = connectBridgePort({ window: win, autoResize: false });
  const channel = new MessageChannel();
  for (const l of [...listeners]) l({ origin: 'https://workspace.example.jp', source: parent, data: { ns: BRIDGE_NAMESPACE, v: BRIDGE_VERSION, kind: 'init', nonce: hellos[0]?.nonce, context }, ports: [channel.port2] } as unknown as MessageEvent);
  const bridge = await connecting;
  const received: { id: number; kind: string; payload: { path?: string } }[] = [];
  channel.port1.onmessage = (e: MessageEvent<(typeof received)[number]>) => void received.push(e.data);
  const reply = (path: string, body: unknown) => channel.port1.postMessage({ ns: BRIDGE_NAMESPACE, v: BRIDGE_VERSION, id: received.find((m) => m.payload.path === path)!.id, ok: true, result: { status: 200, body } });
  const settled = () => new Promise((resolve) => setTimeout(resolve, 10));
  const close = () => {
    bridge.close();
    channel.port1.close();
  };
  return { bridge, reply, settled, close };
}

const bodyOf = (bridge: Bridge, path: string) => queryOptions({ queryKey: [path], queryFn: async ({ signal }) => (await bridge.request({ method: 'GET', path, signal })).body });

describe('画面の読み（queryOptions と橋渡しの signal）', () => {
  it('keyを変えた後に古い応答が来ても新しい値のままであること', async () => {
    const { bridge, reply, settled, close } = await connectedBridge();
    const client = screenQueryClient();
    const observer = new QueryObserver(client, bodyOf(bridge, '/api/a'));
    const unsubscribe = observer.subscribe(() => undefined);
    await settled();
    observer.setOptions(bodyOf(bridge, '/api/b'));
    await settled();
    reply('/api/b', 'b');
    await settled();
    reply('/api/a', 'a');
    await settled();
    expect(observer.getCurrentResult()).toMatchObject({ status: 'success', data: 'b' });
    expect(client.getQueryData(['/api/a'])).toBeUndefined();
    unsubscribe();
    client.clear();
    close();
  });

  it('QueryClientの既定は再試行せず、画面の焦点で読み直さないこと', async () => {
    expect(screenQueryClient().getDefaultOptions().queries).toMatchObject({ retry: false, refetchOnWindowFocus: false });
    const client = screenQueryClient();
    let calls = 0;
    const observer = new QueryObserver(client, { queryKey: ['failing'], queryFn: () => Promise.reject(new Error(`failed ${++calls}`)) });
    const failed = new Promise<Error | null>((resolve) => observer.subscribe((result) => result.isError && resolve(result.error)));
    expect((await failed)?.message).toBe('failed 1');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toBe(1);
    client.clear();
  });
});

describe('screenStatusOf', () => {
  it('失敗はerror、読み込み中とkeyを変えて前の値を出している間はloading、それ以外はreadyであること', () => {
    const result = (isError: boolean, isPending: boolean, isPlaceholderData: boolean) => screenStatusOf({ isError, isPending, isPlaceholderData });
    expect(result(true, false, false)).toBe('error');
    expect(result(false, true, false)).toBe('loading');
    expect(result(false, false, true)).toBe('loading');
    expect(result(false, false, false)).toBe('ready');
  });
});

describe('useDisplayNames と useCan', () => {
  const bridge = { displayNames: () => Promise.reject(new Error('unused')), can: () => Promise.reject(new Error('unused')) } as unknown as Bridge;

  it('idsを重複なく並べ、kindの既定をend_userにしたkeyで読むこと', () => {
    const client = screenQueryClient();
    client.setQueryData(['tunasand.displayNames', 'end_user', ['a', 'b']], { a: 'A', b: 'B' });
    client.setQueryData(['tunasand.displayNames', 'account', ['x']], { x: 'X' });
    const Names = ({ ids, kind }: Readonly<{ ids: string[]; kind?: 'account' }>) => {
      const names = useDisplayNames(ids, kind ? { kind } : {});
      return createElement('p', null, `${screenStatusOf(names)}:${JSON.stringify(names.data)}`);
    };
    expect(renderToStaticMarkup(screenElement(bridge, () => createElement(Names, { ids: ['b', 'a', 'b'] }), client))).toBe('<p>ready:{&quot;a&quot;:&quot;A&quot;,&quot;b&quot;:&quot;B&quot;}</p>');
    expect(renderToStaticMarkup(screenElement(bridge, () => createElement(Names, { ids: ['x'], kind: 'account' }), client))).toBe('<p>ready:{&quot;x&quot;:&quot;X&quot;}</p>');
  });

  it('idsが空のときは読まず、loadingのままであること', () => {
    const Names = () => createElement('p', null, screenStatusOf(useDisplayNames([])));
    expect(renderToStaticMarkup(screenElement(bridge, Names, screenQueryClient()))).toBe('<p>loading</p>');
  });

  it('areasを並べたkeyで読むこと', () => {
    const client = screenQueryClient();
    client.setQueryData(['tunasand.can', ['admin', 'settings:apps']], ['admin']);
    const Can = () => createElement('p', null, (useCan(['settings:apps', 'admin']).data ?? []).join());
    expect(renderToStaticMarkup(screenElement(bridge, Can, client))).toBe('<p>admin</p>');
  });
});
