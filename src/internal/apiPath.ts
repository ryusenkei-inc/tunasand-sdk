import { createClient } from '../gen/workspace/client/index.ts';
import { API_BASE } from './apiBase.ts';

/* 公開の API の操作のパス（文書 workspace.json の生成の要求の型 <操作>Data の url と path。文書と違う字面は型の誤り） */

/** 経路を組むだけの生成のクライアント（送らない） */
const PATHS = createClient({ baseUrl: '' });

type PathArgs<D> = D extends Readonly<{ path: infer P extends Readonly<Record<string, string>> }> ? [path: P] : [path?: undefined];

/** 操作のパス（基点 /v0 からの相対。D は生成の要求の型、url はその url、path は url の {名前} の値） */
export function apiPathOf<D extends Readonly<{ url: `${typeof API_BASE}/${string}` }>>(url: D['url'], ...path: PathArgs<D>): string {
  return PATHS.buildUrl({ url, path: path[0] }).slice(API_BASE.length);
}
