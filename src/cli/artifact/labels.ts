import type { SiteIndexProblem } from '../../gen/app/types.gen.ts';
import type { BuildFinding, BuildProblem, ReviewedCode } from './artifact.ts';

/* tunasand site build の文: 見つけたものと、何を修正するか */

const FIXES: Readonly<Record<Exclude<BuildProblem, 'index'>, (detail: string) => string>> = {
  syntax: (d) => `構文の誤り（${d}）。ビルドの出力が ESM かを確かめる`,
  platform_import: (d) => `${d} は使えない。@tunasand/sdk/site/operations の operations() に替える`,
  node_import: (d) => `${d} は実行環境にない。Web 標準の API に替えるか、使うライブラリを外す`,
  remote_import: (d) => `URL からの import（${d}）はできない。ビルドに含める`,
  bare_import: (d) => `${d} がビルドに含まれていない。バンドラーの external から外す`,
  missing_module: (d) => `import の先 ${d} が成果物にない。ビルドの出力のディレクトリに含める`,
  dynamic_import: (d) => `実行のときに決まる import（${d}）はできない。文字列の定数の import に替える`,
  eval: (d) => `${d} は要求の間に実行できない。使うライブラリを、実行時のコンパイルをしない設定か別の版に替える`,
  wasm_compile: (d) => `${d} は要求の間に実行できない。.wasm を import し、得た Module を渡す`,
  context_enter: (d) => `${d} は実行環境にない。run に替える`,
  source_map: (d) => `source map の参照（${d}）がある。ビルドの sourcemap を無効にする`,
  no_default_export: () => '入口に default の export がない。defineCode の値を export default する',
  private_key: () => '秘密鍵が入っている。コードから除き、漏れた鍵を失効させる',
  token: (d) => `${d} のトークンの形の値が入っている。コードから除き、漏れたトークンを失効させる`,
  environment_value: (d) => `環境の値 ${d} がそのまま入っている。ビルドに埋め込まず、操作か設定から読む`,
  origin: (d) => `公開の段階で変更されるオリジン ${d} が入っている。要求の URL から読む`,
  local_path: () => 'ビルドした PC のホームのパスが入っている。ビルドの設定で除く',
  local_origin: (d) => `開発のオリジン ${d} が入っている。事前に描画するページでは、相対の URL にする`,
  missing_dir: (d) => `ディレクトリ ${d} がない。先にサイトをビルドする`,
  unsupported_module: (d) => `コードのディレクトリに置けない種類（${d || '拡張子なし'}）。静的ファイルのディレクトリに移すか、ビルドの出力から除く`,
  module_path: () => 'コードのファイルの名前に使える文字は、英数字と . _ - だけ（先頭は . 以外）',
  file_path: () => '静的ファイルの名前に ? # \\ と制御文字は使えない',
  unused_file: (d) => `${d} は読まれない。除く（転送とヘッダーは、サイトのコードで返す）`,
  secret_file: (d) => `秘密値のファイル ${d} が出力にある。public とビルドの出力から除く`,
  map_file: () => 'source map は成果物に含めない。ビルドの sourcemap を無効にする',
  linked_file: () => 'リンクは成果物に含めない。実体を置く',
  unused_review: (d) => `確認済みの式 ${d} に当たるものがない。reviewed から除く`,
  missing_page: (d) => `${d} で返すファイルがない。サイトをビルドし直す`,
  migration: (d) => `マイグレーションを使えない（${d}）。<データベースの宣言の名前>/<4桁の番号>_<名前>.sql に、トランザクションの制御と PRAGMA のない SQL を置く`,
};

const INDEX_FIXES: Partial<Record<SiteIndexProblem, string>> = {
  missing_entry: 'entry のモジュールがない。tunasand-build.json の entry を確かめる',
  missing_error_file: 'errors の先の静的ファイルがない。tunasand-build.json の errors を確かめる',
  duplicate_path: 'パスが重なる（コードは大文字と小文字を区別しない）。片方の名前を変更する',
  too_many_modules: 'モジュールが多すぎる。分割の設定か、使わない依存を見直す',
  code_too_large: 'コードの合計が大きすぎる。使わない依存を外す',
  too_many_files: '静的ファイルが多すぎる。使わないファイルを除く',
  file_too_large: '静的ファイルが大きすぎる。ファイルの配信に置く',
  files_too_large: '静的ファイルの合計が大きすぎる。ファイルの配信に置く',
  index_too_large: '索引が大きすぎる。ファイルの数を減らす',
};

/** 見つけたものの1行 */
export function findingText({ problem, file, line, detail }: BuildFinding): string {
  const at = line > 0 ? `${file}:${line}` : file;
  if (problem !== 'index') return `${at} [${problem}] ${FIXES[problem](detail)}`;
  return `${at} [${detail}] ${INDEX_FIXES[detail as SiteIndexProblem] ?? 'tunasand-build.json とファイルの名前を確かめる'}`;
}

export const SITE_BUILD_MESSAGES = {
  usage: 'usage: tunasand site build --manifest-version <n> [--from <tunasand-build.json>] [--out <dir>] [--env-dir <dir>] [--graphql-documents <persisted-documents.json>]',
  noBuild: (file: string) => `${file} がない。先にサイトをビルドする（Astro は @tunasand/astro が書く。ほかは手で書く）`,
  invalidBuild: (file: string) => `${file} の形が正しくない（version、entry、server、client、pages、errors、immutable、origins、reviewed、known、migrations だけ）`,
  refused: (count: number) => `成果物を作成しなかった: ${count} 件`,
  reviewed: (list: readonly ReviewedCode[]) =>
    [`reviewed: ${list.length} 件（ビルドの検査だけの宣言。実行の境界は実行環境のままで、要求の間に通れば失敗する）`,
      ...list.map(({ problem, file, line, code, reason }) => `  ${file}:${line} [${problem}] ${code} — ${reason}`)].join('\n'),
  largeCode: (bytes: number, limit: number) =>
    `warning: code_large: サイトのコードが ${Math.round(bytes / 1024)}KB ある（目安は ${Math.round(limit / 1024)}KB まで）。来訪の少ないサイトでは要求ごとにコードを毎回載せ、載せる時間は大きさに比例する。使わない依存と、サーバーで要らないもの（大きな検証の定義など）を減らす`,
  largeAsset: (path: string, bytes: number, limit: number) =>
    `warning: asset_large: ${path} が ${Math.round(bytes / 1024)}KB ある（画像の目安は ${Math.round(limit / 1024)}KB まで）。配信は形式と幅を変更するが、元が大きいと変換が遅い。表示の大きさの上限まで縮めて置く`,
  reservedPath: (path: string) =>
    `warning: reserved_path: ${path} は Tunasand の予約のパス（/_tunasand/ の下）で、ホスティングでは返らない（入口が PWA と画面の計測に使う）。別のパスに置く`,
  built: (out: string, digest: string, code: string, files: string) => `built: ${out}\ndigest: ${digest}\ncode: ${code}\nfiles: ${files}`,
} as const;
