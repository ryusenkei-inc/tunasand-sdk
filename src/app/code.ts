import type { AppCaller, AppDeliveryEndUser, IssueInput } from '../gen/app/types.gen.ts';
import type { Immutable } from '../internal/immutable.ts';

export { withLength } from './code/response.ts';

/* 公開の SDK のエントリポイント app/code: ホスティングするコード（サイトとアプリのサーバー）の呼び出しと操作の約束
   コードは、呼び出しと渡された操作だけを使う。実行の基盤の値（環境の値、グローバルの fetch、応答の後の処理）を前提にしない
   操作は、応答の本文の終わりまで使える。応答の後の処理では使えない
   束に入る入口なので、検証の定義（zod）を引くモジュールを読まない */

/**
 * 要求（caller はアプリの管理のルートを呼んだ人で、代理の呼び出しは代理された人。人のない呼び出しとサイトのコードはなし）
 * - delivery: マニフェストの delivery_routes の公開の API の経路の呼び出し。endUser はエンドユーザーの代理の本人（コアが確かめた人）
 * - screen: マニフェストの end_user_ui のエンドユーザーの画面の部品の要求。apiOrigin は画面が呼ぶ配信の API のオリジン。操作は渡らない
 * - provide: コアが呼ぶポートの操作（port はポートの ID、method は操作の名前。要求は POST で、本体は app/server の portOperations.ts の形）
 * - publisher: コアがプロジェクトの文脈の外で呼ぶアプリの単位の呼び出し（kind は dispatch か external_key。形は app/server の appCalls.ts）。操作は持ち主の秘密値の口だけ
 * - inbound: コアが呼ぶチャネルの受信の部品（name は inbound の名前、step は accept、process、mail、channelId は受けたチャネル。形は app/server の inboundCalls.ts）
 * - page: マニフェストの site_pages のサイトのページの要求。path は宣言の path、site はページを返すサイト（channel はサイトのチャネルの ID、origin は要求のホストのオリジン）、params はパスの値
 */
export type CodeRequest = Readonly<{ trigger: 'request'; request: Request; caller?: Immutable<AppCaller>; delivery?: Readonly<{ endUser: Immutable<AppDeliveryEndUser> | null }>; screen?: Readonly<{ apiOrigin: string }>; provide?: Readonly<{ port: string; method: string }>; publisher?: Readonly<{ kind: 'dispatch' | 'external_key'; name: string }>; inbound?: Readonly<{ name: string; step: 'accept' | 'process' | 'mail'; channelId: string }>; page?: Readonly<{ path: string; site: Readonly<{ channel: string; origin: string }>; params: Readonly<Record<string, string>> }>; preview?: true }>;
/** イベント（name は購読したイベントの短縮名、id は届け直しでも変わらない。data は Webhook の json の本文の data と同じ形） */
export type CodeEvent = Readonly<{ trigger: 'event'; name: string; id: string; occurredAt: string; data: unknown }>;
/** 保存と公開の前の検査（input は JSON の値） */
export type CodeCheck = Readonly<{ trigger: 'check'; name: string; input: unknown }>;
export type CodeSchedule = Readonly<{ trigger: 'schedule'; name: string; scheduledAt: string }>;
/** コードの1回の呼び出し */
export type CodeCall = CodeRequest | CodeEvent | CodeCheck | CodeSchedule;

/** 検査の答え（values は補正する値だけ。補正がなければ null） */
export type CodeChecked = Readonly<{ issues: readonly Immutable<IssueInput>[]; values: Readonly<Record<string, unknown>> | null }>;
/** イベントと定期の処理の成否 */
export type CodeDone = Readonly<{ ok: boolean }>;

/**
 * multipart/form-data の本体の部分（value は文字の値、bytes は埋め込むファイル、ref は呼び出しが渡したファイルの参照）
 * ref は、その実行の呼び出しが参照で渡したファイルだけを引ける
 */
export type CodeSendPart = Readonly<
  { name: string; value: string } | { name: string; filename: string | null; type: string; bytes: Uint8Array } | { name: string; filename: string | null; type: string; ref: string }
>;

/** 送信の指定（parts のある送信は body を付けない） */
export type CodeFetchInit = RequestInit & Readonly<{ parts?: readonly CodeSendPart[] }>;

/** 渡された操作 */
export type CodeOperations = Readonly<{
  /** 同意した操作を呼ぶ（入力と結果は JSON の値。業務の失敗は結果の JSON、口の失敗だけが codeErrorOf で読める例外） */
  call: (name: string, input?: unknown) => Promise<unknown>;
  /** 同意したバイトの操作を呼ぶ（状態、ヘッダー、バイト。口の失敗は call と同じ） */
  open: (name: string, input?: unknown) => Promise<Response>;
  /** 宣言した宛先へ送る（init の parts は、Tunasand が multipart/form-data の本体に組む部分。body は付けない） */
  fetch: (input: string | URL | Request, init?: CodeFetchInit) => Promise<Response>;
  /** プロジェクトのログに書く（本文、URL の秘密値、個人情報を書かない） */
  log: (level: 'info' | 'warn' | 'error', message: string) => Promise<void>;
}>;

/** 種類ごとの処理。受けない種類は null と書く（その種類の呼び出しは失敗になる） */
export type CodeHandlers = Readonly<{
  request: ((call: CodeRequest, operations: CodeOperations) => Response | Promise<Response>) | null;
  event: ((call: CodeEvent, operations: CodeOperations) => CodeDone | Promise<CodeDone>) | null;
  check: ((call: CodeCheck, operations: CodeOperations) => CodeChecked | Promise<CodeChecked>) | null;
  schedule: ((call: CodeSchedule, operations: CodeOperations) => CodeDone | Promise<CodeDone>) | null;
}>;

/** コードの入口 */
export type CodeHandler = (call: CodeCall, operations: CodeOperations) => Promise<Response | CodeDone | CodeChecked>;

/** 操作の失敗 */
export type CodeError = 'closed' | 'revoked' | 'limit' | 'denied' | 'unknown_operation' | 'invalid_input' | 'failed';

const registered = <T>(handler: T | null | undefined): T => {
  if (typeof handler !== 'function') throw new Error('code_trigger_unregistered');
  return handler;
};

/** コードを宣言する。モジュールの既定の export にする */
export const defineCode = (handlers: CodeHandlers): CodeHandler => async (call, operations) => {
  switch (call.trigger) {
    case 'request': return registered(handlers.request)(call, operations);
    case 'event': return registered(handlers.event)(call, operations);
    case 'check': return registered(handlers.check)(call, operations);
    case 'schedule': return registered(handlers.schedule)(call, operations);
    default: call satisfies never;
  }
  throw new Error('code_trigger_unknown');
};

const ERRORS: readonly string[] = ['closed', 'revoked', 'limit', 'denied', 'unknown_operation', 'invalid_input', 'failed'] satisfies CodeError[];

/** 操作の例外の種類（操作の例外でなければ null） */
export function codeErrorOf(error: unknown): CodeError | null {
  const code = error instanceof Error && error.name === 'OperationError' ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' && ERRORS.includes(code) ? (code as CodeError) : null;
}
