import { describe, expect, it } from 'vitest';
import { descriptionOf } from './description.ts';

describe('descriptionOf', () => {
  it('上限の中の最後の文の切れ目まで', () => {
    expect(descriptionOf('一文目。二文目。三文目', 9)).toBe('一文目。二文目。');
  });

  it('文の切れ目がなければ上限で切って省略の記号', () => {
    expect(descriptionOf('あいうえおかきくけこ', 5)).toBe('あいうえ…');
  });

  it('上限以内はそのまま', () => {
    expect(descriptionOf('短い。')).toBe('短い。');
  });
});
