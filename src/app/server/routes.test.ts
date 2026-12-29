import { describe, expect, it } from 'vitest';
import { DataApiError } from '../../internal/apiClient.ts';
import { appCollectionCan, getAppPermissions } from './routes.ts';
import { API_BASE } from '../../internal/apiBase.ts';

/** 呼ばれたメソッドとパスを記録し、パスごとの応答を返すクライアント */
const clientOf = (answer: (path: string, init: RequestInit) => Response) => {
  const calls: string[] = [];
  return { calls, client: { fetch: async (path: `${typeof API_BASE}/${string}`, init: RequestInit = {}) => (calls.push(`${init.method ?? 'GET'} ${path}`), answer(path, init)) } };
};

describe('アプリのサーバーの経路の補助', () => {
  it('appCollectionCan が /v0/schema の viewer_can を返し、コレクションがなければ空であること', async () => {
    const { calls, client } = clientOf(() => Response.json({ schema: { collections: [] }, revision: 1, viewer_can: { c1: ['record.list'] } }));
    expect([await appCollectionCan(client, 'c1'), await appCollectionCan(client, 'c2')]).toEqual([['record.list'], []]);
    expect(calls).toEqual([`GET ${API_BASE}/schema`, `GET ${API_BASE}/schema`]);
  });

  it('getAppPermissions が GET /v0/app/permissions にアカウントをクエリで送って権限の配列を返し、失敗は DataApiError であること', async () => {
    const sent: string[] = [];
    const client = {
      fetch: async (path: `${typeof API_BASE}/${string}`) => {
        sent.push(path);
        return sent.length === 1 ? Response.json({ permissions: [{ key: 'approve', delegable: false, held: true }] }) : new Response('{}', { status: 404 });
      },
    };
    expect(await getAppPermissions(client, 'acc 1')).toEqual([{ key: 'approve', delegable: false, held: true }]);
    expect(sent).toEqual([`${API_BASE}/app/permissions?account=acc+1`]);
    await expect(getAppPermissions(client, 'gone')).rejects.toBeInstanceOf(DataApiError);
  });
});
