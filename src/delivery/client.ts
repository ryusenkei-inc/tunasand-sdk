import { log, logCode, logId } from '@ryusenkei/core';
import type { Collection } from '../internal/schemaDocument.ts';
import type { IssueSeverity } from '../gen/app/types.gen.ts';
import { isRecord } from '../internal/guards.ts';
import { listParams, type ListQuery, type Page, type QueryParams, searchParamsOf } from './query.ts';
import type { ChangesPage } from './changes.ts';
import { type GraphqlDocument, graphqlParams, type GraphqlResponse, type GraphqlResultOf, type GraphqlVariablesOf } from './graphql.ts';
import type { Item } from './values.ts';
import { hostedDelivery } from './hosted.ts';
import { DELIVERY_MARK_HEADERS, PERSPECTIVE_QUERY, type PerspectiveName } from '../internal/wire.ts';

/* 配信 API の読み取り: 経路の取得と、複数の経路を1回で返す一式 /bundle
   コレクションの一覧の指定: page で絞り込み・並べ替え・ページ送り（query.ts）
   接続の port: fetch と同じ形の Delivery、実装はフロントエンドの側（service binding・開発サーバーへの fetch・署名の付与）
   - Tunasand のホスティング: 既定の接続 hostedDelivery（配信の操作、hosted.ts）。サイトのコードは外部のホスティングと同じ関数を使う
   読む版: perspective（latest）と指定の時刻 at を、すべての経路と一式のクエリに付与（公開中以外は読み取りの資格を接続の側で Bearer に）
   一式: prefetch で取得した結果は、以降の同じパスとクエリの find・get が使用（往復なし）
   変更の一覧: changes で since の cursor から続きを読む（changes.ts、古い cursor は DeliveryError の410）
   GraphQL: graphql で永続化クエリの ID と変数を GET で送る（graphql.ts）。一式の path は graphqlPath
   失敗: 例外 DeliveryError にし、投げる前に構造化ログ tunasand_delivery_failed を1行書く
   - サイトのコードが例外を捕まえても失敗が残る
   - 一部の経路が失敗した一式は tunasand_delivery_partial */

/**
 * 公開の API への接続（path は公開の API の基点からのパスとクエリ、例: /collections/post/records?limit=10）
 * - 基点: https://<プロジェクトの ID>--api.tunasand.app/v0。接続の側が基点を前に付ける
 */
export type Delivery = (path: string, init?: RequestInit) => Promise<Response>;

/** コレクションのレコードの経路（id なしは一覧） */
export const recordsPath = (collection: string, id?: string): string => `/collections/${encodeURIComponent(collection)}/records${id === undefined ? '' : `/${encodeURIComponent(id)}`}`;

/** 1件だけのコレクションの値の経路（一覧の経路は一覧で管理するコレクションだけ） */
export const valuesPath = (collection: string): string => `/collections/${encodeURIComponent(collection)}/values`;

/** 一式の経路ごとの結果（body は経路の応答の JSON） */
export type BundleResult = Readonly<{ status: number; body: unknown }>;

/**
 * 一式の取得の結果
 * - notModified: ETag が一致、etag: 応答の ETag、stale: 失敗のため最後に成功した値
 * - partial: 一部の経路が 5xx の一式 tunasand-partial（最後に成功した値や描画の結果として保存しない）
 */
export type Prefetched = Readonly<{ notModified: boolean; etag: string | null; stale: boolean; partial: boolean }>;

/** 配信 API のエラーの本文（ErrorBody のうち SDK が読む項目） */
type ErrorFields = Readonly<{ code?: unknown; params?: unknown; issues?: unknown; request_id?: unknown }>;

/** エラーの本文の項目（GraphQL のレスポンスは errors の最初の extensions） */
const errorFieldsOf = (body: string): ErrorFields => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return {};
  }
  if (!isRecord(parsed)) return {};
  const first: unknown = Array.isArray(parsed.errors) ? parsed.errors[0] : undefined;
  if (parsed.code === undefined && isRecord(first) && isRecord(first.extensions)) return first.extensions as ErrorFields;
  return parsed as ErrorFields;
};

/** エラーの本文の検査の結果の1件（API の Issue と同じ形。このクライアントは契約のパッケージに依存しない） */
type Issue = Readonly<{ path: string; code: string; message: string; params?: Readonly<Record<string, string | number>>; severity: IssueSeverity }>;

