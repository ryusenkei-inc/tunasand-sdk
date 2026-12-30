/* CLI のログインの線の上の名前と値（コンソールの認可の経路、戻り先のパス、交換の応答）
   経路が文書（@tunasand/openapi）の操作と同じであることは cli/openapi-contract.test.ts が確かめる */

/** コンソールの CLI の経路（token は RFC 6749 の交換、revoke は RFC 7009 の取り消し、handoff はプロジェクトのトークンの引き継ぎ） */
export const CLI_AUTH_PATHS = { token: '/api/cli/token', revoke: '/api/cli/revoke', handoff: '/api/cli/handoff' } as const;

/** CLI の戻り先のパス（ループバックの http） */
export const CLI_CALLBACK_PATH = '/callback';

/** コンソールの交換の応答（猶予の中の再使用は refresh_token を返さない） */
export type CliTokenResponse = Readonly<{ access_token: string; token_type: 'Bearer'; expires_in: number; refresh_token?: string }>;

/** サーバーの交換の応答（プロジェクトのアクセストークンと、送り先の公開の API の基点 api_base） */
export type CliProjectTokenResponse = Readonly<{ access_token: string; token_type: 'Bearer'; expires_in: number; api_base: string }>;

/** 引き継ぎ（action は交換の送り先、token は1回だけのトークン） */
export type CliHandoff = Readonly<{ action: string; token: string; next: string }>;

/** 持ち主の秘密値の名前の接頭辞 */
export const PUBLISHER_SECRET_PREFIXES = { publisher: 'publisher:', connection: 'connection:' } as const;

/** 秘密値の名前の経路の値（kind は接頭辞、key は残り） */
export const secretPathParamsOf = (name: string) => ({ kind: name.slice(0, name.indexOf(':')), key: name.slice(name.indexOf(':') + 1) });

/** 秘密値の末尾の規則（末尾の字数、末尾を返す値の最小の字数） */
export const APP_SECRET_TAIL = { tailChars: 4, tailMinChars: 8 } as const;
