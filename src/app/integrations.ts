/* 公開の SDK のエントリポイント app/integrations: 外部関数・Webhook・外の画面の受け手（本文の型と署名の検証）
   送信の署名: ヘッダーは Standard Webhooks の形、署名の版は OUTBOUND_SIGNING.version（verifySignedRequest）
   - 公開鍵は送信先の JWKS（Webhook と外部関数は連携の設定に表示する URL、アプリはインストールの ID の GET /signing-keys/{id}。生成の signingKeys）
   - 鍵は webhook-key-id の kid で選び、方式は JWKS の鍵の alg に従う（OUTBOUND_SIGNING.algs だけを受ける）
   - ローテーション: 新しい鍵で署名し、古い公開鍵は JWKS に期限まで残る。知らない kid は JWKS を取り直す
   画面のトークン: 橋渡しの sessionToken で iframe が受けた JWT を、アプリのサーバーが verifySessionToken で検証
   - 公開鍵は発行者（公開の API のオリジン）の SESSION_TOKEN.jwksPath の JWKS。秘密の値を持たずに検証できる
   - 方式は JWKS の鍵の alg に従い、SESSION_TOKEN.algs（今は ML-DSA-44）だけを受ける
   - 検証は実行環境の Web Crypto だけで行う（Node 24.7以上、Workers は互換フラグ webcrypto_modern_algorithms） */
import { EMBED_SLOTS, type EmbedSlot } from './bridge/protocol.ts';
import type { SessionTokenClaims, WebhookAction } from './integrations/types.ts';
import { type AsymmetricAlg, jwsKidOf, verifyBytes, verifyJws } from '../internal/jws.ts';
import { FunctionHookSchema, WebhookActionSchema } from '../gen/app/schemas.gen.ts';
import { isRecord } from '../internal/guards.ts';

export type { EmbedSlot };
export type * from './integrations/types.ts';

/**
 * 画面のトークンの規約
 * - typ: JWT のヘッダーの typ、algs: 受ける方式、ttlSec: 寿命の上限（秒）、skewSec: 許す時計のずれ（秒）
 * - jwksPath: 発行者のオリジンからの JWKS のパス、recordsMax: クレームの records の件数の上限
 */
export const SESSION_TOKEN = { typ: 'tunasand-screen+jwt', algs: ['ML-DSA-44'], ttlSec: 60, skewSec: 10, jwksPath: '/.well-known/jwks.json', recordsMax: 100 } as const satisfies Readonly<{
  typ: string;
  algs: readonly AsymmetricAlg[];
  ttlSec: number;
  skewSec: number;
  jwksPath: string;
  recordsMax: number;
}>;

/**
 * 送信の署名の規約
 * - alg: 新しい鍵の方式、algs: 受ける方式の一覧
 * - overlapDays: ローテーションの後に古い公開鍵を JWKS に残す日数、toleranceSec: 受け手が許す時刻のずれ（秒）
 * - jwksMaxAgeSec: JWKS の応答のキャッシュの秒数
 */
export const OUTBOUND_SIGNING = {
  version: 'tns1',
  alg: 'ML-DSA-65',
  algs: ['ML-DSA-65'],
  headers: { id: 'webhook-id', timestamp: 'webhook-timestamp', signature: 'webhook-signature', keyId: 'webhook-key-id' },
  overlapDays: 7,
  toleranceSec: 300,
  jwksMaxAgeSec: 300,
} as const satisfies Readonly<{ version: string; alg: AsymmetricAlg; algs: readonly AsymmetricAlg[]; headers: Readonly<Record<string, string>>; overlapDays: number; toleranceSec: number; jwksMaxAgeSec: number }>;

/** 外部関数を依頼する時点（save_check はコレクションの保存前、publish_check は提出・公開の前の検査、list_column は一覧の列） */
export const FUNCTION_HOOKS = FunctionHookSchema.enum;

/** Webhook のレコードの変更の種類（購読の名前はこれか、名前つきのイベントのキー） */
export const WEBHOOK_ACTIONS = WebhookActionSchema.enum;

