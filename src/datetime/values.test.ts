import { describe, expect, it } from 'vitest';
import { isCalendarDate, isUtcInstant } from './values.ts';

describe('isCalendarDate', () => {
  it('暦にある日だけを日付とすること（閏年の2月29日を含む）', () => {
    expect(['2024-02-29', '2000-02-29', '2026-12-31', '2026-04-30'].map(isCalendarDate)).toEqual([true, true, true, true]);
    expect(['2026-02-29', '1900-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00', '2026-1-01'].map(isCalendarDate)).toEqual([false, false, false, false, false, false, false]);
  });
});

describe('isUtcInstant', () => {
  it('UTCの時刻で日が暦にあるものだけを時点とすること', () => {
    expect(['2026-12-27T05:00Z', '2026-12-27T05:00:01Z', '2026-12-27T23:59:59.999Z'].map(isUtcInstant)).toEqual([true, true, true]);
    expect(['2026-02-30T00:00Z', '2026-12-27T24:00Z', '2026-12-27T05:00+09:00', '2026-12-27'].map(isUtcInstant)).toEqual([false, false, false, false]);
  });
});