/**
 * 配信 API の取得の失敗
 * - call: 失敗した経路、status: 応答のステータス
 * - code・params・issues・requestId: エラーの本文（problem+json の code、params、issues、request_id）の値
 *   本文が JSON でなければ undefined
 */
export class DeliveryError extends Error {
  readonly call: string;
  readonly status: number;
  readonly code: string | undefined;
  readonly params: Readonly<Record<string, unknown>> | undefined;
  readonly issues: readonly Issue[] | undefined;
  readonly requestId: string | undefined;
  constructor(call: string, status: number, body: string) {
    super(`配信 API ${call}: ${status}${body ? ` ${body}` : ''}`);
    this.name = 'DeliveryError';
    this.call = call;
    this.status = status;
    const fields = errorFieldsOf(body);
    this.code = typeof fields.code === 'string' ? fields.code : undefined;
    this.params = typeof fields.params === 'object' && fields.params !== null ? (fields.params as Record<string, unknown>) : undefined;
    this.issues = Array.isArray(fields.issues) ? (fields.issues as Issue[]) : undefined;
    this.requestId = typeof fields.request_id === 'string' ? fields.request_id : undefined;
  }
}

/**
 * 取得の失敗の例外を作り、構造化ログを1行書く（経路、状態、エラーのコード、要求の ID。本文と値は書かない）
 * - ログは @ryusenkei/core の log（Workers のログは JSON の行をフィールドに分解する）
 * - 404（get で見つからない）と410（changes の古い cursor、取り直す）は警告、ほかはエラーのレベル
 */
function deliveryFailure(call: string, status: number, body: string): DeliveryError {
  const error = new DeliveryError(call, status, body);
  log(status === 404 || status === 410 ? 'warn' : 'error', 'tunasand_delivery_failed', { call: logId(call), status, code: error.code === undefined ? null : logCode(error.code), requestId: error.requestId === undefined ? null : logId(error.requestId) });
  return error;
}

/** 配信 API の中のパスとクエリ（一式の path と結果のキー） */
export const subPath = (path: string, params: QueryParams = {}): string => {
  const q = searchParamsOf(params).toString();
  return `${path}${q ? `?${q}` : ''}`;
};

/** 一式（/bundle）の path に渡す GraphQL のパスとクエリ（graphql の取得が一式の結果を引くキーと同じ） */
export const graphqlPath = <D extends GraphqlDocument<unknown, never>>(document: D, variables?: GraphqlVariablesOf<D>, operationName?: string): string =>
  subPath('/graphql', graphqlParams(document, variables, operationName));

/** 変数を求めないドキュメントは変数を省ける */
type VariablesArg<D> = Record<string, never> extends GraphqlVariablesOf<D> ? [variables?: GraphqlVariablesOf<D>] : [variables: GraphqlVariablesOf<D>];

/**
 * 配信 API の読み取り
 * - delivery: 接続（省略はホスティングの配信の操作、hosted.ts。外部のホスティングは service binding か公開の URL の接続を渡す）
 * - perspective: 読む版（latest は公開していない編集を含む最新の版、なしは公開中）
 * - at: 指定の時刻（今以後、その時刻に公開中になる版）
 */
