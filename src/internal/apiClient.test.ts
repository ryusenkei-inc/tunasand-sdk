import { describe, expect, it } from 'vitest';
import { type ApiMethod, apiSend } from './apiClient.ts';

describe('apiSend', () => {
  const sent = async (method: ApiMethod, json?: string) => {
    const seen: RequestInit[] = [];
    await apiSend({ fetch: async (_path, init) => (seen.push(init!), new Response()) }, method, '/v0/x', json);
    return seen[0]!;
  };

  it('GET でない要求は Idempotency-Key を持ち、GET は持たないこと', async () => {
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE'] as const) expect(new Headers((await sent(method)).headers).get('idempotency-key')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Headers((await sent('GET')).headers).has('idempotency-key')).toBe(false);
  });

  it('呼ぶたびに新しい鍵を作ること', async () => {
    expect(new Headers((await sent('POST')).headers).get('idempotency-key')).not.toBe(new Headers((await sent('POST')).headers).get('idempotency-key'));
  });

  it('本文があれば JSON として送ること', async () => {
    const init = await sent('POST', '{"a":1}');
    expect([new Headers(init.headers).get('content-type'), init.body]).toEqual(['application/json', '{"a":1}']);
  });
});
