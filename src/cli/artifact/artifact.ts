import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import type { SiteFile, SiteGraphqlDocument, SiteIndex, SiteMigrationFile, SiteModule, SiteRuntime } from '../../gen/app/types.gen.ts';
import { checkSiteIndex, isSiteModulePath, parseSiteIndex, sha256Hex, SITE_INDEX_MAX, SITE_INDEX_VERSION, siteCodeRanges, siteFilePathOf, siteIndexJson } from './format/siteIndex.ts';
import { SITE_MIGRATION, siteMigrationSqlProblem } from './format/siteResources.ts';
import type { Reviewed, SiteBuild } from '../../app/build.ts';
import { checkCode, type CodeFinding, type CodeProblem, REVIEWABLE } from './check-code.ts';
import { checkText, type TextProblem, type TextTargets } from './check-text.ts';
import { contentTypeOf, isTextType } from './content-type.ts';

/* 成果物の作成と読み取り: ビルドの出力を検査し、索引と、ハッシュの名前の実体と、コードの束を書く
   形: index.json（正規形）、blobs/<sha256>、bundle（コードを索引の順に連結したもの） */

/** 成果物の実行環境の版 */
const RUNTIME: SiteRuntime = 'web-1';

export type BuildProblem = CodeProblem | TextProblem | 'missing_dir' | 'unsupported_module' | 'module_path' | 'file_path' | 'unused_file' | 'secret_file'
  | 'map_file' | 'linked_file' | 'missing_page' | 'unused_review' | 'migration' | 'index';
export type BuildFinding = Readonly<{ problem: BuildProblem; file: string; line: number; detail: string }>;

/** 作った成果物（contents は、ハッシュから中身を読むもの） */
export type SiteArtifact = Readonly<{ index: SiteIndex; contents: ReadonlyMap<string, () => Uint8Array>; bundle: Uint8Array }>;

const MODULE_TYPES: Readonly<Record<string, SiteModule['type']>> = { '.js': 'js', '.mjs': 'js', '.wasm': 'wasm', '.txt': 'text', '.bin': 'data' };
/** ホスティングが読まない、ほかの基盤の設定のファイル */
const UNUSED = /^(?:_headers|_redirects|_routes\.json|_worker\.js|\.assetsignore)$/;
const SECRET_FILE = /^(?:\.env(?:\..*)?|\.dev\.vars(?:\..*)?|\.npmrc|\.git|id_(?:rsa|ed25519|ecdsa)|.*\.(?:pem|key|p12|pfx|jks))$/i;

type Found = Readonly<{ path: string; file: string }>;

/** ディレクトリの下のファイル（リンクをたどらない） */
function filesIn(dir: string, findings: BuildFinding[], prefix = ''): readonly Found[] {
  return readdirSync(dir).sort().flatMap((name): readonly Found[] => {
    const path = `${prefix}${name}`;
    const file = join(dir, name);
    const refuse = (problem: BuildProblem): readonly Found[] => {
      findings.push({ problem, file: path, line: 0, detail: name });
      return [];
    };
    const stat = lstatSync(file);
    if (stat.isSymbolicLink()) return refuse('linked_file');
    if (SECRET_FILE.test(name)) return refuse('secret_file');
    if (stat.isDirectory()) return filesIn(file, findings, `${path}/`);
    return name.endsWith('.map') ? refuse('map_file') : [{ path, file }];
  });
}

/** 規則のパスを索引の正規の形にする（末尾の `/*` は残す。正しくないものは、そのまま索引の検査に渡す） */
function rulePathOf(path: unknown): unknown {
  if (typeof path !== 'string') return path;
  const splat = path.endsWith('/*');
  const base = splat ? path.slice(0, -2) : path;
  if (splat && base === '') return path;
  const normal = siteFilePathOf(base);
  return normal === null ? path : `${normal}${splat ? '/*' : ''}`;
}

/** 書いた規則を索引の形にする（パスを正規の形に、ヘッダーの名前を小文字に） */
function rulesOf(rules: NonNullable<SiteBuild['rules']>): unknown {
  const each = (list: unknown, map: (item: Record<string, unknown>) => Record<string, unknown>) => (Array.isArray(list)
    ? list.map((item: unknown) => (typeof item === 'object' && item !== null && !Array.isArray(item) ? map({ ...item, path: rulePathOf((item as { path?: unknown }).path) }) : item)) : list);
  const lower = (value: unknown) => (typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).map(([name, v]) => [name.toLowerCase(), v])) : value);
  return {
    ...rules,
    ...(rules.headers !== undefined && { headers: each(rules.headers, (item) => ({ ...item, headers: lower(item.headers) })) }),
    ...(rules.redirects !== undefined && { redirects: each(rules.redirects, (item) => item) }),
    ...(rules.media !== undefined && { media: each(rules.media, (item) => item) }),
  };
}

const utf8Of = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: false, ignoreBOM: true }).decode(bytes);

/** 索引の順につないだコードの束 */
const bundleOf = ({ modules }: SiteIndex, blob: (sha256: string) => Uint8Array): Uint8Array => Buffer.concat(modules.map((m) => blob(m.sha256)));

