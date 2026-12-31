import { describe, expect, it } from 'vitest';
import { errorLabel, errorTitle, RETRYABLE_ERRORS } from './errors.ts';
import ja from '@tunasand/spec/catalog/ja.json' with { type: 'json' };

describe('RETRYABLE_ERRORS', () => {
  it('文書の retryable のコードと network_error を含み、ほかを含まないこと', () => {
    expect(RETRYABLE_ERRORS).toEqual(expect.arrayContaining(['rate_limited', 'unavailable', 'network_error']));
    expect(RETRYABLE_ERRORS).not.toContain('not_found');
  });
});

describe('errorTitle', () => {
  it('問題がすべて値がないことなら必須項目の見出しを返すこと', () => {
    expect(errorTitle('invalid_input', [{ code: 'value_missing' }, { code: 'slug_required' }])).toBe(ja.errors.requiredTitle);
  });

  it('値がないこと以外の問題を含めばコードの見出しを返すこと', () => {
    expect(errorTitle('invalid_input', [{ code: 'value_missing' }, { code: 'too_long' }])).toBe(ja.errors.titles.invalid_input);
  });
});

describe('errorLabel', () => {
  it('max_bytes を MB にして差し込むこと', () => {
    expect(errorLabel('file_too_large', { max_bytes: 10 * 1024 * 1024 })).toContain('10MB');
    expect(errorLabel('file_too_large')).not.toContain('MB');
  });
});
