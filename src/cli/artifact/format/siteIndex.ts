import type { SiteCodeRange, SiteErrorStatus, SiteFile, SiteGraphqlDocument, SiteIndex, SiteIndexProblem, SiteIndexResult, SiteMigrationFile, SiteModule, SiteRules } from '../../../gen/app/types.gen.ts';
import { SiteCodeRangeSchema, SiteErrorStatusSchema, SiteFileSchema, SiteGraphqlDocumentSchema, SiteIndexSchema, SiteModuleSchema, SiteRuntimeSchema } from '../../../gen/app/schemas.gen.ts';
import { SITE_MIGRATION, isSiteBindingName } from './siteResources.ts';
import { checkSiteRules, isEmptySiteRules, siteRulesValue } from './siteRules.ts';

/* サイトの成果物の索引: 作る側（SDK）と受ける側（本体）が同じ形、上限、正規形、ハッシュを使う
   型は文書 app.json の生成。正規形が文書の SiteIndex に合うことは cli/openapi-contract.test.ts が確かめる */

/** 索引の形のバージョン */
export const SITE_INDEX_VERSION = SiteIndexSchema.properties.version.const;

/** 中立の実行環境の版（固有の互換の設定は、アダプターが版から決める） */
export const SITE_RUNTIMES = SiteRuntimeSchema.enum;

export const SITE_MODULE_TYPES = SiteCodeRangeSchema.properties.type.enum;

/** 失敗の応答に使う静的ファイルを置ける状態コード */
export const SITE_ERROR_STATUSES = SiteErrorStatusSchema.enum;

const MIB = 1024 * 1024;

/**
 * サイトのコードの大きさの警告の基準（バイト、モジュールの合計）
 * 来訪の少ないサイトは要求ごとに新しい isolate に載せ直すことが多く、載せる時間は束の大きさに比例する。超えたらビルドで知らせる（拒まない）
 */
export const SITE_CODE_WARN_BYTES = 512 * 1024;

/** 画像の1ファイルの大きさの警告の基準（バイト）。元が大きいと配信の変換が遅くなるため、超えたらビルドで知らせる（拒まない） */
export const SITE_IMAGE_WARN_BYTES = 300 * 1024;

/** 大きさの警告の基準を超えた画像（content_type が image/ のファイル。SVG は除く） */
export const largeSiteImages = (files: readonly SiteFile[]): readonly SiteFile[] =>
  files.filter((file) => file.content_type.startsWith('image/') && !file.content_type.startsWith('image/svg') && file.bytes > SITE_IMAGE_WARN_BYTES);

/** 上限（大きさはバイト。数とファイルの大きさとパスと種類の字数は文書の SiteIndex と SiteFile、codeBytes はカーネルの束の上限と同じ値） */
export const SITE_INDEX_MAX = {
  indexBytes: 4 * MIB,
  modules: SiteIndexSchema.properties.modules.maxItems,
  codeBytes: 32 * MIB,
  files: SiteIndexSchema.properties.files.maxItems,
  fileBytes: SiteFileSchema.properties.bytes.maximum,
  filesBytes: 500 * MIB,
  pathLength: SiteFileSchema.properties.path.maxLength,
  contentTypeLength: SiteFileSchema.properties.content_type.maxLength,
  /** 永続化クエリの数と1つの大きさ（環境ごとの数と任意のクエリの大きさの上限と同じ値） */
  graphqlDocuments: SiteIndexSchema.properties.graphql_documents.maxItems,
  graphqlDocumentBytes: 16 * 1024,
  migrations: SiteIndexSchema.properties.migrations.maxItems,
} as const;

