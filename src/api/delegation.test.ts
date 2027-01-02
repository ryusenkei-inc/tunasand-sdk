import { describe, expect, it } from 'vitest';
import { exchangeDelegation, exchangeSessionToken } from './delegation.ts';

const part = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ISSUER = 'https://pc--api.example.jp';
const tokenWith = (prefix: string) => `${prefix}${part({ alg: 'HS256' })}.${part({ iss: ISSUER })}.sig`;

describe('トークンの交換（アプリのサーバーの側）', () => {
  it('画面のトークンと代理の委任の主張を、同じ形のアプリの JWT のクライアント認証で替える（aud はトークンの iss）', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ML-DSA-44' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const key = { jwk: { ...(await crypto.subtle.exportKey('jwk', pair.privateKey)), kid: 'pq' } };
    const sent: URLSearchParams[] = [];
    const fetch = async (request: Request) => (sent.push(new URLSearchParams(await request.text())), Response.json({ access_token: 'tns_ut_x', expires_in: 600 }));
    const input = { base: 'https://pc.example.jp', appId: 'app_1', key, fetch };
    expect(await exchangeSessionToken({ ...input, sessionToken: tokenWith('tns_st_') })).toEqual({ ok: true, token: 'tns_ut_x', expires_in: 600 });
    expect(await exchangeDelegation({ ...input, delegation: tokenWith('tns_dt_') })).toEqual({ ok: true, token: 'tns_ut_x', expires_in: 600 });
    expect(sent.map((s) => s.get('subject_token')?.slice(0, 7))).toEqual(['tns_st_', 'tns_dt_']);
    for (const form of sent) {
      expect(form.get('client_assertion_type')).toBe('urn:ietf:params:oauth:client-assertion-type:jwt-bearer');
      const [head, body] = form.get('client_assertion')!.split('.').slice(0, 2).map((p) => JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))) as Record<string, unknown>);
      expect(head).toMatchObject({ alg: 'ML-DSA-44', kid: 'pq' });
      expect(body).toMatchObject({ iss: 'app_1', aud: ISSUER });
    }
  });
});
