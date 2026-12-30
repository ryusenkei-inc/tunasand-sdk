import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsdown';

/* 公開の SDK のビルド: 外部の依存は利用側で解決
   出力: ESM と型（dist/<エントリポイント>.js、.d.ts）、公開の前にscripts/check-dist.ts で内容を検査
   - 開発の依存は束に入る（CLI の tunasand check が当てるマニフェストの JSON Schema は @tunasand/openapi から）
   - 画面の確かめの試験のホスト（dist/app/screen-test/host.js）は依存も含めた1つのブラウザーの束（app/screen-test が文字で返す） */

/** 公開の入口（package.json の exports。dist/<名前>.js の名前は src/<名前>.ts のソースから） */
const { exports } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { exports: Readonly<Record<string, string>> };
const SOURCES = Object.values(exports).filter((path) => path.endsWith('.ts'));

/** エントリポイント（dist の名前とソース。公開の入口のほかに CLI） */
export const ENTRIES: Readonly<Record<string, string>> = Object.fromEntries(
  [...SOURCES, './src/cli/main.ts'].map((path) => [path.slice('./src/'.length, -'.ts'.length), path.slice('./'.length)]),
);

export default defineConfig([{
  entry: ENTRIES,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  tsconfig: 'tsconfig.build.json',
  dts: true,
  clean: true,
  sourcemap: false,
  // 原色の CSS（入口 brand/palette.css）はそのまま dist に置く
  copy: [{ from: 'src/brand/palette.css', to: 'dist/brand' }],
  // モジュールごとに出力する（利用側の束が、使わないモジュールのzodのスキーマを落とせるように）
  unbundle: true,
  // 外部の依存（@ryusenkei/web）は副作用なしとして扱う。使わないエントリポイントに副作用だけの import を残さないため
  treeshake: { moduleSideEffects: (_id: string, external: boolean) => (external ? false : undefined) },
}, {
  entry: { 'app/screen-test/host': 'src/app/screen-test/host.ts' },
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  tsconfig: 'tsconfig.build.json',
  dts: false,
  clean: false,
  sourcemap: false,
  deps: { alwaysBundle: [/.*/] },
}]);