const MODULE_PATH = new RegExp(SiteModuleSchema.properties.path.pattern);
const SHA256 = new RegExp(SiteFileSchema.properties.sha256.pattern);
const DOCUMENT_ID = new RegExp(SiteGraphqlDocumentSchema.properties.id.pattern);
const CONTENT_TYPE = new RegExp(SiteFileSchema.properties.content_type.pattern);
/** 制御文字と、URL と保存先のパスで別の意味になる文字 */
const FORBIDDEN = /[\u0000-\u001f\u007f?#\\]/;
/** URL のパスの中でそのまま書く文字（残りはパーセントで表す） */
const PLAIN = /%(?:21|24|26|27|28|29|2A|2B|2C|3B|3D|3A|40)/g;

/** コードのパスか */
export const isSiteModulePath = (path: string): boolean => path.length <= SITE_INDEX_MAX.pathLength && MODULE_PATH.test(path);

/** 復号した静的ファイルのパスを、索引に書く形にする（正しくなければ null） */
export function siteFilePathOf(decoded: string): string | null {
  if (decoded === '/') return decoded;
  if (!decoded.startsWith('/') || FORBIDDEN.test(decoded)) return null;
  const segments = decoded.slice(1).split('/');
  if (segments.some((s) => s === '' || s === '.' || s === '..')) return null;
  try {
    const path = `/${segments.map((s) => encodeURIComponent(s).replace(PLAIN, (c) => decodeURIComponent(c))).join('/')}`;
    return path.length <= SITE_INDEX_MAX.pathLength ? path : null;
  } catch {
    return null;
  }
}

/**
 * URL のパスを、区間を復号したサイトの正規の形（成果物の索引の静的ファイルのパスと同じ規則）にする（対応するものがなければ null）
 * - %符号化したパス（レコードの _path、_public_path）も、復号した文字のパスも同じ形になる
 * - 末尾の印 mark（ページの `/`、規則の `/*`）があれば残す。区間に / を符号化したもの、空と . と .. の区間、制御文字ほかは null
 */
export function sitePathOf(path: string, mark?: '/' | '/*'): string | null {
  const marked = mark !== undefined && path.endsWith(mark);
  const base = marked ? path.slice(0, -mark.length) : path;
  if (marked && base === '') return path;
  if (/%2f/i.test(base)) return null;
  try {
    const normal = siteFilePathOf(decodeURIComponent(base));
    return normal === null ? null : `${normal}${marked ? mark : ''}`;
  } catch {
    return null;
  }
}

const isSiteFilePath = (path: string): boolean => sitePathOf(path) === path;

const byPath = (a: Readonly<{ path: string }>, b: Readonly<{ path: string }>): number => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
const byId = (a: SiteGraphqlDocument, b: SiteGraphqlDocument): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const migrationKey = ({ database, name }: Pick<SiteMigrationFile, 'database' | 'name'>): string => `${database}/${name}`;
const byMigration = (a: SiteMigrationFile, b: SiteMigrationFile): number => (migrationKey(a) < migrationKey(b) ? -1 : migrationKey(a) > migrationKey(b) ? 1 : 0);

/** キーと、パスを持つものの順によらない、索引の正規形 */
export function siteIndexJson({ version, runtime, entry, modules, files, errors, graphql_documents, manifest_version, migrations, rules }: SiteIndex): string {
  const pages = Object.fromEntries(SITE_ERROR_STATUSES.flatMap((s) => (errors[s] === undefined ? [] : [[s, errors[s]]])));
  return JSON.stringify({
    entry,
    errors: pages,
    files: files.map(({ path, sha256, bytes, content_type, immutable }) => ({ bytes, content_type, immutable, path, sha256 })).sort(byPath),
    graphql_documents: graphql_documents.map(({ id, document }) => ({ document, id })).sort(byId),
    ...(manifest_version !== undefined && { manifest_version }),
    migrations: [...migrations].sort(byMigration).map(({ database, name, sha256, bytes }) => ({ bytes, database, name, sha256 })),
    modules: modules.map(({ path, type, sha256, bytes }) => ({ bytes, path, sha256, type })).sort(byPath),
    ...(rules && !isEmptySiteRules(rules) && { rules: siteRulesValue(rules) }),
    runtime,
    version,
  });
}

/** バイトの SHA-256（16進） */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 成果物のハッシュ（索引の正規形の SHA-256） */
export const siteDigestOf = (index: SiteIndex): Promise<string> => sha256Hex(new TextEncoder().encode(siteIndexJson(index)));

class Refused extends Error {
  readonly problem: SiteIndexProblem;
  readonly at: string;
  constructor(problem: SiteIndexProblem, at: string) { super(problem); this.problem = problem; this.at = at; }
}

function recordOf(value: unknown, keys: readonly string[], at: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Refused('invalid_shape', at);
  const unknown = Object.keys(value).find((k) => !keys.includes(k));
  if (unknown !== undefined) throw new Refused('invalid_shape', at ? `${at}.${unknown}` : unknown);
  return value as Record<string, unknown>;
}

function listOf(value: unknown, max: number, over: SiteIndexProblem, at: string): unknown[] {
  if (!Array.isArray(value)) throw new Refused('invalid_shape', at);
  if (value.length > max) throw new Refused(over, at);
  return value;
}

/** ハッシュと大きさ（同じハッシュの大きさは1つ） */
function contentOf(item: Record<string, unknown>, at: string, sizes: Map<string, number>): Readonly<{ sha256: string; bytes: number }> {
  const { sha256, bytes } = item;
  if (typeof sha256 !== 'string' || !SHA256.test(sha256)) throw new Refused('invalid_sha256', at);
  if (typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes < 0) throw new Refused('invalid_bytes', at);
  const known = sizes.get(sha256);
  if (known !== undefined && known !== bytes) throw new Refused('conflicting_content', at);
  sizes.set(sha256, bytes);
  return { sha256, bytes };
}

function modulesOf(value: unknown, sizes: Map<string, number>): SiteModule[] {
  // 保存先の大文字と小文字の区別によらず、別のファイルになる
  const taken = new Set<string>();
  let total = 0;
  const modules = listOf(value, SITE_INDEX_MAX.modules, 'too_many_modules', 'modules').map((given, i): SiteModule => {
    const at = `modules[${i}]`;
    const item = recordOf(given, ['path', 'type', 'sha256', 'bytes'], at);
    const { path } = item;
    if (typeof path !== 'string' || !isSiteModulePath(path)) throw new Refused('invalid_path', at);
    if (taken.has(path.toLowerCase())) throw new Refused('duplicate_path', at);
    taken.add(path.toLowerCase());
    const type = SITE_MODULE_TYPES.find((t) => t === item.type);
    if (!type) throw new Refused('invalid_type', at);
    const content = contentOf(item, at, sizes);
    total += content.bytes;
    if (total > SITE_INDEX_MAX.codeBytes) throw new Refused('code_too_large', at);
    return { path, type, ...content };
  });
  modules.forEach(({ path }, i) => {
    const segments = path.toLowerCase().split('/');
    if (segments.some((_, n) => n > 0 && taken.has(segments.slice(0, n).join('/')))) throw new Refused('duplicate_path', `modules[${i}]`);
  });
  return modules;
}

function filesOf(value: unknown, sizes: Map<string, number>): SiteFile[] {
  const taken = new Set<string>();
  let total = 0;
  return listOf(value, SITE_INDEX_MAX.files, 'too_many_files', 'files').map((given, i): SiteFile => {
    const at = `files[${i}]`;
    const item = recordOf(given, ['path', 'sha256', 'bytes', 'content_type', 'immutable'], at);
    const { path, content_type, immutable } = item;
    if (typeof path !== 'string' || !isSiteFilePath(path)) throw new Refused('invalid_path', at);
    if (taken.has(path)) throw new Refused('duplicate_path', at);
    taken.add(path);
    if (typeof content_type !== 'string' || content_type.length > SITE_INDEX_MAX.contentTypeLength || !CONTENT_TYPE.test(content_type)) {
      throw new Refused('invalid_type', at);
    }
    if (typeof immutable !== 'boolean') throw new Refused('invalid_shape', `${at}.immutable`);
    const content = contentOf(item, at, sizes);
    if (content.bytes > SITE_INDEX_MAX.fileBytes) throw new Refused('file_too_large', at);
    total += content.bytes;
    if (total > SITE_INDEX_MAX.filesBytes) throw new Refused('files_too_large', at);
    return { path, ...content, content_type, immutable };
  });
}

function graphqlDocumentsOf(value: unknown): SiteGraphqlDocument[] {
  const taken = new Set<string>();
  return listOf(value, SITE_INDEX_MAX.graphqlDocuments, 'too_many_graphql_documents', 'graphql_documents').map((given, i): SiteGraphqlDocument => {
    const at = `graphql_documents[${i}]`;
    const { id, document } = recordOf(given, ['id', 'document'], at);
    if (typeof id !== 'string' || !DOCUMENT_ID.test(id) || typeof document !== 'string' || document === '') throw new Refused('invalid_graphql_document', at);
    if (new TextEncoder().encode(document).byteLength > SITE_INDEX_MAX.graphqlDocumentBytes) throw new Refused('invalid_graphql_document', at);
    if (taken.has(id)) throw new Refused('duplicate_graphql_document', at);
    taken.add(id);
    return { id, document };
  });
}

function migrationsOf(value: unknown, sizes: Map<string, number>): SiteMigrationFile[] {
  const taken = new Set<string>();
  const counts = new Map<string, number>();
  return listOf(value, SITE_INDEX_MAX.migrations, 'too_many_migrations', 'migrations').map((given, i): SiteMigrationFile => {
    const at = `migrations[${i}]`;
    const item = recordOf(given, ['database', 'name', 'sha256', 'bytes'], at);
    const { database, name } = item;
    if (!isSiteBindingName(database) || typeof name !== 'string' || !SITE_MIGRATION.pattern.test(name)) throw new Refused('invalid_migration', at);
    if (taken.has(migrationKey({ database, name }))) throw new Refused('duplicate_path', at);
    taken.add(migrationKey({ database, name }));
    counts.set(database, (counts.get(database) ?? 0) + 1);
    if ((counts.get(database) as number) > SITE_MIGRATION.perDatabase) throw new Refused('too_many_migrations', at);
    const content = contentOf(item, at, sizes);
    if (content.bytes > SITE_MIGRATION.sqlBytes) throw new Refused('invalid_migration', at);
    return { database, name, ...content };
  });
}

/** 経路の規則（ないか空なら undefined。メディアのパスは静的ファイルと重ねない） */
function rulesOf(value: unknown, files: readonly SiteFile[]): SiteRules | undefined {
  if (value === undefined) return undefined;
  const checked = checkSiteRules(value, isSiteFilePath);
  if (!checked.ok) throw new Refused(checked.problem, checked.at);
  const paths = new Set(files.map((f) => f.path));
  const shadowed = checked.rules.media.findIndex((m) => paths.has(m.path));
  if (shadowed >= 0) throw new Refused('duplicate_path', `rules.media[${shadowed}].path`);
  return isEmptySiteRules(checked.rules) ? undefined : checked.rules;
}

function indexOf(value: unknown): SiteIndex {
  const given = recordOf(value, ['version', 'runtime', 'entry', 'modules', 'files', 'errors', 'graphql_documents', 'manifest_version', 'migrations', 'rules'], '');
  if (given.version !== SITE_INDEX_VERSION) throw new Refused('unknown_version', 'version');
  const runtime = SITE_RUNTIMES.find((r) => r === given.runtime);
  if (!runtime) throw new Refused('unknown_runtime', 'runtime');
  const sizes = new Map<string, number>();
  const modules = modulesOf(given.modules, sizes);
  const files = filesOf(given.files, sizes);
  const migrations = migrationsOf(given.migrations, sizes).sort(byMigration);
  const { entry, manifest_version } = given;
  if (typeof entry !== 'string' || !modules.some((m) => m.path === entry && m.type === 'js')) throw new Refused('missing_entry', 'entry');
  const pages = recordOf(given.errors, SITE_ERROR_STATUSES, 'errors');
  const errors: Partial<Record<SiteErrorStatus, string>> = {};
  for (const status of SITE_ERROR_STATUSES) {
    if (!Object.hasOwn(pages, status)) continue;
    const page = pages[status];
    if (typeof page !== 'string' || !files.some((f) => f.path === page)) throw new Refused('missing_error_file', `errors.${status}`);
    errors[status] = page;
  }
  if (manifest_version !== undefined && (typeof manifest_version !== 'number' || !Number.isSafeInteger(manifest_version) || manifest_version < 1)) {
    throw new Refused('invalid_manifest_version', 'manifest_version');
  }
  const graphql_documents = graphqlDocumentsOf(given.graphql_documents);
  const rules = rulesOf(given.rules, files);
  return { version: SITE_INDEX_VERSION, runtime, entry, modules: modules.sort(byPath), files: files.sort(byPath), errors, graphql_documents: graphql_documents.sort(byId), ...(manifest_version !== undefined && { manifest_version }),
    migrations, ...(rules && { rules }) };
}

const resultOf = (work: () => SiteIndex): SiteIndexResult => {
  try {
    return { ok: true, index: work() };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, problem: e.problem, at: e.at };
    throw e;
  }
};

