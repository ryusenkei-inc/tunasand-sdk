import { describe, expect, it } from 'vitest';
import type { CodeOperations } from '../app/code.ts';
import { provideOperations } from '../site/operations.ts';
import { createSelfClient } from '../site/end-users.ts';
import { createDeliveryClient } from './client.ts';
import { hostedDelivery } from './hosted.ts';

/** 配信の操作の入力を記録し、決めた応答を返す操作 */
function recording(answer: () => Response = () => Response.json({ data: [], next_cursor: null }, { headers: { etag: '"e"' } })) {
  const opened: [string, unknown][] = [];
  const operations: CodeOperations = {
    call: async () => { throw new Error('unused'); },
    open: async (name, input) => (opened.push([name, input]), answer()),
    fetch: async () => { throw new Error('unused'); },
    log: async () => undefined,
  };
  return { opened, operations };
}

describe('ホスティングでの配信 API の接続', () => {
  it('接続を省いたクライアントは、今の呼び出しの配信の操作で呼ぶ（クライアントは呼び出しの外で作ってよい）', async () => {
    const client = createDeliveryClient(undefined, { perspective: 'latest' });
    const { opened, operations } = recording();
    const page = await provideOperations(operations, () => client.page('/collections/news/records', { limit: 5 }));
    expect(page).toEqual({ data: [], next_cursor: null });
    expect(opened).toEqual([['delivery', { method: 'GET', path: '/collections/news/records?limit=5&perspective=latest', headers: [], body: null }]]);
  });

  it('許可したヘッダーだけを送り、Authorization を捨てる。FormData と URLSearchParams はフォームの形の本文にする', async () => {
    const { opened, operations } = recording(() => new Response('{}', { status: 201 }));
    const delivery = hostedDelivery();
    const form = new FormData();
    form.append('message', '本文');
    await provideOperations(operations, async () => {
      await delivery('/collections/news/records', { headers: { authorization: 'Bearer x', 'if-none-match': '"e"' } });
      await delivery('/forms/inquiry', { method: 'post', body: form });
      await delivery('/forms/inquiry', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"message":"a"}' });
    });
    expect(opened.map(([, input]) => input)).toEqual([
      { method: 'GET', path: '/collections/news/records', headers: [['if-none-match', '"e"']], body: null },
      { method: 'POST', path: '/forms/inquiry', headers: [['content-type', 'application/x-www-form-urlencoded;charset=UTF-8'], ['idempotency-key', expect.any(String)]], body: 'message=%E6%9C%AC%E6%96%87' },
      { method: 'POST', path: '/forms/inquiry', headers: [['content-type', 'application/json'], ['idempotency-key', expect.any(String)]], body: '{"message":"a"}' },
    ]);
  });

  it('本人のレコードのクライアントも、既定は配信の操作', async () => {
    const { opened, operations } = recording(() => Response.json({ data: [], next_cursor: null }));
    await provideOperations(operations, () => createSelfClient().list('progress', 'm1'));
    expect(opened).toEqual([['delivery', { method: 'GET', path: '/collections/progress/records', headers: [['tunasand-end-user', 'm1']], body: null }]]);
  });

  it('呼び出しの外と、終わった呼び出しの後は使えない', async () => {
    const delivery = hostedDelivery();
    await expect(delivery('/collections')).rejects.toThrow('operations_outside_call');
    const { later } = await provideOperations(recording().operations, async () => ({ later: new Promise((done) => setTimeout(done, 5)).then(() => delivery('/collections')) }));
    await expect(later).rejects.toMatchObject({ code: 'closed' });
  });
});
