// 公開するパッケージの dist の検査の規則（scripts/check-dist.ts が dist のファイルごとに使う）
//   外部の依存: import の先は package.json の dependencies・peerDependencies と Node の組み込み。中の実装だけの依存は公開の型に出さない
//   秘密と内部の情報: 鍵の形・メールアドレス・内部の名前・内部のホスト名の URL を含まない
//   - 外部のサービスの公開の URL（本文の埋め込み、ID の発行者、ボット対策のウィジェットなど）は内部の情報ではないため許す
//   ソースマップ: 元のファイルはパッケージの src の下だけ（本体のソースを載せない）。埋め込みのソースマップは拒む
import { posix } from 'node:path';
import config from '../dist-rules.config.json' with { type: 'json' };

/** 設定（scripts/dist-rules.config.json）: Tunasand のドメイン、公開の入口の URL（利用者がブラウザーで開くコンソール、CLI のログインの既定の送り先、公式サイト。この URL だけを許し、ほかのホストは拒む） */
const { ownDomains: OWN_DOMAINS, publicEntryUrls: PUBLIC_ENTRY_URLS } = config;

/**
 * 検査するパッケージ
 * - allowed: import してよいパッケージ、workspaceScope: リポのパッケージの scope（例 @tunasand/）
 * - published: 公開するパッケージの scope の下の名前（このパッケージを含む。名前を出してよい）
 */
export type DistPackage = Readonly<{ allowed: ReadonlySet<string>; workspaceScope: string; published: readonly string[] }>;

/** dist に出してはいけない名前（導入先の名前と改名の前の製品の名前。どれも、リポに文字のまま残さないため分けて書く） */
const FORBIDDEN_NAMES = [['dennos', 'lime'].join(''), ['pcpa', 'lette'].join(''), ['mae', 'zae'].join('')];

/**
 * 内部のホスト名のドメイン（その下のホストも）: Tunasand のドメインと、Cloudflare のプラットフォームのホスト
 * - プラットフォームのホストのサブドメインには、アカウント、Worker、バケットの名前が出る
 */
const INTERNAL_HOST_DOMAINS = [...OWN_DOMAINS, 'workers.dev', 'pages.dev', 'r2.dev', 'r2.cloudflarestorage.com'];

const escapeRegExp =(s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 中の実装だけの依存（dist の JS は読んでよく、公開の型 .d.ts には出さない。公開の型を依存の版から切り離す） */
const IMPLEMENTATION_ONLY = ['@tanstack/'];

/** toolkit の scope（公開の npm のパッケージ。dependencies に宣言したものだけを dist に出してよい） */
const TOOLKIT_SCOPE = '@ryusenkei/';

/** dependencies にない toolkit のパッケージの名前の正規表現 */
const undeclaredToolkitOf = (allowed: ReadonlySet<string>): string => {
  const declared = [...allowed].filter((name) => name.startsWith(TOOLKIT_SCOPE)).map((name) => escapeRegExp(name.slice(TOOLKIT_SCOPE.length)));
  return `${escapeRegExp(TOOLKIT_SCOPE)}${declared.length ? `(?!(?:${declared.join('|')})\\b)` : ''}`;
};

/** 含めてはいけない文字列（理由つき） */
const forbiddenOf = ({ allowed, workspaceScope, published }: DistPackage): readonly (readonly [RegExp, string])[] => [
  [/BEGIN [A-Z ]*PRIVATE KEY/, '秘密鍵'],
  [/\b(?:sk|pk|ghp|gho|npm)_[A-Za-z0-9]{16,}/, 'トークンの形'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/, 'メールアドレス'],
  [new RegExp(`${FORBIDDEN_NAMES.map(escapeRegExp).join('|')}|${escapeRegExp(workspaceScope)}(?!(?:${published.map(escapeRegExp).join('|')})\\b)|${undeclaredToolkitOf(allowed)}`, 'i'), 'リポ内のパッケージ・導入先の名前'],
  [new RegExp(`(?!(?:${PUBLIC_ENTRY_URLS.map(escapeRegExp).join('|')})(?![a-z0-9.-]))https?://(?:[a-z0-9-]+\\.)*(?:${INTERNAL_HOST_DOMAINS.map(escapeRegExp).join('|')})(?![a-z0-9-]|\\.[a-z0-9])`, 'i'), '内部のホスト名の URL'],
];

/** ソースマップの元のファイルのうち、パッケージの src の外のもの（name は dist からの相対のパス） */
const sourcesOutside = (name: string, text: string): string[] => {
  const { sources = [] } = JSON.parse(text) as { sources?: string[] };
  return sources.filter((source) => !posix.normalize(posix.join('dist', posix.dirname(name), source)).startsWith('src/'));
};

/** dist の1つのファイルの問題（name は dist からの相対のパス） */
export function distProblems(name: string, text: string, pkg: DistPackage): string[] {
  const problems: string[] = [];
  if (name.endsWith('.map')) for (const source of sourcesOutside(name, text)) problems.push(`${name}: src の外のソース（${source}）`);
  if (/sourceMappingURL=data:/.test(text)) problems.push(`${name}: 埋め込みのソースマップ`);
  // 空白を含むものは指定ではない（同梱の構文解析の、語の一覧の文字列）
  // 直前が識別子・引用符・ドット・スラッシュの from は対象外（JSON の値 "from": "body" や経路 /import" を import と誤認しないため）
  for (const [, spec] of text.matchAll(/(?<![\w$."'/])(?:from|import)\s*\(?\s*['"]([@A-Za-z][^'"\s]*)['"]/g)) {
    if (spec!.startsWith('node:')) continue;
    const base = spec!.startsWith('@') ? spec!.split('/').slice(0, 2).join('/') : spec!.split('/')[0]!;
    if (!pkg.allowed.has(base)) problems.push(`${name}: dependencies にない import ${spec}`);
    if (name.endsWith('.d.ts') && IMPLEMENTATION_ONLY.some((prefix) => spec!.startsWith(prefix))) problems.push(`${name}: 公開の型の中の実装の依存 ${spec}`);
  }
  for (const [, spec] of text.matchAll(/(?<![\w$."'/])(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"\s]*)['"]/g)) {
    if (!posix.normalize(posix.join('dist', posix.dirname(name), spec!)).startsWith('dist/')) problems.push(`${name}: dist の外のパス ${spec}`);
  }
  for (const [pattern, reason] of forbiddenOf(pkg)) {
    const hit = text.match(pattern);
    if (hit) problems.push(`${name}: ${reason}（${hit[0]}）`);
  }
  return problems;
}

/** 包みに入れてよいファイル（package.json の files の下と、npm が必ず入れるもの）。テストの名前のファイルは入れない */
export function packedProblems(paths: readonly string[], files: readonly string[]): string[] {
  const always = ['package.json', 'README.md', 'LICENSE'];
  const listed = (path: string) => always.includes(path) || files.some((f) => path === f || path.startsWith(`${f}/`));
  return paths.flatMap((path) => (!listed(path) ? [`${path}: files にないファイル`] : /\.test\.|\.tsbuildinfo$/.test(path) ? [`${path}: テストか作業のファイル`] : []));
}
