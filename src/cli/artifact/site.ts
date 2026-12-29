import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { largeSiteImages, SITE_CODE_WARN_BYTES, SITE_IMAGE_WARN_BYTES, siteDigestOf } from './format/siteIndex.ts';
import { buildArtifact, writeArtifact } from './artifact.ts';
import { BUILD_FILE, siteBuildOf } from '../../app/build.ts';
import { readPersistedDocuments } from '../graphql/documents.ts';
import { environmentValues } from './check-text.ts';
import { findingText, SITE_BUILD_MESSAGES as MESSAGES } from './labels.ts';

/* サイトの成果物の作成（tunasand-build.json を読み、検査し、成果物を書く。外へ送らない）
   tunasand site build と、アプリの tunasand build（cli/app.ts）が同じ buildSite を呼ぶ
   - --graphql-documents は GraphQL Code Generator の persisted-documents.json
     索引に含め、Tunasand が配置の開始で登録する */

const EXIT = { ok: 0, failed: 1, refused: 2 } as const;

type Options = Readonly<Record<string, string>>;
type Env = Readonly<Record<string, string | undefined>>;
/** 引数（知らないもの、値のないもの、2回目は null） */
function optionsOf(argv: readonly string[], names: readonly string[]): Options | null {
  const options: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i]!.slice(2);
    const value = argv[i + 1];
    if (!argv[i]!.startsWith('--') || !names.includes(name) || value === undefined || value.startsWith('--') || Object.hasOwn(options, name)) return null;
    options[name] = value;
  }
  return options;
}

const DOTENV = /^(?:\.env|\.dev\.vars)(?:\..+)?$/;
const DOTENV_SAMPLE = /\.(?:example|sample|template)$/;

/** ディレクトリの .env の値（名前は「変数（ファイル）」。秘密値の混入の検査だけに使う） */
export function dotenvValues(dir: string): Record<string, string> {
  const files = readdirSync(dir).filter((n) => DOTENV.test(n) && !DOTENV_SAMPLE.test(n) && statSync(join(dir, n)).isFile());
  return Object.fromEntries(files.flatMap((name) => readFileSync(join(dir, name), 'utf8').split(/\r?\n/).flatMap((line) => {
    const found = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!found) return [];
    const quoted = /^(['"`])(.*?)\1/.exec(found[2]!);
    return [[`${found[1]} (${name})`, quoted ? quoted[2]! : found[2]!.replace(/\s+#.*$/, '')]];
  })));
}

const jsonOf = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const sizeOf = (items: readonly Readonly<{ bytes: number }>[]) => `${items.length}, ${items.reduce((n, { bytes }) => n + bytes, 0)} bytes`;

/** 成果物の作成の入力（パスは解決したもの。graphqlDocuments は persisted-documents.json のパス） */
export type SiteBuildInput = Readonly<{ from: string; out: string; manifestVersion: number; envDir: string; graphqlDocuments?: string }>;

/** tunasand-build.json から成果物を作り、結果を出す（終了の状態を返す） */
export async function buildSite({ from, out, manifestVersion, envDir, graphqlDocuments }: SiteBuildInput, env: Env): Promise<number> {
  if (!existsSync(from)) return (console.error(MESSAGES.noBuild(from)), EXIT.failed);
  const description = siteBuildOf(jsonOf(readFileSync(from, 'utf8')));
  if (!description) return (console.error(MESSAGES.invalidBuild(from)), EXIT.failed);
  const values = environmentValues(dotenvValues(envDir), env);
  const targets = { values, localPaths: [homedir()] };
  const documents = graphqlDocuments === undefined ? [] : readPersistedDocuments(graphqlDocuments);
  const { artifact, findings, reviewed } = await buildArtifact({ dir: dirname(from), build: description, manifestVersion, targets, graphqlDocuments: documents });
  if (reviewed.length > 0) console.log(MESSAGES.reviewed(reviewed));
  if (!artifact) {
    for (const finding of findings) console.error(findingText(finding));
    console.error(MESSAGES.refused(findings.length));
    return EXIT.refused;
  }
  writeArtifact(artifact, out);
  const codeBytes = artifact.index.modules.reduce((n, { bytes }) => n + bytes, 0);
  if (codeBytes > SITE_CODE_WARN_BYTES) console.error(MESSAGES.largeCode(codeBytes, SITE_CODE_WARN_BYTES));
  for (const file of largeSiteImages(artifact.index.files)) console.error(MESSAGES.largeAsset(file.path, file.bytes, SITE_IMAGE_WARN_BYTES));
  for (const file of artifact.index.files.filter((f) => f.path.startsWith(SITE_RESERVED_PREFIX))) console.error(MESSAGES.reservedPath(file.path));
  console.log(MESSAGES.built(out, await siteDigestOf(artifact.index), sizeOf(artifact.index.modules), sizeOf(artifact.index.files)));
  return EXIT.ok;
}

/** 振り分けの入口が持つサイトのパスの接頭辞（成果物の静的ファイルは返らない） */
export const SITE_RESERVED_PREFIX = '/_tunasand/';

/** tunasand site build の本体（argv は build からの引数。終了の状態を返す） */
export async function runSiteBuildCli([, ...rest]: readonly string[], env: Env): Promise<number> {
  try {
    const options = optionsOf(rest, ['from', 'out', 'manifest-version', 'env-dir', 'graphql-documents']);
    const version = options?.['manifest-version'] ?? '';
    if (!options || !/^[1-9]\d{0,14}$/.test(version)) return (console.error(MESSAGES.usage), EXIT.failed);
    const graphqlDocuments = options['graphql-documents'];
    return await buildSite({ from: resolve(options.from ?? join('dist', BUILD_FILE)), out: resolve(options.out ?? '.tunasand'), manifestVersion: Number(version), envDir: resolve(options['env-dir'] ?? '.'),
      ...(graphqlDocuments !== undefined && { graphqlDocuments: resolve(graphqlDocuments) }) }, env);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    return EXIT.failed;
  }
}