export function createDeliveryClient(delivery: Delivery = hostedDelivery(), { perspective, at }: { perspective?: PerspectiveName; at?: string } = {}) {
  const query = (params: QueryParams = {}) =>
    searchParamsOf({ ...params, ...(perspective && perspective !== 'published' ? { [PERSPECTIVE_QUERY.perspective]: perspective } : {}), ...(at ? { [PERSPECTIVE_QUERY.at]: at } : {}) });
  const url = (path: string, params?: QueryParams) => {
    const q = query(params).toString();
    return `${path}${q ? `?${q}` : ''}`;
  };
  let bundled: ReadonlyMap<string, BundleResult> = new Map();

  /** 取得（404は undefined、ほかの失敗は例外、一式で取得済みならその結果） */
  const find = async <T>(path: string, params: QueryParams = {}): Promise<T | undefined> => {
    const hit = bundled.get(subPath(path, params));
    if (hit) {
      if (hit.status === 404) return undefined;
      if (hit.status < 200 || hit.status >= 300) throw deliveryFailure(path, hit.status, JSON.stringify(hit.body));
      return hit.body as T;
    }
    const res = await delivery(url(path, params));
    if (res.status === 404) return undefined;
    if (!res.ok) throw deliveryFailure(path, res.status, await res.text());
    return (await res.json()) as T;
  };

  /** 取得（404も例外） */
  const get = async <T>(path: string, params?: QueryParams): Promise<T> => {
    const v = await find<T>(path, params);
    if (v === undefined) throw deliveryFailure(path, 404, '');
    return v;
  };

  /**
   * コレクションの一覧の1ページ（path はコレクションの一覧の経路、例: `recordsPath('post')`）
   * - query: 絞り込み・並べ替えと limit（なしは既定の件数）、次のページは前の応答の next を cursor に
   * - 一式で同じ path とクエリを取得済みならその結果（一式の path は `subPath(path, listParams(query))`）
   */
  const page = <I = Item, T extends Collection = Collection>(path: string, query: ListQuery<T> = {}): Promise<Page<I>> => get<Page<I>>(path, listParams(query));

  /**
   * 経路の一覧を一式の1回で取得（paths は配信 API の中のパスとクエリ、`*` の区画は一覧の id ごとに展開）
   * - ifNoneMatch: 前回の ETag（一致すれば notModified で、結果は未取得）
   */
  const prefetch = async (paths: readonly string[], { ifNoneMatch }: { ifNoneMatch?: string } = {}): Promise<Prefetched> => {
    const q = query();
    for (const p of paths) q.append('path', p);
    const res = await delivery(`/bundle?${q}`, ifNoneMatch ? { headers: { 'if-none-match': ifNoneMatch } } : {});
    if (res.status === 304) return { notModified: true, etag: ifNoneMatch ?? null, stale: false, partial: false };
    if (!res.ok) throw deliveryFailure('/bundle', res.status, await res.text());
    const { results } = (await res.json()) as { results: Record<string, BundleResult> };
    bundled = new Map(Object.entries(results));
    if (res.headers.has(DELIVERY_MARK_HEADERS.partial)) log('warn', 'tunasand_delivery_partial', { call: '/bundle', failed: Object.values(results).filter((r) => r.status >= 500).length });
    return { notModified: false, etag: res.headers.get('etag'), stale: res.headers.has(DELIVERY_MARK_HEADERS.stale), partial: res.headers.has(DELIVERY_MARK_HEADERS.partial) };
  };

  /**
   * 変更の一覧の1ページ（since は前回の next、null は全件の取得から）
   * - 410（保存の期間を過ぎた cursor）は DeliveryError、since なしで取り直す
   */
  const changes = (since: string | null, { limit }: { limit?: number } = {}): Promise<ChangesPage> => get<ChangesPage>('/changes', { ...(since ? { since } : {}), ...(limit !== undefined ? { limit: String(limit) } : {}) });

  /**
   * GraphQL の取得（GET <基点>/graphql、永続化クエリの ID と、キーの順に並べた変数）
   * - 状態200はレスポンスのまま（フィールドのエラーは errors）
   * - data のない応答（4xx、5xx）は DeliveryError（code はエラーの extensions.code）
   * - 一式で同じ graphqlPath を取得済みならその結果
   */
  const graphql = async <D extends GraphqlDocument<unknown, never>>(document: D, ...[variables]: VariablesArg<D>): Promise<GraphqlResponse<GraphqlResultOf<D>>> => {
    const params = graphqlParams(document, variables);
    const hit = bundled.get(subPath('/graphql', params));
    if (hit) {
      if (hit.status < 200 || hit.status >= 300) throw deliveryFailure('/graphql', hit.status, JSON.stringify(hit.body));
      return hit.body as GraphqlResponse<GraphqlResultOf<D>>;
    }
    const res = await delivery(url('/graphql', params));
    if (!res.ok) throw deliveryFailure('/graphql', res.status, await res.text());
    return (await res.json()) as GraphqlResponse<GraphqlResultOf<D>>;
  };

  /**
   * プロジェクトの公開中のファイルの本体（GET <基点>/files/<id>/content。画像はメタ情報をマスクした実体）
   * - 資格が能力 files の read を持つ。公開していないファイルは404で undefined、ほかの失敗は DeliveryError
   */
  const file = async (id: string): Promise<Response | undefined> => {
    const path = `/files/${encodeURIComponent(id)}/content`;
    const res = await delivery(path);
    if (res.status === 404) return undefined;
    if (!res.ok) throw deliveryFailure(path, res.status, await res.text());
    return res;
  };

  return { find, get, page, prefetch, changes, graphql, file };
}

/** 配信 API の読み取り（createDeliveryClient の戻り値） */
export type DeliveryClient = ReturnType<typeof createDeliveryClient>;
