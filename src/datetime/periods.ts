import { Temporal } from 'temporal-polyfill';
import { startOfWeek } from './calendar.ts';
import { type Instant, instantOf, isCalendarDate, type Weekday } from './instants.ts';

/* 期間と区切り。端とキーは境界の値の ISO の文字
   - 機械の期間（API、契約、集計、境界の関数の値）は始まりを含み終わりを含まない DateRange、InstantRange
   - 人が読み書きする期間（画面の入力と表示、最終日のフィールド）は両端を含む DateSpan。変換は spanToRange と rangeToSpan だけ
   - 区切りは単位とキー（日は日付、週は週の始まりの日付、月は YYYY-MM、四半期は YYYY-Qn、年度は始まりの年）
     四半期と年度は会計年度の開始の月（1から12）で区切り、月の区切りは会計年度に依らない */

/** 日付の期間（`YYYY-MM-DD`、to は含まない） */
export type DateRange = Readonly<{ from: string; to: string }>;

/** 時点の期間（to は含まない） */
export type InstantRange = Readonly<{ from: Instant; to: Instant }>;

/** 両端を含む日付の期間（`YYYY-MM-DD`、人が読み書きする期間） */
export type DateSpan = Readonly<{ from: string; to: string }>;

const plusDays = (date: string, days: number): string => Temporal.PlainDate.from(date).add({ days }).toString();

/** 両端を含む期間の機械の期間 */
export const spanToRange = (span: DateSpan): DateRange => ({ from: span.from, to: plusDays(span.to, 1) });

/** 機械の期間の両端を含む期間 */
export const rangeToSpan = (range: DateRange): DateSpan => ({ from: range.from, to: plusDays(range.to, -1) });

/** 日付の期間の時点の期間（from の日の始まりから to の日の始まりまで） */
export function instantRangeOf(range: DateRange, timeZone: string): InstantRange {
  const startOf = (date: string) => instantOf(Temporal.PlainDate.from(date).toZonedDateTime(timeZone).epochMilliseconds);
  return { from: startOf(range.from), to: startOf(range.to) };
}

/** 日付が期間に入るか */
const inRange = (date: string, range: DateRange): boolean => date >= range.from && date < range.to;

/** 期間の日付の並び */
export function datesOf(range: DateRange): string[] {
  const out: string[] = [];
  for (let d = range.from; d < range.to; d = plusDays(d, 1)) out.push(d);
  return out;
}

/** 区切りの単位 */
export const PERIOD_UNITS = ['day', 'week', 'month', 'quarter', 'fiscal_year'] as const;
export type PeriodUnit = (typeof PERIOD_UNITS)[number];

/** 区切りの暦の設定（週の始まりと会計年度の開始の月） */
export type PeriodCalendar = Readonly<{ weekStart: Weekday; fiscalYearStart: number }>;

const MONTHS_IN_YEAR = 12;
const MONTHS_IN_QUARTER = 3;
const QUARTERS_IN_YEAR = 4;
const DAYS_IN_WEEK = 7;
const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;
const QUARTER_KEY = /^(\d{4})-Q([1-4])$/;
const YEAR_KEY = /^(\d{4})$/;

/** y 年 m 月（1から。13以上と0以下は前後の年へ繰り上げ）の1日 */
const firstOf = (year: number, month: number): string => Temporal.PlainDate.from({ year, month: 1, day: 1 }).add({ months: month - 1 }).toString();

/** 月（YYYY-MM）の1日 */
const firstOfMonth = (month: string): string => Temporal.PlainYearMonth.from(month).toPlainDate({ day: 1 }).toString();

/** 月（YYYY-MM）を n か月ずらした月 */
const plusMonths = (month: string, months: number): string => Temporal.PlainYearMonth.from(month).add({ months }).toString();

/** 日付を含む週の始まりの日付 */
const weekKeyOf = (date: string, weekStart: Weekday): string => startOfWeek(Temporal.PlainDate.from(date), weekStart).toString();

/** 区切りのキーが単位の形か（週は calendar の週の始まりの日付） */
export function isPeriodKey(unit: PeriodUnit, key: string, calendar: Pick<PeriodCalendar, 'weekStart'>): boolean {
  switch (unit) {
    case 'day':
      return isCalendarDate(key);
    case 'week':
      return isCalendarDate(key) && weekKeyOf(key, calendar.weekStart) === key;
    case 'month':
      return MONTH_KEY.test(key);
    case 'quarter':
      return QUARTER_KEY.test(key);
    case 'fiscal_year':
      return YEAR_KEY.test(key);
  }
}