/** 購読の名前がレコードの変更の種類か */
export const isWebhookAction = (value: string): value is WebhookAction => (WEBHOOK_ACTIONS as readonly string[]).includes(value);

/** 画面のトークンの接頭辞 */
const SESSION_TOKEN_PREFIX = 'tns_st_';

const isSec = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isEmbedSlot = (v: unknown): v is EmbedSlot => EMBED_SLOTS.some((slot) => slot === v);
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every((r) => typeof r === 'string');

/** 署名を確認した JWT のクレームが画面のトークンとして合えばクレーム（発行者、宛先、期間、寿命。時計のずれは skewSec 秒まで） */
function sessionTokenClaimsOf(claims: Readonly<Record<string, unknown>>, { clientId, issuer }: Readonly<{ clientId: string; issuer: string }>, nowSec: number): SessionTokenClaims | null {
  const { iss, aud, sub, env, slot, collection, records, iat, exp } = claims;
  const { skewSec, ttlSec, recordsMax } = SESSION_TOKEN;
  if (iss !== issuer || aud !== clientId || typeof sub !== 'string' || typeof env !== 'string') return null;
  if (!isEmbedSlot(slot) || (collection !== null && typeof collection !== 'string')) return null;
  if (!isTexts(records) || records.length > recordsMax) return null;
  if (!isSec(iat) || !isSec(exp) || iat > nowSec + skewSec || exp <= nowSec - skewSec || exp - iat > ttlSec) return null;
  return { iss, aud, sub, env, slot, collection, records, iat, exp };
}

/**
 * 画面のトークンの検証の条件
 * - clientId: 自分のインストール済みアプリの ID、issuer: 公開の API のオリジン https://<プロジェクトの ID>--<公開の API のホスト>
 * - fetch: JWKS の取得（省略は globalThis.fetch）
 */
export type SessionTokenOptions = Readonly<{ clientId: string; issuer: string; fetch?: typeof fetch }>;

/** JWKS の保持（URL ごと、知らない kid は取り直す。取り直しは URL ごとに JWKS_REFETCH_MS に1回まで） */
const jwksHeld = new Map<string, { keys: JsonWebKey[]; at: number }>();

const JWKS_REFETCH_MS = 60_000;

const JWK_TEXT_FIELDS = ['alg', 'crv', 'd', 'dp', 'dq', 'e', 'k', 'kid', 'kty', 'n', 'p', 'q', 'qi', 'use', 'x', 'y'];
const isTextsOf = (value: Readonly<Record<string, unknown>>, fields: readonly string[]) => fields.every((f) => value[f] === undefined || typeof value[f] === 'string');
const isJwk = (v: unknown): v is JsonWebKey =>
  isRecord(v) && isTextsOf(v, JWK_TEXT_FIELDS) && (v.ext === undefined || typeof v.ext === 'boolean') && (v.key_ops === undefined || isTexts(v.key_ops)) &&
  (v.oth === undefined || (Array.isArray(v.oth) && v.oth.every((o) => isRecord(o) && isTextsOf(o, ['d', 'r', 't']))));

async function jwksOf(url: string, kid: string, fetcher: typeof fetch, now: number, failure: string): Promise<JsonWebKey[]> {
  const held = jwksHeld.get(url);
  if (held && (held.keys.some((k) => 'kid' in k && k.kid === kid) || now - held.at < JWKS_REFETCH_MS)) return held.keys;
  const response = await fetcher(url);
  if (!response.ok) throw new Error(`${failure}: ${response.status}`);
  const body: unknown = await response.json();
  const keys = isRecord(body) && Array.isArray(body.keys) ? body.keys.filter(isJwk) : [];
  jwksHeld.set(url, { keys, at: now });
  return keys;
}

/**
 * 画面のトークンのクレーム（発行者の JWKS の鍵で署名が合い、typ、発行者、宛先 clientId、期間が合えば値、ほかは null）
 * - 時計のずれは SESSION_TOKEN.skewSec 秒まで許す。env は発行した環境の ID
 * - `Authorization: Bearer <token>` の値は `token` に先頭の `Bearer ` を除いて渡す
 * - JWKS を取得できなければ例外（session_token_jwks_unavailable）
 * - Web Crypto が方式を持たなければ例外（session_token_unsupported）
 */
