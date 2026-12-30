import { isBotUserAgent } from '@ryusenkei/web/analytics';
import type * as Gen from './gen/app/types.gen.ts';
import { zonedOf } from '@tunasand/foundation/datetime';
import type { Delivery } from './delivery/client.ts';
import { hostedDelivery } from './delivery/hosted.ts';
import type { Immutable } from './internal/immutable.ts';

/* 公開の SDK のエントリポイント analytics: サイトの閲覧の判定と記録
   記録: recordView が content-views の公開の操作 POST /v0/apps/content-views/views:record を呼ぶ
   - Tunasand のホスティングでも自前の Worker でも同じ関数
   - 判定: viewOf（GET で200の HTML、閲覧者の User-Agent がボットでない）。閲覧でなければ送らない
   - 接続: delivery を省くとホスティングの配信の操作。自前の Worker は API の鍵の接続（Delivery のバインディングか公開の URL）
   - 閲覧者の接続元: 自前の Worker は閲覧者の IP（既定は要求の cf-connecting-ip）を tunasand-viewer-ip で送る
     ホスティングは Tunasand が付ける
   - プロジェクトは接続の資格から決まる。記録先の形（列、データセット）は Tunasand の内側で、SDK は持たない */

/** パスから種類と ID への対応（利用側が定義、例: /articles/<id> は記事） */
export type Classify = (path: string) => { kind: string; id: string };

/** 閲覧のイベント（project はプロジェクトの基盤の ID。記録のときにカーネルが付ける） */
export type ViewEvent = Readonly<{ kind: string; id: string; path: string; date: string; event: 'view'; project?: string }>;

/** 閲覧の記録の入力（recordView が送る本文） */
export type ViewInput = Immutable<Gen.ViewInput>;

/** 閲覧の記録の入力の上限（kind と id の長さ、path の長さ） */
export const VIEW_INPUT_LIMITS = { textLength: 256, pathLength: 2048 } as const;

/** 閲覧者の接続元の IP を送るヘッダー（自前の Worker のサイトの API の鍵の要求だけ） */
const VIEWER_IP_HEADER = 'tunasand-viewer-ip';

/** イベントにする設定 */
export type ViewOptions = Readonly<{ classify: Classify; timeZone: string }>;

/** 要求の User-Agent がボットか */
export const isBotRequest = (request: Request): boolean => isBotUserAgent(request.headers.get('user-agent'));

/** 閲覧のイベント（対象: GET で応答が200の HTML・ボット以外、ほかは null） */
export function viewOf(request: Request, response: Response, { classify, timeZone }: ViewOptions): ViewEvent | null {
  if (request.method !== 'GET' || response.status !== 200) return null;
  if (!response.headers.get('content-type')?.includes('text/html') || isBotRequest(request)) return null;
  const path = new URL(request.url).pathname;
  const { kind, id } = classify(path);
  return { kind, id, path, date: zonedOf(Date.now(), timeZone).toPlainDate().toString(), event: 'view' };
}

/** 閲覧の記録の公開の操作（閲覧の記録のアプリ content-views）の、配信 API の基点からのパス */
const VIEW_RECORD_PATH = '/apps/content-views/views:record';

/** 記録の設定（delivery は配信 API の接続、viewerIp は閲覧者の IP で、省くと要求の cf-connecting-ip） */
export type RecordViewOptions = ViewOptions & Readonly<{ delivery?: Delivery; viewerIp?: string | null }>;

/**
 * 閲覧を記録する（閲覧でなければ送らずに false。Tunasand が受け付けたら true、拒否と失敗は false で、例外にしない）
 * 応答を返した後の処理（waitUntil）で呼ぶ
 */
export async function recordView(request: Request, response: Response, { delivery = hostedDelivery(), viewerIp, ...options }: RecordViewOptions): Promise<boolean> {
  const view = viewOf(request, response, options);
  if (!view) return false;
  const ip = viewerIp === undefined ? request.headers.get('cf-connecting-ip') : viewerIp;
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(ip && { [VIEWER_IP_HEADER]: ip }) };
  const body = JSON.stringify({ kind: view.kind.slice(0, VIEW_INPUT_LIMITS.textLength), id: view.id.slice(0, VIEW_INPUT_LIMITS.textLength), path: view.path.slice(0, VIEW_INPUT_LIMITS.pathLength), date: view.date });
  try {
    const res = await delivery(VIEW_RECORD_PATH, { method: 'POST', headers, body });
    await res.body?.cancel();
    return res.status === 204;
  } catch {
    return false;
  }
}
