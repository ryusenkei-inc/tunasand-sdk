import { describe, expect, it } from 'vitest';
import { calendarAxisLabel, DATE_PRESETS, formatClock, formatDayHeading, formatMonthName, formatYearRange, NO_DATE, presetSpan, readDateValue, timeZoneParts } from './index.ts';

describe('表示の書式の入口', () => {
  const TODAY = '2026-12-10';
  const now = Date.parse('2026-12-10T03:00:00Z');

  it('表示する値は、日付だけの文字、時点、数、Date の順に解釈し、空と解釈できない値は null であること', () => {
    expect(readDateValue('2026-12-01')).toEqual({ date: '2026-12-01' });
    expect(readDateValue('2026-12-01T00:00:00.000Z')).toEqual({ ms: Date.parse('2026-12-01T00:00:00Z') });
    expect(readDateValue(5)).toEqual({ ms: 5 });
    expect(readDateValue(new Date(7))).toEqual({ ms: 7 });
    expect([readDateValue(null), readDateValue(undefined), readDateValue(''), readDateValue('2026-02-30'), readDateValue(Number.NaN), readDateValue(new Date(Number.NaN))]).toEqual(Array(6).fill(null));
    expect(NO_DATE).toBe('—');
  });

  it('流れの日付の見出しは今日と昨日が相対で、それより前は曜日つきの日付であること', () => {
    const options = { timeZone: 'Asia/Tokyo' } as const;
    expect(formatDayHeading('2026-12-10T01:00:00Z', now, options)).toBe('今日');
    expect(formatDayHeading('2026-12-09', now, options)).toBe('昨日');
    expect(formatDayHeading('2026-12-01', now, options)).toBe('2026/12/01(火)');
    expect(formatDayHeading(null, now, options)).toBe(NO_DATE);
  });

  it('グラフの横の区間の文字は、最初の区間と年の変わる区間だけ年を下に出すこと', () => {
    expect(calendarAxisLabel('2026-07', 'month', false)).toEqual({ label: '7月', sub: undefined, title: '2026年7月' });
    expect(calendarAxisLabel('2026-01', 'month', false).sub).toBe('2026年');
    expect(calendarAxisLabel('2026-12-01', 'day', true)).toEqual({ label: '12/1', sub: '2026年', title: '2026年12月1日' });
    expect(calendarAxisLabel('2026-12-02', 'day', false).sub).toBeUndefined();
    expect(calendarAxisLabel('2026-13-45', 'day', false)).toEqual({ label: '2026-13-45', title: '2026-13-45' });
  });

  it('月の短い名前、年の範囲、時刻の表示は日本語の既定で揃うこと', () => {
    expect(formatMonthName('2026-12')).toBe('12月');
    expect(formatYearRange(2016, 2027)).toBe('2016年 〜 2027年');
    expect([formatClock('09:30'), formatClock('19:30'), formatClock('00:05')]).toEqual(['9:30', '19:30', '0:05']);
  });

  it('時間帯の表示の名前は IANA の名前と UTC との差を持ち、名前のない UTC は長い名前になること', () => {
    expect(timeZoneParts('Asia/Tokyo', now)).toEqual({ zone: 'Asia/Tokyo', name: '日本標準時', offset: 'UTC+9' });
    expect(timeZoneParts('UTC', now).offset).toBe('UTC+0');
    expect(timeZoneParts('UTC', now).name).not.toMatch(/^GMT/);
  });

  it('日付の範囲の名前は presetSpan が受ける全部であること', () => {
    expect(DATE_PRESETS.map((preset) => presetSpan(preset, TODAY, 0).from <= presetSpan(preset, TODAY, 0).to)).toEqual(Array(DATE_PRESETS.length).fill(true));
  });
});
