import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BRAND_MARK, BRAND_NAME, BRAND_WORDMARK } from './brand.ts';

const ROOT = new URL('../', import.meta.url);
const palette = readFileSync(new URL('src/brand/palette.css', ROOT), 'utf8');
const colorOf = (name: string) => new RegExp(String.raw`--${name}:\s*(#[0-9a-f]{6});`, 'i').exec(palette)?.[1]?.toLowerCase();

describe('ブランドの値', () => {
  it('ロゴの色は原色の CSS と同じ値であること', () => {
    expect(BRAND_MARK.fill.toLowerCase()).toBe(colorOf('brand-primary'));
    expect(BRAND_WORDMARK.fill.toLowerCase()).toBe(colorOf('brand-ink'));
  });

  it('ロゴの形は viewBox と path を持つこと', () => {
    for (const logo of [BRAND_MARK, BRAND_WORDMARK]) {
      expect(logo.viewBox.split(' ')).toHaveLength(4);
      expect(logo.path).toMatch(/^M/);
    }
  });

  it('原色の CSS は --brand- の変数だけを :root に持つこと', () => {
    const names = [...palette.matchAll(/^\s*(--[\w-]+):/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((name) => name?.startsWith('--brand-'))).toBe(true);
  });

  it('原色の CSS の入口が公開の形で dist の同名のファイルを指すこと', () => {
    const { exports, publishConfig } = JSON.parse(readFileSync(new URL('package.json', ROOT), 'utf8')) as { exports: Record<string, string>; publishConfig: { exports: Record<string, string> } };
    expect(exports['./brand/palette.css']).toBe('./src/brand/palette.css');
    expect(publishConfig.exports['./brand/palette.css']).toBe('./dist/brand/palette.css');
  });

  it('製品の表示の名前は Tunasand であること', () => {
    expect(BRAND_NAME).toBe('Tunasand');
  });
});
