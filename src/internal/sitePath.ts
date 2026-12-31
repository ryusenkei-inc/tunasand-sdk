import { siteRequestPathOf } from '../cli/artifact/format/siteIndex.ts';

/**
 * URL のパスを、区間を復号したサイトの正規の形（成果物の索引の静的ファイルのパスと同じ規則）にする
 * - %符号化したパス（レコードの _path、_public_path）も、復号した文字のパスも同じ形になる
 * - 末尾の印 mark（ページの `/`、規則の `/*`）があれば残す。区間に / を符号化したもの、空と . と .. の区間、制御文字ほかは null
 */
export function sitePathOf(path: string, mark?: '/' | '/*'): string | null {
  const marked = mark !== undefined && path.endsWith(mark);
  const base = marked ? path.slice(0, -mark.length) : path;
  if (marked && base === '') return path;
  const normal = siteRequestPathOf(base);
  return normal === null ? null : `${normal}${marked ? mark : ''}`;
}
