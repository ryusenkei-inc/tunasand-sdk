/// <reference types="node" />
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { pathToFileURL } from 'node:url';
import { SECRET_TOKEN_PREFIXES } from '../internal/wire.ts';
import type { Delivery } from '../delivery/index.ts';

/* 公開の SDK のエントリポイント site/dev: 導入先のサイトを手元で開発・テストするときの配信 API（Node だけ、devDependencies で使用）
   記録の再生 fixtureDelivery: サイトが持つ応答の JSON（1回の呼び出しが1ファイル、名前は fixtureName）を返却、記録にない呼び出しは失敗
   中継 relayDelivery: 公開の配信 API へ API の鍵で中継（読み取りの GET・HEAD だけ、手元からの送信を本番に届かせない）
   - 公開中以外の版: 要求の Bearer が読み取りの資格（手元のサーバーのチケットなど、中継先では照合できない）なら、readToken（中継先の読み取りのトークン）に替える
   サーバー serveDelivery: 受けたパスを上の配信 API へ（戻り値の origin が手元で開発するサイトの公開の API の基点） */

/** 記録の1件（記録のファイルの JSON） */
export type FixtureResponse = Readonly<{ method: string; path: string; status: number; headers: Record<string, string>; body: string }>;

/** 呼び出しの記録のファイル名（メソッド・パス・If-None-Match・本文のハッシュ） */
export const fixtureName = (method: string, path: string, ifNoneMatch = '', body = ''): string => `${createHash('sha256').update(`${method.toUpperCase()} ${path}\n${ifNoneMatch}\n${body}`).digest('hex').slice(0, 16)}.json`;

/** 記録のディレクトリの URL（末尾はスラッシュ） */
const dirUrl = (dir: string | URL): URL => {
  const url = dir instanceof URL ? dir : pathToFileURL(dir);
  return url.href.endsWith('/') ? url : new URL(`${url.href}/`);
};

/** 記録の再生（port Delivery、dir は記録のディレクトリ） */
export function fixtureDelivery(dir: string | URL): Delivery {
  const base = dirUrl(dir);
  return async (path, init = {}) => {
    const method = (init.method ?? 'GET').toUpperCase();
    const file = new URL(fixtureName(method, path, new Headers(init.headers).get('if-none-match') ?? '', typeof init.body === 'string' ? init.body : ''), base);
    if (!existsSync(file)) throw new Error(`no delivery API fixture: ${method} ${path} (${file.pathname.split('/').at(-1)})`);
    const { status, headers, body } = JSON.parse(readFileSync(file, 'utf8')) as FixtureResponse;
    return new Response(status === 304 ? null : body, { status, headers });
  };
}

/** 公開の API の中継先（base は公開の API の基点、例: https://<プロジェクトの ID>--api.tunasand.app/v0） */
export type Upstream = Readonly<{ base: string; apiKey: string; readToken?: string }>;

const READ_METHODS = new Set(['GET', 'HEAD']);

/** 公開の配信 API への中継（port Delivery、読み取りだけで書き込みの操作は405） */
export function relayDelivery({ base, apiKey, readToken }: Upstream): Delivery {
  return async (path, init = {}) => {
    const method = (init.method ?? 'GET').toUpperCase();
    if (!READ_METHODS.has(method)) return new Response('手元の中継は読み取りだけ', { status: 405, headers: { allow: 'GET, HEAD' } });
    const url = `${base.replace(/\/$/, '')}${path}`;
    const headers = new Headers(init.headers);
    const bearer = headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const reads = bearer.startsWith(SECRET_TOKEN_PREFIXES.readToken) || bearer.startsWith(SECRET_TOKEN_PREFIXES.perspectiveTicket);
    headers.set('authorization', `Bearer ${reads && readToken ? readToken : apiKey}`);
    return fetch(url, { ...init, method, headers });
  };
}

// fetch は圧縮された本文を展開して返すため、圧縮と長さの見出しをコピーするとサイトが展開済みの本文をもう一度展開して失敗する
const DECODED_BODY_HEADERS = new Set(['content-encoding', 'content-length', 'transfer-encoding']);

/** 手元の配信 API のサーバー（失敗は502、戻り値は公開の API の基点として使う origin と停止の関数） */
export async function serveDelivery(delivery: Delivery, options: Readonly<{ port?: number; hostname?: string }> = {}): Promise<Readonly<{ origin: string; close: () => Promise<void> }>> {
  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const path = req.url ?? '/';
    const headers = Object.entries(req.headers).flatMap(([k, v]): [string, string][] => (typeof v === 'string' && k !== 'host' ? [[k, v]] : []));
    try {
      const response = await delivery(path, { method: req.method ?? 'GET', headers, ...(chunks.length ? { body: Buffer.concat(chunks).toString('utf8') } : {}) });
      const out: Record<string, string> = {};
      response.headers.forEach((v, k) => {
        if (!DECODED_BODY_HEADERS.has(k)) out[k] = v;
      });
      res.writeHead(response.status, out);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (e) {
      res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }).end(e instanceof Error ? e.message : String(e));
    }
  });
  const hostname = options.hostname ?? '127.0.0.1';
  await new Promise<void>((resolve) => server.listen(options.port ?? 0, hostname, resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : options.port;
  return { origin: `http://${hostname}:${port}`, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

