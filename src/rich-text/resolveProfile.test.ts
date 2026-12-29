import { describe, expect, expectTypeOf, it } from 'vitest';
import { resolveProfile, type RichTextProfile, type StoredRichTextProfile } from './profile.ts';

describe('resolveProfile', () => {
  const ROSE = { name: 'is-rose', label: 'ローズ' };
  const base = { headings: [2], marks: [], components: [] } as const;

  it('使えるフィールドだけにプロジェクトの装飾の一覧を当てる', () => {
    expect(resolveProfile({ ...base, text_style: { styles: true } }, [ROSE]).text_style).toEqual({ styles: [ROSE] });
    expect(resolveProfile({ ...base, text_style: { styles: true } }, undefined).text_style).toEqual({ styles: [] });
    expect(resolveProfile({ ...base, text_style: {} }, [ROSE]).text_style).toEqual({});
    expect(resolveProfile(base, [ROSE])).toEqual(base);
  });

  it('保存する本文の設定は、resolveProfile を通さずに本文の設定として使えない', () => {
    expectTypeOf<StoredRichTextProfile>().not.toExtend<RichTextProfile>();
  });
});