/** 索引の値を確かめる（パスの順に並べて返す） */
export const checkSiteIndex = (value: unknown): SiteIndexResult => resultOf(() => {
  const index = indexOf(value);
  if (new TextEncoder().encode(siteIndexJson(index)).byteLength > SITE_INDEX_MAX.indexBytes) throw new Refused('index_too_large', '');
  return index;
});

/** 受けた索引のバイトを確かめる（正規形のバイトと1つでも違えば拒む） */
export const parseSiteIndex = (bytes: Uint8Array): SiteIndexResult => resultOf(() => {
  if (bytes.byteLength > SITE_INDEX_MAX.indexBytes) throw new Refused('index_too_large', '');
  let text: string;
  let value: unknown;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    value = JSON.parse(text);
  } catch {
    throw new Refused('not_json', '');
  }
  const index = indexOf(value);
  if (siteIndexJson(index) !== text) throw new Refused('not_canonical', '');
  return index;
});


/** 索引から、束の中の範囲を作る */
export function siteCodeRanges({ modules }: Pick<SiteIndex, 'modules'>): readonly SiteCodeRange[] {
  let at = 0;
  return [...modules].sort(byPath).map(({ path, type, sha256, bytes }) => {
    const start = at;
    at += bytes;
    return { path, type, sha256, start, bytes };
  });
}
