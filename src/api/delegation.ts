import type { WorkspaceClient } from '../app/server/declarations.ts';
import { toBase64Url } from '../internal/jws.ts';
import { API_BASE } from '../internal/apiBase.ts';

/* アプリのサーバーの側: 代理の委任の主張（/v0/delegations）か画面のトークンを、アプリの JWT のクライアント認証つきの交換（RFC 8693・RFC 7523）で
   アカウントの資格のトークンに替える。実効の権限は人のロール ∩ インストールの同意で、判定は管理 API の側 */

/** 交換の秘密鍵（ES256 か ML-DSA-44 の JWK の秘密鍵、kid は登録した公開鍵の kid） */
export type AppSigningKey = Readonly<{ jwk: JsonWebKey & { kid?: string } }>;

/** アプリの JWT の有効の秒数（本体が受ける exp − iat の上限600秒の内） */
const ASSERTION_TTL_SEC = 60;

/** トークンの交換（RFC 8693）の値と経路 */
const TOKEN_EXCHANGE = {
  grantType: 'urn:ietf:params:oauth:grant-type:token-exchange',
  subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt',
  clientAssertionType: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
  path: `${API_BASE}/embeds/token`,
} as const;

const textPart = (value: unknown): string => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));

/** アプリの JWT（iss はアプリの ID、aud は配信の基点） */
export async function appAssertion(key: AppSigningKey, claims: Readonly<{ appId: string; audience: string }>, nowMs: number = Date.now()): Promise<string> {
  const { kid, ...jwk } = key.jwk;
  const pq = jwk.kty === 'AKP';
  const signer = await crypto.subtle.importKey('jwk', { ...jwk, key_ops: ['sign'] }, pq ? { name: 'ML-DSA-44' } : { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const iat = Math.floor(nowMs / 1000);
  const input = `${textPart({ alg: pq ? 'ML-DSA-44' : 'ES256', typ: 'JWT', ...(kid && { kid }) })}.${textPart({ iss: claims.appId, aud: claims.audience, iat, exp: iat + ASSERTION_TTL_SEC })}`;
  const signature = new Uint8Array(await crypto.subtle.sign(pq ? { name: 'ML-DSA-44' } : { name: 'ECDSA', hash: 'SHA-256' }, signer, new TextEncoder().encode(input)));
  return `${input}.${toBase64Url(signature)}`;
}

/** 交換の入力（base は環境のサーバーの URL、delegation は人から受け取った代理の委任の主張、fetch は管理 API への運び手） */
export type DelegationExchange = Readonly<{ base: string; appId: string; key: AppSigningKey; delegation: string; fetch?: (request: Request) => Promise<Response> }>;

/** 画面のトークンの交換の入力（sessionToken はアプリの画面から受け取った画面のトークン） */
export type SessionTokenExchange = Readonly<{ base: string; appId: string; key: AppSigningKey; sessionToken: string; fetch?: (request: Request) => Promise<Response> }>;

/** 交換するトークンの iss（配信の基点。読めなければ null。署名は交換の側が検証する） */
function issuerOf(token: string): string | null {
  try {
    const part = token.split('.')[1] ?? '';
    const claims = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { iss?: unknown };
    return typeof claims.iss === 'string' ? claims.iss : null;
  } catch {
    return null;
  }
}

/** 交換の結果（error は OAuth の error の値か、応答が形に合わない upstream） */
export type DelegationExchangeResult = Readonly<{ ok: true; token: string; expires_in: number }> | Readonly<{ ok: false; error: string; status: number }>;

/** 代理の委任の主張をアカウントの資格のトークンに替える */
export const exchangeDelegation = (input: DelegationExchange): Promise<DelegationExchangeResult> => exchanged(input, input.delegation);

/** 画面のトークンをアカウントの資格のトークンに替える（結果の形は exchangeDelegation と同じ） */
export const exchangeSessionToken = (input: SessionTokenExchange): Promise<DelegationExchangeResult> => exchanged(input, input.sessionToken);

async function exchanged(input: Readonly<{ base: string; appId: string; key: AppSigningKey; fetch?: (request: Request) => Promise<Response> }>, subject: string): Promise<DelegationExchangeResult> {
  const send = input.fetch ?? ((request: Request) => fetch(request));
  // アプリの JWT の aud は配信の基点で、交換するトークンの iss と同じ値（交換の側が設定の値と照らす）
  const audience = issuerOf(subject);
  if (!audience) return { ok: false, error: 'invalid_grant', status: 0 };
  const body = new URLSearchParams({
    grant_type: TOKEN_EXCHANGE.grantType,
    subject_token: subject,
    subject_token_type: TOKEN_EXCHANGE.subjectTokenType,
    client_assertion_type: TOKEN_EXCHANGE.clientAssertionType,
    client_assertion: await appAssertion(input.key, { appId: input.appId, audience }),
  });
  const res = await send(new Request(`${input.base}${TOKEN_EXCHANGE.path}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: body.toString() }));
  const parsed = (await res.json().catch(() => null)) as Readonly<{ access_token?: unknown; expires_in?: unknown }> & { error?: unknown } | null;
  if (res.ok && typeof parsed?.access_token === 'string') return { ok: true, token: parsed.access_token, expires_in: Number(parsed.expires_in ?? 0) };
  return { ok: false, error: typeof parsed?.error === 'string' ? parsed.error : 'upstream', status: res.status };
}

/**
 * アカウントの資格のトークンで API を呼ぶクライアント（base は環境のサーバーの URL）
 * - createApiClient に渡す。path は公開の API（/v0）と、アプリ自身の経路（appRoutePathOf）
 */
export const bearerClient = (input: Readonly<{ base: string; token: string; fetch?: (request: Request) => Promise<Response> }>): WorkspaceClient => ({
  fetch: (path, init = {}) => {
    const headers = new Headers(init.headers);
    headers.set('authorization', `Bearer ${input.token}`);
    const request = new Request(`${input.base}${path}`, { ...init, headers });
    return input.fetch ? input.fetch(request) : fetch(request);
  },
});
