import { describe, expect, expectTypeOf, it } from 'vitest';
import { type Catalog, createTranslator, formatMessage, type ParamsOf } from './index.ts';

const ja = {
  close: '閉じる',
  list: { heading: 'プロジェクト（{n, number}件）', owner: '{name}さんの{target}' },
  items: '{count, plural, other {#件}}',
  quoted: "'{'name'}' は差し込みでない",
} as const;

describe('createTranslator', () => {
  const t = createTranslator({ ja });

  it('キーの文言を返し、差し込みの値を入れる', () => {
    expect(t('close')).toBe('閉じる');
    expect(t('list.heading', { n: 1234 })).toBe('プロジェクト（1,234件）');
    expect(t('list.owner', { name: '山田', target: '記事' })).toBe('山田さんの記事');
    expect(t('items', { count: 3 })).toBe('3件');
  });

  it('has は実行時に組んだキーが表の文言かを返す', () => {
    const key = `list.${'owner' as string}`;
    expect(t.has(key)).toBe(true);
    expect(t.has('list')).toBe(false);
    expect(t.has('list.none')).toBe(false);
  });

  it('キーが複数の文言の和のときは、どれかが使う差し込みを求める', () => {
    const key = (k: 'close' | 'list.owner') => t(k, { name: '山田', target: '記事' });
    expect(key('close')).toBe('閉じる');
  });

  it('無いキーと差し込みの不足と数の種類の違いは型の誤り', () => {
    // @ts-expect-error 無いキー
    expect(() => t('missing')).not.toThrow();
    // @ts-expect-error 差し込みの名前の不足
    expect(() => t('list.owner', { name: '山田' })).not.toThrow();
    // @ts-expect-error 数の差し込みに文字列
    expect(() => t('list.heading', { n: 'x' })).not.toThrow();
    // @ts-expect-error 差し込みのない文言に値
    expect(() => t('close', { n: 1 })).not.toThrow();
  });

  it('ほかの言語の表は同じ形で、無い文言は基準の表', () => {
    const en = { close: 'Close', list: { heading: '{n, number} projects', owner: "{name}'s {target}" }, items: '{count, plural, one {# item} other {# items}}', quoted: 'x' } satisfies Catalog<typeof ja>;
    // @ts-expect-error 基準の表に無い文言
    const extra: Catalog<typeof ja> = { ...en, unknown: 'x' };
    expect(extra).toBeDefined();
  });
});

describe('差し込みのコレクション', () => {
  it('入れ子の選択肢の中の差し込みも拾い、選択肢の文は拾わない', () => {
    expectTypeOf<ParamsOf<'{count, plural, one {{name}の#件} other {#件}}'>>().toEqualTypeOf<{ readonly count: number; readonly name: string | number }>();
    expectTypeOf<ParamsOf<'{kind, select, a {甲} other {乙}}'>>().toEqualTypeOf<{ readonly kind: string | number }>();
    expectTypeOf<ParamsOf<"'{'x'}'">>().toEqualTypeOf<{}>();
  });
});

describe('formatMessage', () => {
  it('表を持たない文言を書式にする', () => {
    expect(formatMessage('{name}が見つかりません', { name: '記事' })).toBe('記事が見つかりません');
  });
});
