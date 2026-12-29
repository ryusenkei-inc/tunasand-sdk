import { describe, expect, it } from 'vitest';
import { createFile, getSchema, listCollectionRecords, updateAppSettings } from '../gen/workspace/sdk.gen.ts';
import { DataApiError } from '../internal/apiClient.ts';
import { apiFailureResponse, callAppOperation } from './caller.ts';
import { createApiClient } from './client.ts';
import { API_BASE } from '../internal/apiBase.ts';

/* 生成の関数に渡すクライアント: /v0 からのパスとクエリ、本文、失敗の扱い */

/** 呼ばれたメソッドとパスと本文を記録し、応答を返すクライアント */
const apiOf = (answer: () => Response = () => Response.json({})) => {
  const calls: string[] = [];
  return { calls, api: { fetch: async (path: `${typeof API_BASE}/${string}`, init: RequestInit = {}) => (calls.push(`${init.method ?? 'GET'} ${path}${typeof init.body === 'string' ? ` ${init.body}` : ''}`), answer()) } };
};

describe('createApiClient', () => {
  it('生成の関数の要求を /v0 からのパスで送り、絞り込みは filter[key] の入れ子、配列は繰り返しにする', async () => {
    const { calls, api } = apiOf(() => Response.json({ data: [], next_cursor: null }));
    await listCollectionRecords({ client: createApiClient(api), path: { collection: 'posts' }, query: { perspective: 'latest', filter: { tag: ['a', 'b'], date: { gte: '2026-01-01' } }, ids: ['r1', 'r2'], limit: 10 } });
    expect(calls).toEqual([`GET ${API_BASE}/collections/posts/records?${new URLSearchParams([['perspective', 'latest'], ['filter[tag]', 'a'], ['filter[tag]', 'b'], ['filter[date][gte]', '2026-01-01'], ['ids', 'r1'], ['ids', 'r2'], ['limit', '10']])}`]);
  });

  it('JSON の本文を文字列で送り、応答の値を返す', async () => {
    const { calls, api } = apiOf(() => Response.json({ a: 1 }));
    expect(await updateAppSettings({ client: createApiClient(api), body: { a: 1 } })).toEqual({ a: 1 });
    expect(calls).toEqual([`PATCH ${API_BASE}/app/settings {"a":1}`]);
  });

  it('ファイルの作成は multipart/form-data の本文で送る', async () => {
    let sent: Request | undefined;
    const api = { fetch: async (path: `${typeof API_BASE}/${string}`, init: RequestInit = {}) => ((sent = new Request(`https://api.test${path}`, init)), Response.json({ id: 'f1' }, { status: 201 })) };
    expect(await createFile({ client: createApiClient(api), body: { file: new File(['a'], 'a.txt', { type: 'text/plain' }), audience: 'self' } })).toEqual({ id: 'f1' });
    const form = await sent!.formData();
    expect([sent!.method, new URL(sent!.url).pathname, form.get('audience'), (form.get('file') as File).name]).toEqual(['POST', `${API_BASE}/files`, 'self', 'a.txt']);
  });

  it('失敗は DataApiError で、apiFailureResponse が同じ状態と本文の応答にする', async () => {
    const body = JSON.stringify({ code: 'forbidden' });
    const { api } = apiOf(() => new Response(body, { status: 403 }));
    const failed = await getSchema({ client: createApiClient(api) }).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(DataApiError);
    expect((failed as DataApiError).code).toBe('forbidden');
    const res = apiFailureResponse(failed);
    expect([res.status, await res.text()]).toEqual([403, body]);
    expect(() => apiFailureResponse(new Error('x'))).toThrow('x');
  });

  it('callAppOperation はアプリの名前空間の下の経路を呼ぶ', async () => {
    const { calls, api } = apiOf(() => Response.json({ ok: true }));
    expect(await callAppOperation(api, 'blog', 'POST', '/steps', { id: 'r1' })).toEqual({ ok: true });
    expect(calls).toEqual([`POST ${API_BASE}/apps/blog/steps {"id":"r1"}`]);
  });
});
