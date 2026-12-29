import { describe, expect, it } from 'vitest';
import { SIGNATURE_MAX_TTL_SEC, signatureScopeOf, signMediaUrl, verifyMediaUrl } from './fileSignature.ts';
import { withImageParams } from './mediaUrl.ts';

const NOW = Date.UTC(2026, 11, 1);
const SECRET = 'secret-a';
const BASE = 'https://p.files.example/0193a1e1-a7a0-7000-8000-0000000000a1?w=100';
const verify = (url: string, secrets: readonly string[] = [SECRET], now = NOW) => verifyMediaUrl(new URL(url), secrets, now);
const sign = (scope?: 'exact' | 'any', url = BASE, expiresInSec = 600) => signMediaUrl(url, SECRET, { ...(scope && { scope }), expiresInSec, now: NOW });

/** 署名の要素を1つ書き換えた URL */
const edited = (url: string, at: number, value: string) => {
  const u = new URL(url);
  const parts = u.searchParams.get('sig')!.split('.');
  parts[at] = value;
  u.searchParams.set('sig', parts.join('.'));
  return u.href;
};

describe('ファイルの URL の署名', () => {
  it('既定の範囲は exact で、バージョン・範囲・鍵の ID・期限を持つ', async () => {
    const url = await sign();
    expect(new URL(url).searchParams.get('sig')).toMatch(/^v1\.exact\.[\w-]{8}\.1796083800\.[\w-]{43}$/);
    expect([signatureScopeOf(new URL(url)), await verify(url)]).toEqual(['exact', NOW / 1000 + 600]);
  });

  it('exact: 変換・ダウンロード・知らないクエリの追加と変更と削除を拒み、クエリの順だけの違いは受ける', async () => {
    const url = await sign('exact', `${BASE}&h=50`);
    for (const bad of [`${url}&q=10`, `${url}&download`, `${url}&x=1`, url.replace('w=100', 'w=200'), url.replace('w=100&', ''), `${url}&w=100`]) expect([bad, await verify(bad)]).toEqual([bad, null]);
    expect(await verify(url.replace('w=100&h=50', 'h=50&w=100'))).not.toBeNull();
  });

  it('any: 変換とダウンロードは自由、ホストとパスは変えられない', async () => {
    const url = await sign('any');
    expect(await verify(`${url.replace('w=100', 'w=200')}&download`)).not.toBeNull();
    expect(await verify(url.replace('p.files.example', 'q.files.example'))).toBeNull();
    expect(await verify(url.replace('00a1?', '00a2?'))).toBeNull();
  });

  it('範囲・バージョン・期限・鍵の ID の書き換えと、範囲のない署名（旧い形）を拒む', async () => {
    const url = await sign('exact');
    const keyId = new URL(url).searchParams.get('sig')!.split('.')[2]!;
    for (const bad of [edited(url, 0, 'v2'), edited(url, 1, 'any'), edited(url, 1, ''), edited(url, 1, 'all'), edited(url, 2, keyId === 'AAAAAAAA' ? 'BBBBBBBB' : 'AAAAAAAA'), edited(url, 3, String(NOW / 1000 + 601)), `${BASE}&exp=${NOW / 1000 + 600}&sig=${'a'.repeat(64)}`, `${BASE}&sig=`]) expect([bad, await verify(bad)]).toEqual([bad, null]);
  });

  it('クエリのない URL の署名の範囲も書き換えられない（exact から any、any から exact）', async () => {
    const plain = BASE.split('?')[0]!;
    expect(await verify(await sign('exact', plain))).not.toBeNull();
    expect(await verify(edited(await sign('exact', plain), 1, 'any'))).toBeNull();
    expect(await verify(edited(await sign('any', plain), 1, 'exact'))).toBeNull();
  });

  it('期限切れと、上限を超える期限を拒む（上限は検査の側でも）', async () => {
    const url = await sign('exact', BASE, SIGNATURE_MAX_TTL_SEC);
    expect(await verify(url)).not.toBeNull();
    expect(await verify(url, [SECRET], NOW - 1000)).toBeNull();
    expect(await verify(url, [SECRET], NOW + SIGNATURE_MAX_TTL_SEC * 1000)).toBeNull();
    for (const ttl of [0, -10, 1.5, Number.NaN, SIGNATURE_MAX_TTL_SEC + 1]) await expect(sign('exact', BASE, ttl)).rejects.toThrow('invalid_expiry');
  });

  it('別の鍵と鍵なしを拒み、署名が2つある URL を拒む', async () => {
    const url = await sign();
    expect(await verify(url, ['other'])).toBeNull();
    expect(await verify(url, [])).toBeNull();
    expect(await verify(url, ['other', SECRET])).not.toBeNull();
    expect(await verify(`${url}&sig=${new URL(url).searchParams.get('sig')}`)).toBeNull();
  });

  it('exact と形の違う署名の後の変換は失敗、any の後の変換と、変換の後の exact は通る', async () => {
    const exact = await sign('exact');
    expect(() => withImageParams(exact, { w: 10 })).toThrow('exact_signed_url');
    expect(() => withImageParams(`${BASE}&sig=${'a'.repeat(64)}`, { w: 10 })).toThrow('exact_signed_url');
    expect(await verify(withImageParams(await sign('any'), { w: 10, rect: { left: 0, top: 0, width: 5, height: 5 } }))).not.toBeNull();
    expect(await verify(await sign('exact', withImageParams(BASE, { w: 10, auto: 'format', rect: { left: 0, top: 0, width: 5, height: 5 } })))).not.toBeNull();
  });
});
