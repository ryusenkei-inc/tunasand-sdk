/* 手元への発行の封（本体の契約と同じ形。CLI の往復は openapi-contract.test.ts が文書の操作 issue_api_keys_sealed に対して確かめる）
   呼び出し元（CLI）が使い捨ての ECDH P-256 の鍵の組を作り、公開鍵を送る。サーバーは使い捨ての鍵の組を作って共有の値を導き、
   HKDF-SHA-256 で AES-256-GCM の鍵にして値を封じる。応答は暗号文だけで、平文は応答とツールの出力に残らない
   - 実行環境の Web Crypto だけを使う（Workers と Node.js で共通） */

const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;

/** 鍵の導出の info（形を変えるときは版を上げる） */
const INFO = new TextEncoder().encode('tunasand-sealed-v1');

/** P-256 の EC の公開鍵の JWK（実行環境の型 JsonWebKey を持たない画面の型検査でも読めるように自前で持つ） */
export type SealingPublicKey = Readonly<{ kty?: string; crv?: string; x?: string; y?: string }>;

/** 封じた値（epk はサーバーの使い捨ての公開鍵、iv と ciphertext は base64url） */
export type SealedValue = Readonly<{ epk: SealingPublicKey; iv: string; ciphertext: string }>;

const base64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64url = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** 公開鍵の JWK（P-256 の EC の公開鍵の項目だけ） */
const publicJwkOf = ({ kty, crv, x, y }: SealingPublicKey): SealingPublicKey => ({ kty, crv, x, y });

async function aesKeyOf(privateKey: CryptoKey, peer: SealingPublicKey): Promise<CryptoKey> {
  const peerKey = await crypto.subtle.importKey('jwk', { ...publicJwkOf(peer), kty: peer.kty ?? '' }, CURVE, false, []);
  const shared = await crypto.subtle.deriveBits(Object.assign({ name: 'ECDH' }, { public: peerKey }), privateKey, 256);
  const hkdf = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: INFO }, hkdf, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** 受け取る側の使い捨ての鍵の組（公開鍵を送り、秘密鍵は手元から出さない） */
export async function sealingKeyPair(): Promise<Readonly<{ privateKey: CryptoKey; publicJwk: SealingPublicKey }>> {
  const pair = (await crypto.subtle.generateKey(CURVE, false, ['deriveBits'])) as { privateKey: CryptoKey; publicKey: CryptoKey };
  return { privateKey: pair.privateKey, publicJwk: publicJwkOf((await crypto.subtle.exportKey('jwk', pair.publicKey)) as SealingPublicKey) };
}

/** 公開鍵へ値を封じる（公開鍵が P-256 の EC の JWK でなければ例外） */
export async function sealTo(publicJwk: SealingPublicKey, plaintext: string): Promise<SealedValue> {
  const pair = (await crypto.subtle.generateKey(CURVE, true, ['deriveBits'])) as { privateKey: CryptoKey; publicKey: CryptoKey };
  const key = await aesKeyOf(pair.privateKey, publicJwk);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext)));
  return { epk: publicJwkOf((await crypto.subtle.exportKey('jwk', pair.publicKey)) as SealingPublicKey), iv: base64url(iv), ciphertext: base64url(ciphertext) };
}

/** 封じた値を開く（鍵が違うか改ざんされていれば例外） */
export async function openSealed(privateKey: CryptoKey, sealed: SealedValue): Promise<string> {
  const key = await aesKeyOf(privateKey, sealed.epk);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64url(sealed.iv) }, key, fromBase64url(sealed.ciphertext)));
}
