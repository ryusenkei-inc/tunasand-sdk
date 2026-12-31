/* 署名つきのファイルの URL: クエリ sig に <バージョン>.<範囲>.<鍵の ID>.<期限の UNIX 秒>.<署名>
   署名（HMAC-SHA256）の対象: バージョン、範囲、鍵の ID、ホスト、パス、期限。範囲が exact のときはクエリの全部（sig を除く）も
   範囲: exact（変換とダウンロードを含む URL のとおり）、any（変換は自由）
   期限: 今から SIGNATURE_MAX_TTL_SEC を超える署名は、正しい鍵でも受けない
   鍵の ID: 鍵から導く（鍵を持つ側だけで署名でき、鍵の作り直しの後は合わない） */

/** 署名のクエリの名前 */
export const SIGNATURE_PARAM = 'sig';

/** 署名の範囲 */
export type SignatureScope = 'exact' | 'any';

/** 署名の期限の上限（秒、運用の仮置き） */
export const SIGNATURE_MAX_TTL_SEC = 7 * 24 * 3600;

const VERSION = 'v1';
const SIGNATURE = /^v1\.(exact|any)\.([A-Za-z0-9_-]{8})\.(\d{1,12})\.([A-Za-z0-9_-]{43})$/;

type Signed = Readonly<{ scope: SignatureScope; keyId: string; exp: number; mac: string }>;

/** URL の署名（署名がちょうど1つで、形が合うときだけ） */
function signedOf(url: URL): Signed | null {
  const values = url.searchParams.getAll(SIGNATURE_PARAM);
  const m = values.length === 1 ? SIGNATURE.exec(values[0]!) : null;
  return m && { scope: m[1] as SignatureScope, keyId: m[2]!, exp: Number(m[3]), mac: m[4]! };
}

/** 署名の範囲（署名なしと、形が違う署名は null） */
export const signatureScopeOf = (url: URL): SignatureScope | null => signedOf(url)?.scope ?? null;

const encode = (text: string) => new TextEncoder().encode(text);
const base64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

/** 鍵の ID */
async function keyIdOf(secret: string): Promise<string> {
  return base64url(await crypto.subtle.digest('SHA-256', encode(`tunasand:file-signing-key:${secret}`))).slice(0, 8);
}

/** exact の署名の対象のクエリ（sig を除く全部。鍵の順に並べ、同じ鍵の中の順は保つ） */
const queryOf = (url: URL): string => {
  const params = new URLSearchParams(url.search);
  params.delete(SIGNATURE_PARAM);
  params.sort();
  return params.toString();
};

async function macOf(secret: string, url: URL, { scope, keyId, exp }: Omit<Signed, 'mac'>): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const target = ['tunasand:file', VERSION, scope, keyId, url.host, url.pathname, exp, ...(scope === 'exact' ? [queryOf(url)] : [])];
  return base64url(await crypto.subtle.sign('HMAC', key, encode(target.join('\n'))));
}

/**
 * 署名つきのファイルの URL（クエリ sig を付ける。前の署名は置き換える）
 * - secret: プロジェクトの署名の鍵、scope: 既定は exact（変換を足してから署名する）
 * - expiresInSec: 期限までの秒（既定は3600、1から SIGNATURE_MAX_TTL_SEC まで。ほかは例外 invalid_expiry）、now: 今の UNIX ミリ秒
 */
export async function signMediaUrl(url: string, secret: string, options: Readonly<{ scope?: SignatureScope; expiresInSec?: number; now?: number }> = {}): Promise<string> {
  const { scope = 'exact', expiresInSec = 3600, now = Date.now() } = options;
  if (!Number.isInteger(expiresInSec) || expiresInSec < 1 || expiresInSec > SIGNATURE_MAX_TTL_SEC) throw new Error('invalid_expiry');
  const u = new URL(url);
  u.searchParams.delete(SIGNATURE_PARAM);
  const exp = Math.floor(now / 1000) + expiresInSec;
  const keyId = await keyIdOf(secret);
  const mac = await macOf(secret, u, { scope, keyId, exp });
  u.searchParams.set(SIGNATURE_PARAM, [VERSION, scope, keyId, exp, mac].join('.'));
  return u.href;
}

/** 署名つきの URL の検査（範囲と期限の形、期限の内と上限、鍵の ID、署名が合えば期限の UNIX 秒、ほかは null） */
export async function verifyMediaUrl(url: URL, secrets: readonly string[], now: number = Date.now()): Promise<number | null> {
  const signed = signedOf(url);
  const nowSec = Math.floor(now / 1000);
  if (!signed || signed.exp <= nowSec || signed.exp > nowSec + SIGNATURE_MAX_TTL_SEC) return null;
  for (const secret of secrets) {
    if ((await keyIdOf(secret)) !== signed.keyId) continue;
    const expected = await macOf(secret, url, signed);
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signed.mac.charCodeAt(i);
    if (diff === 0) return signed.exp;
  }
  return null;
}
