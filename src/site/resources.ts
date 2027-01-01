import type * as Gen from '../gen/app/types.gen.ts';
import type { Immutable } from '../internal/immutable.ts';
import { operations } from './operations.ts';

/* 公開の SDK のエントリポイント site/resources: サイトの資源（同意した database と storage、期限つきの値、トークン）と、成果物の静的ファイルの読み取りのクライアント
   プロジェクトの公開中のファイルは、公開の API（delivery の createDeliveryClient の file）で読む
   処理している呼び出しの操作（`operations()`）を使う。実行環境に固有の機能を使わず、どの実行環境でも同じコードで動く
   業務の失敗は結果の値で返し、口の失敗（宣言にない名前は denied、入力の形の誤りは invalid_input）は OperationError の例外 */

export type SiteBatchResult = Immutable<Gen.SiteBatchResult>;
export type SiteBucketScope = Immutable<Gen.SiteBucketScope>;
export type SiteDone = Immutable<Gen.SiteDone>;
export type SiteRow = Immutable<Gen.SiteRow>;
export type SiteScreenTokenClaims = Immutable<Gen.SiteScreenTokenClaims>;
export type SiteSqlValue = Immutable<Gen.SiteSqlValue>;
export type SiteStatement = Immutable<Gen.SiteStatement>;
export type SiteStorageList = Immutable<Gen.SiteStorageList>;
export type SiteStorageWritten = Immutable<Gen.SiteStorageWritten>;
export type SiteValueWritten = Immutable<Gen.SiteValueWritten>;

/** 画像の変換の指定（配信の URL のクエリ。rect は元の画像の切り抜きの画素） */
type ImageParams = Immutable<Gen.ImageParams>;

/** 資源の操作の名前（文書の SiteOperationCall） */
type SiteOperationName = Gen.SiteOperationCall['name'];
type SiteOperationInput<N extends SiteOperationName> = Immutable<Extract<Gen.SiteOperationCall, { name: N }>['input']>;
type SiteOperationOutput<N extends SiteOperationName> = Immutable<Extract<Gen.SiteOperationResult, { name: N }>['result']>;

const call = <N extends SiteOperationName>(name: N, input: SiteOperationInput<N>): Promise<SiteOperationOutput<N>> => operations().call(name, input) as Promise<SiteOperationOutput<N>>;
const open = <N extends SiteOperationName>(name: N, input: SiteOperationInput<N>): Promise<Response> => operations().open(name, input);

/** 1つの文の結果（失敗はバッチと同じ値） */
export type SiteQueryResult = Readonly<{ rows: readonly SiteRow[] }> | Exclude<SiteBatchResult, Readonly<{ results: unknown }>>;

/** 同意した database の定義（name は宣言の名前。shard は分割キーを宣言した定義では必須の値で、宣言のない定義には渡さない） */
export function database(name: string, options: Readonly<{ shard?: string }> = {}) {
  const batch = (statements: readonly SiteStatement[]): Promise<SiteBatchResult> => call('site.database.batch', { database: name, statements, ...(options.shard !== undefined && { shard: options.shard }) });
  return Object.freeze({
    /** 文を順に1つのトランザクションで実行する（1つでも失敗すれば全部を取り消す） */
    batch,
    /** 1つの文を実行する */
    query: async (sql: string, params: readonly SiteSqlValue[] = []): Promise<SiteQueryResult> => {
      const result = await batch([{ sql, params }]);
      return 'results' in result ? { rows: result.results[0] ?? [] } : result;
    },
  });
}

const base64Of = (bytes: Uint8Array): string => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

/** 同意した storage の定義（name は宣言の名前） */
export function storage(name: string) {
  return Object.freeze({
    /** 取得する（ないものは null。本文と content-type の応答） */
    get: async (key: string): Promise<Response | null> => {
      const response = await open('site.storage.get', { storage: name, key });
      return response.status === 404 ? null : response;
    },
    put: (key: string, body: Uint8Array | string, contentType: string): Promise<SiteStorageWritten> =>
      call('site.storage.put', { storage: name, key, base64: base64Of(typeof body === 'string' ? new TextEncoder().encode(body) : body), content_type: contentType }),
    delete: (keys: readonly string[]): Promise<SiteDone> => call('site.storage.delete', { storage: name, keys }),
    /** キーの順の一覧（cursor は前の結果の cursor） */
    list: (options: Readonly<{ prefix?: string; cursor?: string | null; limit?: number }> = {}): Promise<SiteStorageList> =>
      call('site.storage.list', { storage: name, ...options }),
  });
}

