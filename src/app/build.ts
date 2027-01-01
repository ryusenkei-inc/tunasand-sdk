import type { SiteErrorStatus, SiteHeaderRule, SiteMediaRule, SiteRedirectRule } from '../gen/app/types.gen.ts';
import { SiteHeaderRuleShape, SiteMediaRuleShape, SiteRedirectRuleShape } from '../gen/app/shapes.gen.ts';
import { isRecord } from '../internal/guards.ts';
export { sitePathOf } from '../cli/artifact/format/siteIndex.ts';

/* 公開の SDK のエントリポイント app/build: ビルドの出力の場所（tunasand-build.json）と、そのパスの正規の形 sitePathOf。フレームワークのアダプターか、サイトが書き、tunasand site build が読む */

export const BUILD_FILE = 'tunasand-build.json';

/**
 * 経路の規則（検査と正規の形は成果物の索引の rules と同じ。パスは URL のパス（%符号化したレコードの _path も、復号した文字も）で、成果物を作るときに区間を復号した正規の形にする）
 * - headers: パスごとのヘッダー（名前は許す一覧だけ、値は印字できる ASCII。非 ASCII のファイル名は filename* に RFC 8187の形で書く）
 * - redirects: 転送（パスの末尾の `/*` の残りは、転送の先の :splat に入れる）
 * - media: パスと、ファイルの項目を持つレコード（コレクション、スラッグか ID、項目のキー）
 */
export type SiteBuildRules = Readonly<{ headers?: readonly SiteHeaderRule[]; redirects?: readonly SiteRedirectRule[]; media?: readonly SiteMediaRule[] }>;

/** ディレクトリのパスは tunasand-build.json の場所から、区切りは /。URL のパス（pages の値、errors、immutable、rules）は%符号化しても、復号した文字でもよい */
export type SiteBuild = Readonly<{
  version: 1;
  /** 入口のモジュール（server からのパス） */
  entry: string;
  /** コードのディレクトリ */
  server: string;
  /** 静的ファイルのディレクトリ（なければ省く） */
  client?: string;
  /** ファイルの名前と違う URL で返す静的ファイル（client からのパスと、URL のパス） */
  pages?: Readonly<Record<string, string>>;
  /** 失敗の応答に使う静的ファイルの URL のパス */
  errors?: Readonly<Partial<Record<SiteErrorStatus, string>>>;
  /** 内容が変わらないファイルの URL のパスの先頭 */
  immutable?: readonly string[];
  /** 成果物に含めてはいけないオリジン（公開の段階で変わるもの。検査のためだけに使い、成果物に入らない） */
  origins?: readonly string[];
  /** 要求の間に通らないことを確かめた式。検査を通すだけで、実行環境の境界を変えない。code は式の文の一部（空白の違いは問わない） */
  reviewed?: readonly Reviewed[];
  /** アダプターが知っている、フレームワークの統合の式（形は reviewed と同じ。当たらなくても拒まない） */
  known?: readonly Reviewed[];
  /** データベースのマイグレーションのディレクトリ（`<データベースの宣言の名前>/<番号>_<名前>.sql`。なければ省く） */
  migrations?: string;
  /** 経路の規則（なければ省く） */
  rules?: SiteBuildRules;
}>;

/** 確認済みの式（problem は eval、wasm_compile、node_import。node_import は動的な import だけ） */
export type Reviewed = Readonly<{ problem: string; code: string; reason: string }>;

const KEYS = ['version', 'entry', 'server', 'client', 'pages', 'errors', 'immutable', 'origins', 'reviewed', 'known', 'migrations', 'rules'];
const REVIEW_KEYS = ['code', 'problem', 'reason'];
const optional =
  <T>(is: (v: unknown) => v is T) =>
  (v: unknown): v is T | undefined =>
    v === undefined || is(v);
const listOf =
  <T>(is: (v: unknown) => v is T) =>
  (v: unknown): v is readonly T[] =>
    Array.isArray(v) && v.every(is);
const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';
const isTextMap = (v: unknown): v is Readonly<Record<string, string>> => isRecord(v) && Object.values(v).every((s) => typeof s === 'string');
const isReview = (r: unknown): r is Reviewed => isTextMap(r) && Object.keys(r).sort().join() === REVIEW_KEYS.join() && Object.values(r).every((s) => s.trim() !== '');
const isInside = (v: unknown): v is string => typeof v === 'string' && v !== '' && !/^[/\\]|^[A-Za-z]:|\\/.test(v) && !v.split('/').includes('..');
// 規則の値の意味は、成果物の索引の検査が確かめる
const isRules = (v: unknown): v is SiteBuildRules =>
  isRecord(v) && optional(listOf(SiteHeaderRuleShape.is))(v.headers) && optional(listOf(SiteRedirectRuleShape.is))(v.redirects) && optional(listOf(SiteMediaRuleShape.is))(v.media);

const isSiteBuild = (b: unknown): b is SiteBuild =>
  isRecord(b) && Object.keys(b).every((k) => KEYS.includes(k)) && b.version === 1 && isInside(b.entry) && isInside(b.server) && optional(isInside)(b.client) && optional(isInside)(b.migrations) &&
  optional(isTextMap)(b.pages) && optional(isTextMap)(b.errors) && optional(listOf(isText))(b.immutable) && optional(listOf(isText))(b.origins) &&
  optional(listOf(isReview))(b.reviewed) && optional(listOf(isReview))(b.known) && optional(isRules)(b.rules);

/** 読んだ値（正しくなければ null） */
export const siteBuildOf = (value: unknown): SiteBuild | null => (isSiteBuild(value) ? value : null);
