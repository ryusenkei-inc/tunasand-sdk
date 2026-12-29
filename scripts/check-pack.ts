// pnpm pack の一覧の検査: 作った包みの中身を検査する（リポのルートで node scripts/check-pack.ts、build の後に実行）
//   - 包むファイルは package.json の files の下と npm が必ず入れるものだけ（テストと作業のファイルを含まない）
//   - 包みの package.json の exports と bin は dist の中を指し、そのファイルが包みにある（publishConfig の書き換えが効いている）
import { execFileSync, execSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packedProblems } from './lib/dist-rules.ts';

const ROOT = process.cwd();
const out = mkdtempSync(join(tmpdir(), 'tunasand-sdk-pack-'));
try {
  execSync(`pnpm pack --pack-destination "${out}"`, { cwd: ROOT, stdio: 'inherit' });
  const tarball = readdirSync(out).find((name) => name.endsWith('.tgz'));
  if (!tarball) throw new Error('pack_failed');
  const tar = (...args: string[]) => execFileSync('tar', args, { cwd: out, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const paths = tar('-tzf', tarball).split('\n').filter((line) => line && !line.endsWith('/')).map((line) => line.replace(/^package\//, ''));
  const manifest = JSON.parse(tar('-xzOf', tarball, 'package/package.json')) as { files?: string[]; exports?: Record<string, string | { types?: string; default?: string }>; bin?: Record<string, string> };
  const listed = new Set(paths);
  const targets = [...Object.values(manifest.exports ?? {}).flatMap((value) => (typeof value === 'string' ? [value] : [value.types, value.default])), ...Object.values(manifest.bin ?? {})];
  const problems = [
    ...packedProblems(paths, manifest.files ?? []),
    ...targets.flatMap((path) => (path === undefined ? [] : !path.startsWith('./dist/') && !path.startsWith('./app/') ? [`${path}: dist の外を指す`] : listed.has(path.slice(2)) ? [] : [`${path}: 包みにない`])),
  ];
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log(`pack check: ok（${paths.length} files）`);
} finally {
  rmSync(out, { recursive: true, force: true });
}
