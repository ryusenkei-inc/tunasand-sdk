import { Temporal } from 'temporal-polyfill';
import { type Weekday, weekdayOf } from './instants.ts';

/* Temporal が持たない暦の規則
   - 週の始まりはプロジェクトの設定（0が日曜）
   - 月の単位の期間の最終日は、開始日の応当日の前日で、応当日がなければその月の末日 */

const DAYS_IN_WEEK = 7;

/** 週の中の位置（週の始まりが0） */
const weekPosition = (date: Temporal.PlainDate, weekStart: Weekday): number => (weekdayOf(date) - weekStart + DAYS_IN_WEEK) % DAYS_IN_WEEK;

/** 日付を含む週の始まりの日付 */
export const startOfWeek = (date: Temporal.PlainDate, weekStart: Weekday): Temporal.PlainDate => date.subtract({ days: weekPosition(date, weekStart) });

/** 開始日から months か月の期間の最終日（応当日の前日、応当日がなければその月の末日。2026-01-15の1か月は2026-02-14、2026-01-31の1か月は2026-02-28） */
export function lastDayOfMonths(start: Temporal.PlainDate, months: number): Temporal.PlainDate {
  const month = start.toPlainYearMonth().add({ months });
  return start.day > month.daysInMonth ? month.toPlainDate({ day: month.daysInMonth }) : month.toPlainDate({ day: start.day }).subtract({ days: 1 });
}

/** 月の格子: 週の始まりからの7日の並び。月の外の日は null */
export function monthWeeks(month: Temporal.PlainYearMonth, weekStart: Weekday): (Temporal.PlainDate | null)[][] {
  const first = month.toPlainDate({ day: 1 });
  const cells: (Temporal.PlainDate | null)[] = [...Array<null>(weekPosition(first, weekStart)).fill(null), ...Array.from({ length: month.daysInMonth }, (_, i) => first.add({ days: i }))];
  while (cells.length % DAYS_IN_WEEK) cells.push(null);
  return Array.from({ length: cells.length / DAYS_IN_WEEK }, (_, i) => cells.slice(i * DAYS_IN_WEEK, (i + 1) * DAYS_IN_WEEK));
}
