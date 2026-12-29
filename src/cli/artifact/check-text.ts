import { SECRET_TOKEN_PREFIXES, secretTokenKindOf } from './secretTokens.ts';

/* 秘密値と、ビルドした場所に固有の値の検査（コードと、文字の静的ファイル）。見つけた値そのものは返さない */

export type TextProblem = 'private_key' | 'token' | 'environment_value' | 'origin' | 'local_path' | 'local_origin';
export type TextFinding = Readonly<{ problem: TextProblem; line: number; detail: string }>;

/** 探す値（name は知らせるための名前） */
export type TextTargets = Readonly<{
  values: readonly Readonly<{ name: string; value: string }>[];
  origins: readonly string[];
  localPaths: readonly string[];
}>;

// 見出しの文字だけのもの（鍵を読むライブラリの定数）は除く
const PRIVATE_KEY = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----(?:\\r|\\n|\s)*[A-Za-z0-9+/=]{16}/g;
const TOKENS: readonly (readonly [string, RegExp])[] = [
  ['GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,})/g],
  ['npm', /\bnpm_[A-Za-z0-9]{36}\b/g],
  ['AWS', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['Stripe', /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g],
  ['Slack', /\bxox[abprs]-[A-Za-z0-9-]{20,}/g],
  ['Google', /\bAIza[A-Za-z0-9_-]{35}/g],
  ['Anthropic', /\bsk-ant-[A-Za-z0-9_-]{20,}/g],
];
const OWN = new RegExp(`(?:${Object.values(SECRET_TOKEN_PREFIXES).join('|')})[A-Za-z0-9]{49}`, 'g');
const LOCAL_ORIGIN = /https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/g;

const lineOf = (text: string, at: number) => text.slice(0, at).split('\n').length;

/** 値の書き方（そのまま、JSON の文字列の中、HTML の中） */
const spellingsOf = (value: string): readonly string[] => [
  value, JSON.stringify(value).slice(1, -1), value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;'),
];

/** 1つのファイルの検査（isPage は、事前に描画したものを含む静的ファイルの文書） */
export function checkText(text: string, { values, origins, localPaths }: TextTargets, isPage: boolean): readonly TextFinding[] {
  const found: TextFinding[] = [];
  const add = (problem: TextProblem, at: number, detail: string) => { if (at >= 0) found.push({ problem, line: lineOf(text, at), detail }); };
  const first = (spellings: readonly string[]) => spellings.map((s) => text.indexOf(s)).find((at) => at >= 0) ?? -1;
  for (const { index } of text.matchAll(PRIVATE_KEY)) add('private_key', index, 'PRIVATE KEY');
  for (const [name, pattern] of TOKENS) for (const { index } of text.matchAll(pattern)) add('token', index, name);
  for (const { 0: token, index } of text.matchAll(OWN)) {
    // 公開してよい鍵は、画面に出る
    const kind = secretTokenKindOf(token);
    if (kind && kind !== 'publishable') add('token', index, `Tunasand ${kind}`);
  }
  for (const { name, value } of values) add('environment_value', first(spellingsOf(value)), name);
  for (const origin of origins) add('origin', first([origin]), origin);
  for (const path of localPaths) add('local_path', first([path, path.replaceAll('\\', '/'), path.replaceAll('\\', '\\\\')]), 'home');
  if (isPage) for (const { 0: origin, index } of text.matchAll(LOCAL_ORIGIN)) add('local_origin', index, origin);
  return found;
}

/** 秘密値とみなす、環境変数の名前 */
const SECRET_NAME = /(?:^|_)(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIALS?|PRIVATE)(?:_|$)/;
/** これより短い値は、ほかの文字と偶然一致する */
const MIN_VALUE = 8;

/** 探す環境の値: .env の全部（画面に出すと宣言した PUBLIC_ を除く）と、環境変数のうち秘密値の名前のもの */
export function environmentValues(dotenv: Readonly<Record<string, string>>, env: Readonly<Record<string, string | undefined>>): TextTargets['values'] {
  const named = Object.entries(env).filter(([name]) => SECRET_NAME.test(name));
  return [...named, ...Object.entries(dotenv)].flatMap(([name, value]) =>
    (value === undefined || value.length < MIN_VALUE || /^PUBLIC_/.test(name) ? [] : [{ name, value }]));
}
