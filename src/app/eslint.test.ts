import { describe, expect, it } from 'vitest';
import { APP_ENTRIES, SCREEN_ENTRIES, tunasandApp } from './eslint.ts';

type ImportsRule = readonly [string, Readonly<{ patterns: readonly Readonly<{ regex?: string }>[] }>];

/** files の設定の SDK の入口の外を拒む正規表現（最初の files の設定がアプリのコード、次が画面のコード） */
const deniedOf = (index: number): RegExp => {
  const rule = tunasandApp.filter((c) => c.files && c.rules?.['@typescript-eslint/no-restricted-imports'])[index]!.rules!['@typescript-eslint/no-restricted-imports'] as ImportsRule;
  return new RegExp(rule[1].patterns[0]!.regex!);
};

describe('アプリの ESLint の設定（tunasandApp）', () => {
  it('アプリのコードは公開の入口を読め、入口の外と SDK の根と入口の下は拒むこと', () => {
    const denied = deniedOf(0);
    for (const entry of APP_ENTRIES) expect(denied.test(entry)).toBe(false);
    for (const path of ['@tunasand/sdk', '@tunasand/sdk/app/screen', '@tunasand/sdk/internal/x', '@tunasand/sdk/app/server/x']) expect(denied.test(path)).toBe(true);
  });

  it('画面のコードは画面の入口を読め、ほかの入口は拒むこと', () => {
    const denied = deniedOf(1);
    for (const entry of SCREEN_ENTRIES) expect(denied.test(entry)).toBe(false);
    for (const path of ['@tunasand/sdk/schema', '@tunasand/sdk/app/ports']) expect(denied.test(path)).toBe(true);
  });
});
