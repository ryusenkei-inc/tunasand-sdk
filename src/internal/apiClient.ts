import type { Issue } from '../app/server/types.ts';
import type { API_BASE } from './apiBase.ts';
import { keyedHeaders } from './idempotency.ts';

/* 公開の API（/v0）の呼び出しの共通の部分: 失敗の型、クライアントの型、パスと問い合わせの組み立て */

/**
 * 公開の API の失敗
 * - status: 応答の状態（届かなかったときは0）
 * - code、params、issues、requestId: エラーの本文（problem+json）の値。本文が JSON でなければ undefined
 * - body: 応答の本文（アプリの経路の応答にそのまま返す）
 */
export class DataApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly params: Readonly<Record<string, unknown>> | undefined;
  readonly issues: readonly Issue[] | undefined;
  readonly requestId: string | undefined;
  readonly body: string;
  constructor(call: string, status: number, body: string) {
    super(`Tunasand API ${call}: ${status}${body ? ` ${body.slice(0, 500)}` : ''}`);
    this.name = 'DataApiError';
    this.status = status;
    this.body = body;
    const fields = parsed(body);
    this.code = typeof fields.code === 'string' ? fields.code : undefined;
    this.params = typeof fields.params === 'object' && fields.params !== null ? (fields.params as Record<string, unknown>) : undefined;
    this.issues = Array.isArray(fields.issues) ? (fields.issues as Issue[]) : undefined;
    this.requestId = typeof fields.request_id === 'string' ? fields.request_id : undefined;
  }
}

function parsed(body: string): Readonly<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(body);
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** 公開の API を呼ぶクライアント（path は /v0 から。アプリのサーバーは ctx.workspace、画面はワークスペースが渡すクライアント） */
export type ApiClient = Readonly<{
  fetch(path: `${typeof API_BASE}/${string}`, init?: RequestInit): Promise<Response>;
  /** 送信の進み（送ったバイト数）を出して送る fetch（あるクライアントだけ。大きなファイルの部分の中継の送信が使い、なければ fetch で終わりだけ数える） */
  fetchUpload?(path: `${typeof API_BASE}/${string}`, init: RequestInit, onProgress: (sentBytes: number) => void): Promise<Response>;
}>;

/** 公開の API のメソッド */
export type ApiMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

/** 公開の API に要求を送る（CLI の要求の唯一の道。json は JSON の本文の文字列。GET でない要求は冪等の鍵を付ける） */
export const apiSend = (client: ApiClient, method: ApiMethod, path: `${typeof API_BASE}/${string}`, json?: string): Promise<Response> =>
  client.fetch(path, { method, headers: keyedHeaders(method, json === undefined ? {} : { 'content-type': 'application/json' }), ...(json !== undefined && { body: json }) });

/** 公開の API の呼び出し（本文は JSON、204は undefined、失敗は DataApiError。GET でない呼び出しは冪等の鍵を付ける） */
export async function apiCall<T>(client: ApiClient, method: ApiMethod, path: `${typeof API_BASE}/${string}`, body?: unknown): Promise<T> {
  const res = await apiSend(client, method, path, body === undefined ? undefined : JSON.stringify(body));
  if (!res.ok) throw new DataApiError(method, res.status, await res.text());
  return (res.status === 204 ? undefined : await res.json()) as T;
}