/** graphqlDocuments は、索引に含める配信の GraphQL の永続化クエリ（なければ空） */
export type BuildInput = Readonly<{ dir: string; build: SiteBuild; manifestVersion: number; targets: Omit<TextTargets, 'origins'>; graphqlDocuments?: readonly SiteGraphqlDocument[] }>;
/** 確認済みの宣言が通した式（file と line は、通した場所） */
export type ReviewedCode = Reviewed & Readonly<{ file: string; line: number }>;
/** reviewed は、宣言で通したものの全部（宣言は、実行環境の境界を変えない） */
export type BuildResult = Readonly<{ reviewed: readonly ReviewedCode[] }
  & ({ artifact: SiteArtifact; findings: readonly [] } | { artifact: null; findings: readonly BuildFinding[] })>;

const flat = (code: string) => code.replace(/\s+/g, '');

/** 確認済みの式を除く検査（known はアダプターが知っている式。使われなかった reviewed だけを unused が返す） */
function reviewer(reviewed: readonly Reviewed[], known: readonly Reviewed[]) {
  const passed: ReviewedCode[] = [];
  const used = new Set<Reviewed>();
  return {
    passed,
    rest: (file: string, list: readonly CodeFinding[]) => list.filter((f) => {
      // 静的な import は、読み込みのときに必ず通る
      if (!REVIEWABLE.includes(f.problem) || (f.problem === 'node_import' && !/^import\s*\(/.test(f.code))) return true;
      const matched = [...reviewed, ...known].filter((r) => r.problem === f.problem && flat(f.code).includes(flat(r.code)));
      for (const r of matched) {
        used.add(r);
        passed.push({ ...r, file, line: f.line });
      }
      return matched.length === 0;
    }),
    unused: () => reviewed.filter((r) => !used.has(r)),
  };
}

/** ビルドの出力を検査し、成果物にする（1つでも誤りがあれば、成果物を作らない） */
export async function buildArtifact({ dir, build, manifestVersion, targets: given, graphqlDocuments = [] }: BuildInput): Promise<BuildResult> {
  const targets: TextTargets = { ...given, origins: build.origins ?? [] };
  const findings: BuildFinding[] = [];
  const contents = new Map<string, () => Uint8Array>();
  const report = (file: string, list: readonly Readonly<{ problem: BuildProblem; line: number; detail: string }>[]) => {
    for (const { problem, line, detail } of list) findings.push({ problem, file, line, detail });
  };
  const refuse = (problem: BuildProblem, file: string, detail: string) => report(file, [{ problem, line: 0, detail }]);
  const listed = (name: string): readonly Found[] => {
    const path = resolve(dir, name);
    if (existsSync(path) && statSync(path).isDirectory()) return filesIn(path, findings);
    refuse('missing_dir', name, name);
    return [];
  };
  const contentOf = async ({ file }: Found) => {
    const bytes = readFileSync(file);
    const sha256 = await sha256Hex(bytes);
    contents.set(sha256, () => readFileSync(file));
    return { bytes, sha256 };
  };

  const { passed, rest, unused } = reviewer(build.reviewed ?? [], build.known ?? []);
  const code = listed(build.server);
  const paths = new Set(code.map((f) => f.path));
  const modules: SiteModule[] = [];
  for (const found of code) {
    const { path } = found;
    const type = MODULE_TYPES[extname(path)];
    if (!type) refuse('unsupported_module', path, extname(path));
    else if (!isSiteModulePath(path)) refuse('module_path', path, path);
    else {
      const { bytes, sha256 } = await contentOf(found);
      modules.push({ path, type, sha256, bytes: bytes.byteLength });
      const text = utf8Of(bytes);
      if (type === 'js') report(path, rest(path, checkCode(path, text, paths, path === build.entry)));
      report(path, checkText(text, targets, false));
    }
  }

  for (const { problem, code: text } of unused()) refuse('unused_review', problem, text);

  const files: SiteFile[] = [];
  const pages = new Map(Object.entries(build.pages ?? {}));
  for (const found of build.client === undefined ? [] : listed(build.client)) {
    const path = siteFilePathOf(pages.get(found.path) ?? `/${found.path}`);
    pages.delete(found.path);
    if (UNUSED.test(found.path)) refuse('unused_file', found.path, found.path);
    else if (path === null) refuse('file_path', found.path, found.path);
    else {
      const { bytes, sha256 } = await contentOf(found);
      const content_type = contentTypeOf(found.path);
      const immutable = (build.immutable ?? []).some((prefix) => path.startsWith(prefix));
      files.push({ path, sha256, bytes: bytes.byteLength, content_type, immutable });
      // 大きすぎるものは、索引の検査が拒む
      if (isTextType(content_type) && bytes.byteLength <= SITE_INDEX_MAX.fileBytes) {
        report(found.path, checkText(utf8Of(bytes), targets, /html|xml|plain/.test(content_type)));
      }
    }
  }
  for (const [file, path] of pages) refuse('missing_page', file, path);

  const migrations: SiteMigrationFile[] = [];
  for (const found of build.migrations === undefined ? [] : listed(build.migrations)) {
    const [database, name, ...rest] = found.path.split('/');
    if (!database || !name || rest.length > 0 || !SITE_MIGRATION.pattern.test(name)) refuse('migration', found.path, 'name');
    else {
      const { bytes, sha256 } = await contentOf(found);
      const problem = siteMigrationSqlProblem(utf8Of(bytes));
      if (problem) refuse('migration', found.path, problem);
      else migrations.push({ database, name, sha256, bytes: bytes.byteLength });
    }
  }

  const errors = Object.fromEntries(Object.entries(build.errors ?? {}).map(([status, path]) => [status, siteFilePathOf(path) ?? path]));
  const checked = checkSiteIndex({ version: SITE_INDEX_VERSION, runtime: RUNTIME, entry: build.entry, modules, files, errors, graphql_documents: graphqlDocuments,
    manifest_version: manifestVersion, migrations, ...(build.rules && { rules: rulesOf(build.rules) }) });
  if (!checked.ok) {
    const at = /^(modules|files|migrations)\[(\d+)\]/.exec(checked.at);
    const item = at && (at[1] === 'modules' ? modules : at[1] === 'files' ? files : migrations.map((m) => ({ path: `${m.database}/${m.name}` })))[Number(at[2])];
    refuse('index', item?.path ?? (checked.at || 'index'), checked.problem);
  }
  if (!checked.ok || findings.length > 0) return { artifact: null, findings, reviewed: passed };
  return { artifact: { index: checked.index, contents, bundle: bundleOf(checked.index, (sha256) => contents.get(sha256)!()) }, findings: [], reviewed: passed };
}

const INDEX = 'index.json';
const BUNDLE = 'bundle';
const BLOBS = 'blobs';

/**
 * 成果物を書く（ディレクトリを作り直さず、その場で替える）
 * - 実体（ハッシュの名前）、束、索引の順に書き、索引を書いた後に今の索引にない実体を消す
 * - 実体を書き終える前に失敗すれば、前の成果物は読めるまま残る
 * - ディレクトリの改名を使わない（Windows では、書いた直後のファイルをほかのプロセス（ウイルスの検査など）が開いている間、改名が EPERM で失敗する）
 * @throws Error `out_not_artifact`（成果物でないものがあるディレクトリは替えない）
 */
export function writeArtifact({ index, contents, bundle }: SiteArtifact, out: string): void {
  if (existsSync(out) && readdirSync(out).some((n) => ![INDEX, BUNDLE, BLOBS].includes(n))) throw new Error(`out_not_artifact: ${out}`);
  const blobs = join(out, BLOBS);
  mkdirSync(blobs, { recursive: true });
  // 同じ名前の実体は同じ中身なので、書き直しても前の成果物は読めるまま（途中で止まった書きかけを残さない）
  for (const [sha256, read] of contents) writeFileSync(join(blobs, sha256), read());
  writeFileSync(join(out, BUNDLE), bundle);
  writeFileSync(join(out, INDEX), siteIndexJson(index));
  for (const name of readdirSync(blobs)) if (!contents.has(name)) rmSync(join(blobs, name), { recursive: true, force: true });
}

/** 読んだ成果物（code は、読む側の実行の索引と束の形） */
export type ReadArtifact = Readonly<{
  index: SiteIndex;
  code: Readonly<{ main: string; modules: ReturnType<typeof siteCodeRanges>; bundle: Readonly<{ sha256: string; bytes: number }> }>;
  bundle: Uint8Array;
  blob: (sha256: string) => Uint8Array;
}>;

/**
 * 成果物を読み、索引と全部の実体のハッシュを確かめる
 * @throws Error `invalid_artifact`
 */
export async function readArtifact(dir: string): Promise<ReadArtifact> {
  const invalid = (what: string) => new Error(`invalid_artifact: ${what}`);
  const read = (name: string): Uint8Array => {
    try {
      return readFileSync(join(dir, name));
    } catch {
      throw invalid(name);
    }
  };
  const blob = (sha256: string) => read(`${BLOBS}/${sha256}`);
  const parsed = parseSiteIndex(read(INDEX));
  if (!parsed.ok) throw invalid(`${parsed.problem} ${parsed.at}`.trim());
  const { index } = parsed;
  for (const { sha256, bytes } of [...index.modules, ...index.files, ...index.migrations]) {
    const body = blob(sha256);
    if (body.byteLength !== bytes || (await sha256Hex(body)) !== sha256) throw invalid(`${BLOBS}/${sha256}`);
  }
  const bundle = read(BUNDLE);
  if (Buffer.compare(bundle, bundleOf(index, blob)) !== 0) throw invalid(BUNDLE);
  const code = { main: index.entry, modules: siteCodeRanges(index), bundle: { sha256: await sha256Hex(bundle), bytes: bundle.byteLength } };
  return { index, code, bundle, blob };
}
