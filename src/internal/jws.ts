/* 公開鍵の方式の JWS とバイト列の署名の検証（ML-DSA。JWKS の鍵を kid で選ぶ）
   - 検証は署名とヘッダー（alg、typ、kid）だけを見る。クレームは呼ぶ側で確認する
   - Web Crypto だけを使う（Workers は互換フラグ webcrypto_modern_algorithms、Node は24.7から） */

/** 公開鍵の方式（JWKS の鍵の alg と JWS のヘッダーの alg） */
export type AsymmetricAlg = 'ML-DSA-44' | 'ML-DSA-65';

const ASYMMETRIC_ALGS: readonly AsymmetricAlg[] = ['ML-DSA-44', 'ML-DSA-65'];

const isAsymmetricAlg = (alg: unknown): alg is AsymmetricAlg => (ASYMMETRIC_ALGS as readonly unknown[]).includes(alg);

/** バイト列の base64url（埋めの = なし） */
export function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const view = new Uint8Array(bytes);
  let text = '';
  for (let i = 0; i < view.length; i += 0x8000) text += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** base64url（埋めの = なし）のバイト列。base64url の文字でなければ null */
export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const decodePart = (part: string): Record<string, unknown> | null => {
  const bytes = fromBase64Url(part);
  if (!bytes) return null;
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
};

/** JWK の AKP の公開鍵の項目（ML-DSA、draft-ietf-cose-dilithium） */
const akpPublicOf = (jwk: JsonWebKey & Readonly<{ pub?: string }>, alg: AsymmetricAlg): JsonWebKey | null =>
  jwk.kty === 'AKP' && typeof jwk.pub === 'string' ? ({ kty: 'AKP', alg, pub: jwk.pub } as JsonWebKey) : null;

const importVerifyKey = (jwk: JsonWebKey, alg: AsymmetricAlg): Promise<CryptoKey | null> =>
  crypto.subtle.importKey('jwk', jwk, { name: alg }, false, ['verify']).catch((e: unknown) => {
    if (e instanceof Error && e.name === 'NotSupportedError') throw new Error('jws_alg_unsupported');
    return null;
  });

/**
 * JWKS の kid の鍵でバイト列の署名が合うか
 * - kid の鍵の alg が許可の一覧 algs にあること
 * - 実行環境の Web Crypto がその方式を持たなければ例外（jws_alg_unsupported）
 */
export async function verifyBytes(keys: readonly JsonWebKey[], kid: string, algs: readonly AsymmetricAlg[], data: Uint8Array<ArrayBuffer>, signature: Uint8Array<ArrayBuffer>): Promise<boolean> {
  const jwk = keys.find((k) => (k as { kid?: unknown }).kid === kid);
  const alg = jwk?.alg;
  if (!jwk || !isAsymmetricAlg(alg) || !algs.includes(alg)) return false;
  const publicJwk = akpPublicOf(jwk, alg);
  if (!publicJwk) return false;
  const key = await importVerifyKey(publicJwk, alg);
  return key !== null && (await crypto.subtle.verify({ name: alg }, key, signature, data).catch(() => false));
}

/** JWS のヘッダーの kid（形の誤り、typ の違い、許可の一覧 algs にない alg は null。署名は見ない） */
export function jwsKidOf(token: string, typ: string, algs: readonly AsymmetricAlg[]): string | null {
  const header = decodePart(token.split('.')[0] ?? '');
  return header && header.typ === typ && algs.includes(header.alg as AsymmetricAlg) && typeof header.kid === 'string' ? header.kid : null;
}

/**
 * JWKS の公開鍵で検証した JWS のクレーム（ほかは null。クレームは見ない）
 * - ヘッダーの typ が合い、alg が許可の一覧 algs にあり、kid の鍵の alg がヘッダーの alg と同じで、署名が合うこと
 * - 実行環境の Web Crypto がその方式を持たなければ例外（jws_alg_unsupported）
 */
export async function verifyJws(keys: readonly JsonWebKey[], token: string, typ: string, algs: readonly AsymmetricAlg[]): Promise<Record<string, unknown> | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [head, body, sig] = parts as [string, string, string];
  const kid = jwsKidOf(token, typ, algs);
  const alg = decodePart(head)?.alg as AsymmetricAlg;
  const jwk = kid === null ? undefined : keys.find((k) => (k as { kid?: unknown }).kid === kid && k.alg === alg);
  const publicJwk = jwk && akpPublicOf(jwk, alg);
  const claims = decodePart(body);
  const signature = fromBase64Url(sig);
  if (!publicJwk || !claims || !signature) return null;
  const key = await importVerifyKey(publicJwk, alg);
  return key && (await crypto.subtle.verify({ name: alg }, key, signature, new TextEncoder().encode(`${head}.${body}`)).catch(() => false)) ? claims : null;
}
