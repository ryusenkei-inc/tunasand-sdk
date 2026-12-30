import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import { createClock, DEFAULT_TIME_ZONE, DEFAULT_WEEK_START, formatDate, formatDateTime, formatMonthTitle, formatYear, monthWeeks, parseDateInput, parseDateTimeInput, presetSpan, weekdayName } from './index.ts';

/* 日本語の扱い（Temporal への置き換えの前後で変えない振る舞い） */

describe('日本語の扱い', () => {
  it('曜日の短い形は1文字で、日付と日時の括弧に入ること', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((w) => weekdayName(w as 0))).toEqual(['日', '月', '火', '水', '木', '金', '土']);
    expect(weekdayName(0, 'ja', 'long')).toBe('日曜日');
    expect(formatDate('2026-01-05', { weekday: true })).toBe('2026/01/05(月)');
    expect(formatDateTime('2026-01-05T00:30:00.000Z', { timeZone: 'Asia/Tokyo', weekday: true })).toBe('2026/01/05(月) 09:30');
  });

  it('年は和暦でなく西暦で表示すること', () => {
    expect(formatYear(2019)).toBe('2019年');
    expect(formatMonthTitle('2019-05')).toBe('2019年5月');
    expect(formatDate('2019-05-01')).toBe('2019/05/01');
  });

  it('週の始まりの既定は日曜で、時計と月の格子と今週の候補が同じ値を読むこと', () => {
    expect(DEFAULT_WEEK_START).toBe(0);
    expect(createClock({ timeZone: DEFAULT_TIME_ZONE }).weekStart).toBe(0);
    expect(monthWeeks(Temporal.PlainYearMonth.from('2026-02'), DEFAULT_WEEK_START)[0]?.map((d) => d?.toString())).toEqual(['2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04', '2026-02-05', '2026-02-06', '2026-02-07']);
    expect(presetSpan('thisWeek', '2026-01-07', DEFAULT_WEEK_START)).toEqual({ from: '2026-01-04', to: '2026-01-10' });
  });

  it('時間帯の既定は日本時間で、日本の0時から9時の時点は日本の日付になること', () => {
    expect(DEFAULT_TIME_ZONE).toBe('Asia/Tokyo');
    const clock = createClock({ timeZone: DEFAULT_TIME_ZONE, now: () => Date.parse('2026-01-04T15:30:00Z') });
    expect(clock.today()).toBe('2026-01-05');
    expect(formatDateTime('2026-01-04T15:30:00.000Z', { timeZone: DEFAULT_TIME_ZONE })).toBe('2026/01/05 00:30');
  });

  it('画面の日付の入力は区切り、全角、年月日、8桁、年の省略、曜日の括弧を同じ日付に読むこと', () => {
    const inputs = ['2026/1/5', '2026-1-5', '2026.1.5', '2026年1月5日', '２０２６／１／５', '20260105', '2026/01/05(月)', '1/5', '1月5日'];
    expect(inputs.map((t) => parseDateInput(t, '2026-06-01'))).toEqual(Array(inputs.length).fill('2026-01-05'));
    expect(parseDateTimeInput('2026/1/5 9時30分', '2026-06-01')).toBe('2026-01-05T09:30');
  });
});
