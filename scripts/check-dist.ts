// 公開の前の検査: 公開するパッケージの包むファイル（package.json の files の下。リポのルートで node scripts/check-dist.ts、build の最後に実行）
//   規則は scripts/lib/dist-rules.ts（外部の依存、秘密と内部の情報、dist の外のパス、包みのファイルの一覧）、設定は scripts/dist-rules.config.json
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import config from './dist-rules.config.json' with { type: 'json' };
import { distProblems, packedProblems } from './lib/dist-rules.ts';

const ROOT = process.cwd();
type Manifest = { name: string; files?: string[]; dependencies?: Record<string, string>; peerDependencies?: Record<string, string> };
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as Manifest;
const target = {
  // 自分のパッケージの名前は、build がアプリのディレクトリで解く既定の実行の入口が読む
  allowed: new Set([pkg.name, ...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.peerDependencies ?? {})]),
  workspaceScope: config.workspaceScope,
  published: config.published,
};

/** ディレクトリの下にあるファイル（ディレクトリからの相対のパス） */
const filesOf = (dir: string, prefix = ''): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? filesOf(join(dir, n), `${prefix}${n}/`) : [`${prefix}${n}`]));

/** npm pack が包むファイル（パッケージからの相対のパス） */
const packed = (JSON.parse(execSync('npm pack --dry-run --json --ignore-scripts', { cwd: ROOT, encoding: 'utf8' })) as [{ files: { path: string }[] }])[0].files.map((f) => f.path);

const problems = [...(pkg.files ?? []).flatMap((dir) => filesOf(join(ROOT, dir)).flatMap((name) => distProblems(name, readFileSync(join(ROOT, dir, name), 'utf8'), target))), ...packedProblems(packed, pkg.files ?? [])];
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('dist check: ok');
