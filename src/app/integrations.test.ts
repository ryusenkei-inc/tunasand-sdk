import { describe, expect, it, vi } from 'vitest';
import { SESSION_TOKEN, verifySessionToken } from './integrations.ts';

describe('画面のトークン（verifySessionToken）', () => {
  const NOW = 1_800_000_000_000;
  const iat = NOW / 1000;
  const ISSUER = 'https://pc--api.example.jp';
  const claims = { iss: ISSUER, aud: 'ins_a', sub: 'acc_1', env: 'env-1', slot: 'record.panel', collection: 'c1', records: ['r1'], iat, exp: iat + SESSION_TOKEN.ttlSec };
  const keyPair = async (kid: string) => {
    const pair = (await crypto.subtle.generateKey({ name: 'ML-DSA-44' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    return { alg: 'ML-DSA-44' as const, kid, key: pair.privateKey, jwk: { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid } };
  };
  const base64Url = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const part = (value: unknown) => base64Url(new TextEncoder().encode(JSON.stringify(value)));
  const sign = async (k: Awaited<ReturnType<typeof keyPair>>, c: Record<string, unknown>, typ: string = SESSION_TOKEN.typ) => {
    const signed = `${part({ alg: k.alg, typ, kid: k.kid })}.${part(c)}`;
    return `tns_st_${signed}.${base64Url(await crypto.subtle.sign({ name: k.alg }, k.key, new TextEncoder().encode(signed)))}`;
  };
  const served = (keys: readonly JsonWebKey[], seen: string[] = []) => (async (url: string | URL | Request) => (seen.push(String(url)), Response.json({ keys }))) as typeof fetch;

  it('発行者の JWKS の kid の鍵で署名が合い、typ、発行者、宛先、期間が合えばクレーム。知らない kid は JWKS を取り直す', async () => {
    const [current, next] = [await keyPair('k1'), await keyPair('k2')];
    const seen: string[] = [];
    const issuer = 'https://rotate--api.example.jp';
    const options = { clientId: 'ins_a', issuer, fetch: served([current.jwk], seen) };
    expect(await verifySessionToken(await sign(current, { ...claims, iss: issuer }), options, NOW)).toEqual({ ...claims, iss: issuer });
    expect(seen).toEqual([`${issuer}${SESSION_TOKEN.jwksPath}`]);
    const rotated = { ...options, fetch: served([next.jwk, current.jwk], seen) };
    expect(await verifySessionToken(await sign(next, { ...claims, iss: issuer }), rotated, NOW + 61_000)).toEqual({ ...claims, iss: issuer });
    expect(seen).toHaveLength(2);
  });

  it('別の宛先、別の発行者、期限切れ、寿命の長すぎるトークン、欠けたクレーム、別の鍵、別の typ、接頭辞のないトークンは null（時計のずれは skewSec まで許す）', async () => {
    const k = await keyPair('k');
    const options = { clientId: 'ins_a', issuer: ISSUER, fetch: served([k.jwk]) };
    const verify = async (c: Record<string, unknown>, now = NOW) => verifySessionToken(await sign(k, c), options, now);
    expect(await verify({ ...claims, aud: 'ins_b' })).toBeNull();
    expect(await verify({ ...claims, iss: 'https://other.example.jp' })).toBeNull();
    expect(await verify({ ...claims, iss: 'https://pc--api.example.jp/env/abc' })).toBeNull();
    expect(await verify(claims, NOW + (SESSION_TOKEN.ttlSec + SESSION_TOKEN.skewSec) * 1000)).toBeNull();
    expect(await verify(claims, NOW + (SESSION_TOKEN.ttlSec + SESSION_TOKEN.skewSec - 1) * 1000)).toEqual(claims);
    expect(await verify(claims, NOW - (SESSION_TOKEN.skewSec + 1) * 1000)).toBeNull();
    expect(await verify({ ...claims, exp: iat + 3600 })).toBeNull();
    const { sub: _sub, ...noSub } = claims;
    expect(await verify(noSub)).toBeNull();
    const { env: _env, ...noEnv } = claims;
    expect(await verify(noEnv)).toBeNull();
    const { records: _records, ...noRecords } = claims;
    expect(await verify(noRecords)).toBeNull();
    expect(await verify({ ...claims, slot: 'other' })).toBeNull();
    expect(await verify({ ...claims, records: Array.from({ length: SESSION_TOKEN.recordsMax + 1 }, (_, i) => `r${i}`) })).toBeNull();
    const other = await keyPair('k');
    expect(await verifySessionToken(await sign(other, claims), options, NOW)).toBeNull();
    expect(await verifySessionToken(await sign(k, claims, 'JWT'), options, NOW)).toBeNull();
    // JWKS の鍵の alg とヘッダーの alg が違う鍵、許可の一覧にない alg の鍵では検証しない
    const mismatched = { clientId: 'ins_a', issuer: 'https://alg--api.example.jp', fetch: served([{ ...k.jwk, alg: 'ML-DSA-65' }]) };
    expect(await verifySessionToken(await sign(k, { ...claims, iss: mismatched.issuer }), mismatched, NOW)).toBeNull();
    expect(await verifySessionToken((await sign(k, claims)).slice('tns_st_'.length), options, NOW)).toBeNull();
    expect(await verifySessionToken('not-a-jwt', options, NOW)).toBeNull();
  });

  it('Web Crypto が方式を持たない実行環境は session_token_unsupported の例外', async () => {
    const k = await keyPair('k');
    const options = { clientId: 'ins_a', issuer: 'https://old--api.example.jp', fetch: served([k.jwk]) };
    const token = await sign(k, { ...claims, iss: options.issuer });
    const importKey = vi.spyOn(crypto.subtle, 'importKey').mockRejectedValue(new DOMException('unsupported', 'NotSupportedError'));
    try {
      await expect(verifySessionToken(token, options, NOW)).rejects.toThrow('session_token_unsupported');
    } finally {
      importKey.mockRestore();
    }
  });
});
