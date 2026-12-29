import { describe, expect, it } from 'vitest';
import { accountClientOf } from './accountClient.ts';
import { API_BASE } from './apiBase.ts';

describe('accountClientOf', () => {
  it('TUNASAND_WORKSPACE_URL は末尾の /v0 の有無によらず、経路を /v0 から1回だけ付ける', async () => {
    for (const url of ['https://workspace.example.jp', 'https://workspace.example.jp/', `https://workspace.example.jp${API_BASE}`, `https://workspace.example.jp${API_BASE}/`]) {
      const seen: string[] = [];
      const client = await accountClientOf({ TUNASAND_WORKSPACE_URL: url, TUNASAND_ACCOUNT_TOKEN: 'tns_ut_x' }, async (input) => (seen.push(input instanceof Request ? input.url : String(input)), new Response('{}')));
      if ('error' in client) throw new Error(client.error);
      await client.fetch(`${API_BASE}/me`);
      expect(seen).toEqual([`https://workspace.example.jp${API_BASE}/me`]);
    }
  });
});
