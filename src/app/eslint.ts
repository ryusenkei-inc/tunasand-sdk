/* 公開の SDK のエントリポイント app/eslint: アプリの ESLint の平らな設定（データ。SDK は ESLint を読まない）
   アプリの eslint.config.js は typescript-eslint の構文の設定（@typescript-eslint のプラグイン）に tunasandApp を広げる
   - 読み込み: アプリのコードは公開の SDK の入口だけ（APP_ENTRIES）。画面のコード（src/screens.tsx と src/screens/）は app/screen と app/server と react だけ（束に zod を入れない）
     型だけの import は束に入らないので、SDK のどの入口からでも読める。Node と Cloudflare の固有のモジュールは読まない
   - アプリのコードは外へ直接要求せず、API の経路を文字で書かず、実行環境の大域の値に触れない（SDK のポートを使う）
   - サーバーの側は console に書かない（エラーはコードで返す）
   - 試験（*.test.ts）と画面の確かめの値（*.fixtures.ts）は除く */

/** ESLint の平らな設定の1件（使う所だけ） */
export type AppLintConfig = Readonly<{ files?: readonly string[]; ignores?: readonly string[]; linterOptions?: Readonly<Record<string, unknown>>; rules?: Readonly<Record<string, unknown>> }>;

const SDK = '@tunasand/sdk';

/** アプリのコードが値を読める SDK の入口 */
export const APP_ENTRIES: readonly string[] = ['app/server', 'app/ports', 'app/end-user-screen', 'app/code', 'schema', 'datetime', 'money', 'decimal', 'reports', 'api', 'analytics', 'rich-text', 'seo'].map((entry) => `${SDK}/${entry}`);

/** 画面のコードが値を読める SDK の入口 */
export const SCREEN_ENTRIES: readonly string[] = ['app/screen', 'app/server'].map((entry) => `${SDK}/${entry}`);

const CODE = ['src/**/*.{ts,tsx}'];
const SCREENS = ['src/screens.tsx', 'src/screens/**/*.{ts,tsx}'];
const OUTSIDE = ['src/**/*.test.{ts,tsx}', 'src/**/*.fixtures.ts'];

/** 入口の外の SDK と、実行環境の固有のモジュールを拒む（allowTypeImports は型だけの import を通す） */
const importsOf = (entries: readonly string[], denied: readonly string[] = []) => [
  'error',
  {
    patterns: [
      { regex: `^${SDK}(?!/(?:${entries.map((entry) => entry.slice(SDK.length + 1)).join('|')})$)(?:/.*)?$`, allowTypeImports: true, message: 'read the public SDK entries for app code only (type imports read any entry)' },
      { group: ['node:*', 'cloudflare:*'], message: 'app code runs on the hosting runtime and does not read Node or Cloudflare modules' },
      ...(denied.length ? [{ group: [...denied], allowTypeImports: true, message: 'screen code does not bundle validation definitions' }] : []),
    ],
  },
];

/** アプリの ESLint の設定 */
export const tunasandApp: readonly AppLintConfig[] = [
  { ignores: ['dist/**', 'node_modules/**'] },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    files: CODE,
    ignores: [...OUTSIDE, ...SCREENS],
    rules: { '@typescript-eslint/no-restricted-imports': importsOf(APP_ENTRIES) },
  },
  {
    files: SCREENS,
    ignores: OUTSIDE,
    rules: { '@typescript-eslint/no-restricted-imports': importsOf(SCREEN_ENTRIES, ['zod', 'zod/*']) },
  },
  {
    files: CODE,
    ignores: OUTSIDE,
    rules: {
      'no-console': 'error',
      'no-restricted-syntax': [
        'error',
        { selector: "CallExpression[callee.name='fetch'], MemberExpression[property.name='fetch']", message: 'call the API through the public SDK' },
        { selector: 'Literal[value=/^\\x2f(api|v1)\\x2f/]', message: 'do not write API routes as strings (use the SDK ports)' },
        { selector: "Identifier[name=/^(globalThis|self|window|eval|Function)$/]:not(Property[computed=false] > Identifier.key, MemberExpression[computed=false] > Identifier.property)", message: 'app code does not reach the globals of the runtime' },
      ],
    },
  },
];
