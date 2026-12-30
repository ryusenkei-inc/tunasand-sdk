import { describe, expect, it } from 'vitest';
import { displayNameStale, isSearchPerformanceQuery } from './ports.ts';

describe('app/ports の判定', () => {
  it('名前がないか、取得の日時がないか、1日を過ぎた名前を取り直すこと', () => {
    const now = Date.parse('2027-01-02T00:00:00Z');
    expect([displayNameStale(null, '2027-01-01T12:00:00Z', now), displayNameStale('花子', null, now), displayNameStale('花子', '2027-01-01T12:00:00Z', now), displayNameStale('花子', '2026-12-31T00:00:00Z', now)]).toEqual([true, true, false, true]);
  });

  it('実績の読み取りの条件は暦の日付の範囲と行の数の上限で確かめること', () => {
    const query = { from: '2027-01-01', to: '2027-01-31', grouping: 'page', limit: 100 } as const;
    expect([isSearchPerformanceQuery(query), isSearchPerformanceQuery({ ...query, to: '2027-02-30' }), isSearchPerformanceQuery({ ...query, from: '2027-02-01' }), isSearchPerformanceQuery({ ...query, limit: 25_001 })]).toEqual([true, false, false, false]);
  });
});
