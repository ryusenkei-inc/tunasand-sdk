import { describe, expect, it } from 'vitest';
import { problemFactory, problemMessage, problemOf, problemText } from './problems.ts';

const MESSAGES = { too_long: '{field}は{max, number}字まで', duplicate: '重複', at_block: '{index}番目: {problem}' } as const;
const problem = problemFactory(MESSAGES);

describe('problemText と problemOf', () => {
  it('既定の文から元の問題に戻る', () => {
    const p = problem('too_long', { field: 'タイトル', max: 40 });
    expect(problemText(p)).toBe('too_long {"field":"タイトル","max":40}');
    expect(problemOf(problemText(p))).toEqual(p);
    expect(problemOf(problemText(problem('duplicate')))).toEqual({ code: 'duplicate', params: {} });
  });

  it('既定の文の形でない文は undefined', () => {
    expect(problemOf('Invalid input: expected string')).toBeUndefined();
    expect(problemOf('too_long {broken')).toBeUndefined();
    expect(problemOf('too_long [1]')).toBeUndefined();
  });
});

describe('problemMessage', () => {
  it('表のコードは表の文言に、ほかの文はそのまま', () => {
    expect(problemMessage(problemText(problem('too_long', { field: 'タイトル', max: 1000 })), MESSAGES)).toBe('タイトルは1,000字まで');
    expect(problemMessage('unknown_code', MESSAGES)).toBe('unknown_code');
    expect(problemMessage('Invalid input', MESSAGES)).toBe('Invalid input');
  });

  it('差し込みの値が問題の既定の文なら、その値も表の文言に', () => {
    const inner = problemText(problem('duplicate'));
    expect(problemMessage(problemText(problem('at_block', { index: 2, problem: inner })), MESSAGES)).toBe('2番目: 重複');
    expect(problemMessage(problemText(problem('at_block', { index: 2, problem: 'plain text' })), MESSAGES)).toBe('2番目: plain text');
  });
});