/** 日付を含む区切りのキー */
export function periodKeyOf(unit: PeriodUnit, date: string, calendar: PeriodCalendar): string {
  if (unit === 'day') return date;
  if (unit === 'week') return weekKeyOf(date, calendar.weekStart);
  if (unit === 'month') return date.slice(0, 7);
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const fiscalYear = m >= calendar.fiscalYearStart ? y : y - 1;
  if (unit === 'fiscal_year') return String(fiscalYear);
  const offset = (m - calendar.fiscalYearStart + MONTHS_IN_YEAR) % MONTHS_IN_YEAR;
  return `${fiscalYear}-Q${Math.floor(offset / MONTHS_IN_QUARTER) + 1}`;
}

/** 区切りの期間（キーの形の誤りは null） */
export function periodRange(unit: PeriodUnit, key: string, calendar: PeriodCalendar): DateRange | null {
  if (!isPeriodKey(unit, key, calendar)) return null;
  if (unit === 'day') return { from: key, to: plusDays(key, 1) };
  if (unit === 'week') return { from: key, to: plusDays(key, DAYS_IN_WEEK) };
  const year = Number(key.slice(0, 4));
  if (unit === 'month') return { from: firstOfMonth(key), to: firstOfMonth(plusMonths(key, 1)) };
  const start = unit === 'fiscal_year' ? calendar.fiscalYearStart : calendar.fiscalYearStart + (Number(key.slice(6)) - 1) * MONTHS_IN_QUARTER;
  return { from: firstOf(year, start), to: firstOf(year, start + (unit === 'fiscal_year' ? MONTHS_IN_YEAR : MONTHS_IN_QUARTER)) };
}

/** 区切りを n 個ずらしたキー（前は負） */
export function shiftPeriodKey(unit: PeriodUnit, key: string, n: number): string {
  switch (unit) {
    case 'day':
      return plusDays(key, n);
    case 'week':
      return plusDays(key, DAYS_IN_WEEK * n);
    case 'month':
      return plusMonths(key, n);
    case 'quarter': {
      const index = Number(key.slice(0, 4)) * QUARTERS_IN_YEAR + Number(key.slice(6)) - 1 + n;
      return `${Math.floor(index / QUARTERS_IN_YEAR)}-Q${(index % QUARTERS_IN_YEAR) + 1}`;
    }
    case 'fiscal_year':
      return String(Number(key) + n);
  }
}

/** 期間に重なる区切りのキーの並び（区切りの始まりから数え、前の区切りの終わりに月を足さない） */
export function periodKeysOf(unit: PeriodUnit, range: DateRange, calendar: PeriodCalendar): string[] {
  const keys: string[] = [];
  for (let key = periodKeyOf(unit, range.from, calendar); ; key = shiftPeriodKey(unit, key, 1)) {
    const r = periodRange(unit, key, calendar);
    if (!r || r.from >= range.to) break;
    keys.push(key);
  }
  return keys;
}

/** 期間の候補（一覧の絞り込み、ダッシュボード、分析が同じ表を読む） */
export const DATE_PRESETS = ['today', 'thisWeek', 'thisMonth', 'lastMonth', 'nextMonth', 'past30', 'thisYear'] as const;
export type DatePreset = (typeof DATE_PRESETS)[number];

const PAST_DAYS = 30;

/** 候補の両端を含む期間（today の日で解く。過去30日は今日を含む30日） */
export function presetSpan(preset: DatePreset, today: string, weekStart: Weekday): DateSpan {
  const day = Temporal.PlainDate.from(today);
  const span = (from: Temporal.PlainDate, to: Temporal.PlainDate): DateSpan => ({ from: from.toString(), to: to.toString() });
  const wholeMonth = (m: Temporal.PlainYearMonth): DateSpan => span(m.toPlainDate({ day: 1 }), m.toPlainDate({ day: m.daysInMonth }));
  switch (preset) {
    case 'today':
      return span(day, day);
    case 'thisWeek': {
      const from = startOfWeek(day, weekStart);
      return span(from, from.add({ days: DAYS_IN_WEEK - 1 }));
    }
    case 'thisMonth':
      return wholeMonth(day.toPlainYearMonth());
    case 'lastMonth':
      return wholeMonth(day.toPlainYearMonth().subtract({ months: 1 }));
    case 'nextMonth':
      return wholeMonth(day.toPlainYearMonth().add({ months: 1 }));
    case 'past30':
      return span(day.subtract({ days: PAST_DAYS - 1 }), day);
    case 'thisYear':
      return span(day.with({ month: 1, day: 1 }), day.with({ month: 12, day: 31 }));
  }
}
