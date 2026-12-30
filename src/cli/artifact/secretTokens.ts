/* 秘密の値のトークンの形（接頭辞、本体、チェックサム）。サイトのビルドの出力の漏れの検出に使う
   本体の契約の同じ値の写し。形の検査はこのリポの check.test.ts が確かめ、照合する試験はない（本体の値を変えたらこの写しも直す） */

/**
 * 秘密の値の接頭辞（値から種類が分かり、漏れの検出に使える）
 * - publishable: 配信の読み取りの API キー、secret: 書き込みと管理の API キー
 * - webhook: 外部のサービス（Stripe など）の Webhook の署名の鍵（Tunasand は発行しない、伏せ字と漏れの検出の対象）
 * - accessToken・refreshToken: MCP と OAuth、installationToken: インストール済みアプリの短命のトークン
 * - accountToken: アカウントのトークン、delegationToken: 代理の委任の主張、endUserRefreshToken: エンドユーザーのリフレッシュトークン
 * - readToken: 範囲と期限を持つ未公開の読み取りのトークン、perspectiveTicket: 読む版の選択のチケット（プレビューの転送ごと）
 * - screenToken: 画面のトークン、shareLink: ファイルの共有のリンク
 * - cliConsoleToken・cliRefreshToken・cliAccessToken: CLI の接続のコンソールのアクセストークン、リフレッシュトークン、プロジェクトのアクセストークン
 */
export const SECRET_TOKEN_PREFIXES = {
  publishable: 'tns_pk_',
  secret: 'tns_sk_',
  webhook: 'whsec_',
  accessToken: 'tns_at_',
  refreshToken: 'tns_rt_',
  installationToken: 'tns_it_',
  accountToken: 'tns_ut_',
  delegationToken: 'tns_dt_',
  endUserRefreshToken: 'tns_eurt_',
  readToken: 'tns_ps_',
  perspectiveTicket: 'tns_pt_',
  screenToken: 'tns_st_',
  shareLink: 'tns_sl_',
  cliConsoleToken: 'tns_cat_',
  cliRefreshToken: 'tns_crt_',
  cliAccessToken: 'tns_cpt_',
  connectionState: 'tns_cs_',
} as const satisfies Record<string, `${string}_`>;
export type SecretTokenKind = keyof typeof SECRET_TOKEN_PREFIXES;

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** 秘密の値の本体の文字数（256ビットを base62） */
const SECRET_BODY_CHARS = 43;

/** チェックサムの文字数（CRC32 を base62） */
const CHECKSUM_CHARS = 6;

const base62Of = (n: bigint, width: number): string => {
  let out = '';
  for (let i = 0; i < width; i++) {
    out = BASE62[Number(n % 62n)]! + out;
    n /= 62n;
  }
  return out;
};

const crc32 = (text: string): number => {
  let c = ~0;
  for (const byte of new TextEncoder().encode(text)) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
};

/** 秘密の値のトークン（接頭辞 + 256ビットの乱数の base62 + 末尾の CRC32 のチェックサム。検査の試験が使う） */
export function newSecretToken(kind: SecretTokenKind): string {
  const prefix = SECRET_TOKEN_PREFIXES[kind];
  const random = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const body = base62Of(BigInt(`0x${random}`), SECRET_BODY_CHARS);
  return `${prefix}${body}${base62Of(BigInt(crc32(prefix + body)), CHECKSUM_CHARS)}`;
}

/** 秘密の値のトークンの種類（形とチェックサムが合わなければ null。漏れの検出と、照合の前のふるい） */
export function secretTokenKindOf(token: string): SecretTokenKind | null {
  for (const [kind, prefix] of Object.entries(SECRET_TOKEN_PREFIXES) as [SecretTokenKind, string][]) {
    if (!token.startsWith(prefix)) continue;
    const rest = token.slice(prefix.length);
    if (rest.length !== SECRET_BODY_CHARS + CHECKSUM_CHARS || ![...rest].every((c) => BASE62.includes(c))) return null;
    const body = rest.slice(0, SECRET_BODY_CHARS);
    return rest.slice(SECRET_BODY_CHARS) === base62Of(BigInt(crc32(prefix + body)), CHECKSUM_CHARS) ? kind : null;
  }
  return null;
}