export async function verifySessionToken(token: string, options: SessionTokenOptions, now = Date.now()): Promise<SessionTokenClaims | null> {
  if (!token.startsWith(SESSION_TOKEN_PREFIX)) return null;
  const jws = token.slice(SESSION_TOKEN_PREFIX.length);
  const kid = jwsKidOf(jws, SESSION_TOKEN.typ, SESSION_TOKEN.algs);
  if (!kid) return null;
  const keys = await jwksOf(`${options.issuer}${SESSION_TOKEN.jwksPath}`, kid, options.fetch ?? globalThis.fetch, now, 'session_token_jwks_unavailable');
  const claims = await verifyJws(keys, jws, SESSION_TOKEN.typ, SESSION_TOKEN.algs).catch((e: unknown) => {
    throw e instanceof Error && e.message.startsWith('jws_alg_unsupported') ? new Error('session_token_unsupported', { cause: e }) : e;
  });
  return claims && sessionTokenClaimsOf(claims, options, now / 1000);
}

/**
 * 送信の署名の検証の条件
 * - jwksUrl: 送信先の公開鍵の JWKS の URL。fetch: JWKS の取得（省略は globalThis.fetch）
 * - toleranceSec: webhook-timestamp と今の時刻のずれの許容（省略は OUTBOUND_SIGNING.toleranceSec）
 * - 範囲の中の再送は受け手が webhook-id で除く
 */
export type SignedRequestOptions = Readonly<{ jwksUrl: string; fetch?: typeof fetch; toleranceSec?: number }>;

/** 送信の署名の検証の失敗 */
export type SignedRequestError = 'signature_missing' | 'signature_expired' | 'signature_mismatch';

/** 送信の署名の検証の結果 */
export type SignedRequestResult = Readonly<{ ok: true } | { ok: false; error: SignedRequestError }>;

const fromBase64 = (text: string): Uint8Array<ArrayBuffer> | null => {
  try {
    return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
};

/**
 * 受けた本文とヘッダーの送信の署名を検証する
 * - body は受けた本文そのもの（JSON を読み直した値では合わない）
 * - JWKS を取得できなければ例外（signing_keys_unavailable）。Web Crypto が方式を持たなければ例外（jws_alg_unsupported）
 */
export async function verifySignedPayload(headers: Headers, body: string, options: SignedRequestOptions, now = Date.now()): Promise<SignedRequestResult> {
  const names = OUTBOUND_SIGNING.headers;
  const [id, timestamp, kid] = [headers.get(names.id), headers.get(names.timestamp), headers.get(names.keyId)];
  const signatures = (headers.get(names.signature) ?? '')
    .split(' ')
    .map((entry) => entry.split(','))
    .filter(([version, value]) => version === OUTBOUND_SIGNING.version && value)
    .map(([, value]) => fromBase64(value!));
  if (!id || !timestamp || !kid || !signatures.length) return { ok: false, error: 'signature_missing' };
  if (!/^\d+$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > (options.toleranceSec ?? OUTBOUND_SIGNING.toleranceSec)) return { ok: false, error: 'signature_expired' };
  const keys = await jwksOf(options.jwksUrl, kid, options.fetch ?? globalThis.fetch, now, 'signing_keys_unavailable');
  const data = new TextEncoder().encode(`${id}.${timestamp}.${body}`);
  for (const signature of signatures) if (signature && (await verifyBytes(keys, kid, OUTBOUND_SIGNING.algs, data, signature))) return { ok: true };
  return { ok: false, error: 'signature_mismatch' };
}

/** 要求の送信の署名を検証する（本文は複製から読むので、元の要求の本文は後で読める。ほかは verifySignedPayload と同じ） */
export const verifySignedRequest = async (request: Request, options: SignedRequestOptions, now = Date.now()): Promise<SignedRequestResult> => verifySignedPayload(request.headers, await request.clone().text(), options, now);
