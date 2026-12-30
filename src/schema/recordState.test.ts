import { describe, expect, it } from 'vitest';
import { recordStateOf, type RecordRow } from './recordState.ts';

const FUTURE = '2026-12-01T00:00:00.000Z';
const row = (values: Partial<RecordRow> = {}): RecordRow => ({ _status: 'draft', ...values });

describe('派生の状態', () => {
  it('下書き・予約・公開中、未公開の変更は公開中と予約だけ', () => {
    expect(recordStateOf(row())).toEqual({ state: 'draft', changes: 'none' });
    expect(recordStateOf(row({ _status: 'published', _scheduled_at: FUTURE, _has_draft: true }))).toEqual({ state: 'scheduled', changes: 'draft' });
    expect(recordStateOf(row({ _status: 'published', _has_draft: true }))).toEqual({ state: 'published', changes: 'draft' });
    expect(recordStateOf(row({ _has_draft: true })).changes).toBe('none');
  });
});