/** 期限つきの値（消えてもよい値だけ。書いた直後の取得で、前の値か値がないことがある） */
export function expiringValues() {
  return Object.freeze({
    get: async (key: string): Promise<string | null> => (await call('site.values.get', { key })).value,
    getMany: async (keys: readonly string[]): Promise<ReadonlyMap<string, string> | 'too_large'> => {
      const found = await call('site.values.get_many', { keys });
      return 'error' in found ? found.error : new Map(Object.entries(found.values));
    },
    put: (key: string, value: string, ttlSec: number): Promise<SiteValueWritten> => call('site.values.put', { key, value, ttl_sec: ttlSec }),
    erase: async (): Promise<void> => { await call('site.values.erase', {}); },
  });
}

/** トークンの取得の結果（wait は1つ取ったので、wait_ms の後に取り直さずに進む） */
export type TokenGrant = Immutable<Gen.SiteTokenGrant>;

/**
 * トークンの区画の指定（scope の省略は site）
 * - site: サイトの全体で1つの区画
 * - client: 接続元ごとの区画。接続元は Tunasand が解決し、IP をコードに渡さない。接続元を解決できない呼び出し
 *   （プレビュー、起動の確認、イベント、定期の処理）は、すべて1つの共通の区画で数える
 */
export type TokenScope = Readonly<{ scope?: SiteBucketScope }>;

/** 待ちと停止のあるトークン（1つのキーで直列に処理する。同じキーには同じ per_second と burst を渡す。区画ごとに別に数える） */
export function tokenBuckets() {
  return Object.freeze({
    take: (key: string, { per_second, burst }: Pick<SiteOperationInput<'site.buckets.take'>, 'per_second' | 'burst'>, maxWaitMs = 0, { scope = 'site' }: TokenScope = {}): Promise<TokenGrant> =>
      call('site.buckets.take', { key, per_second, burst, max_wait_ms: maxWaitMs, scope }),
    pause: async (key: string, ms: number, { scope = 'site' }: TokenScope = {}): Promise<void> => { await call('site.buckets.pause', { key, ms, scope }); },
  });
}

/**
 * 実行しているデプロイの成果物の静的ファイル（path はリクエストのパス。リクエストの振り分けと同じ対応で引く）
 * 応答の状態: 200、ないパスは404、大きさの上限を超えるファイルは413
 */
export const staticFile = (path: string): Promise<Response> => open('files.static', { path });

/** 署名するファイル（collection はコレクションのスラッグか ID、field はファイルか本文の項目、file はその項目が指すファイルの ID、end_user は本人の代理の本人） */
export type SignFileTarget = Omit<SiteOperationInput<'files.sign'>, 'expires_in_sec' | 'image'>;

/**
 * レコードの項目が指すファイルの配信の URL（expiresInSec は署名の期限までの秒で、既定は1時間、上限は1日。image は画像の変換の指定）
 * レコードは配信の操作と同じ判定で読む。提供の範囲を限ったファイルは署名つきの期限つきの URL、全員に提供するファイルは署名のない URL
 * 読めないレコード、項目が指さないファイル、公開中でないファイルは null。能力の権利を要する読み取りか本人の読み取りに同意したサイトだけが使える
 */
export const signFile = async (target: SignFileTarget, { expiresInSec, image }: Readonly<{ expiresInSec?: number; image?: ImageParams }> = {}): Promise<string | null> =>
  (await call('files.sign', { ...target, ...(expiresInSec !== undefined && { expires_in_sec: expiresInSec }), ...(image && { image }) })).url;

/**
 * エンドユーザーとしての表示で表示するエンドユーザーの ID（ワークスペースの管理者が開いたプレビューだけ。ほかの実行は null）
 * サイトは、自分のセッションの代わりにこの人を本人とする。実行は読み取りだけで、ほかの人の本人の申告は拒否される
 */
const previewEndUser = async (): Promise<string | null> => (await call('site.preview.end_user', {})).end_user;

/**
 * 自分の画面（マニフェストの ui）から届いた画面のトークンの検証（`Authorization: Bearer <token>` の値は先頭の `Bearer ` を除いて渡す）
 * 署名、宛先（自分のインストール済みアプリ）、発行者、期間、環境が合えばクレーム、ほかは null。鍵と JWKS の取得は Tunasand が行う
 */
export const verifyScreenToken = async (token: string): Promise<SiteScreenTokenClaims | null> => (await call('screen_token.verify', { token })).claims;
