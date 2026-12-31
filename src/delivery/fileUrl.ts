/* ファイルの配信の URL
   オリジン: プロジェクトごとに1つのホスト名。設定はひな形で、{project} をプロジェクトの ID（base32）に置き換える（https://{project}.tunasandusercontent.com）
   パス: /<ファイルの ID>（UUID）だけ。種類、寸法、拡張子、名前を含めない（寸法は配信 API の応答）。変換とダウンロードはクエリ */

const SEGMENT = /^[A-Za-z0-9_-]+$/;
const PROJECT_SLOT = '{project}';

/** 配信のオリジンのひな形から、プロジェクトの配信のオリジン（project は基盤の ID（base32）、ひな形に {project} がなければ null） */
function mediaOriginOf(template: string, project: string): string | null {
  if (!template.includes(PROJECT_SLOT) || !SEGMENT.test(project)) return null;
  const origin = template.replace(PROJECT_SLOT, project.toLowerCase());
  return URL.canParse(origin) ? new URL(origin).origin : null;
}

/** 実体の配信の URL（オリジンか ID の形が違えば null） */
export function mediaUrlIn(template: string, project: string, id: string): string | null {
  const origin = SEGMENT.test(id) ? mediaOriginOf(template, project) : null;
  return origin && `${origin}/${id}`;
}

/** 配信 URL のパスの要素 */
export type MediaPath = Readonly<{ id: string }>;

const FILE_PATH = /^\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** 配信 URL のパスを解析（実体の UUID だけのパスのほかは null） */
export function parseMediaPath(pathname: string): MediaPath | null {
  const id = FILE_PATH.exec(pathname)?.[1];
  return id ? { id } : null;
}
