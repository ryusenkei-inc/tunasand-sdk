/* 日付と時点の値の判定（公開の SDK の中で使う。画面の束に入るので Temporal を読まない） */

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const UTC_INSTANT = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,3})?)?Z$/;

/** グレゴリオ暦の月の日数 */
const daysInMonth = (year: number, month: number): number => (month === 2 ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31);

/** 暦の日付か（`YYYY-MM-DD`、存在する日） */
export function isCalendarDate(value: string): boolean {
  const m = CALENDAR_DATE.exec(value);
  if (!m) return false;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

/** UTC の時刻か（`YYYY-MM-DDTHH:mm[:ss[.sss]]Z`、日は暦にある日） */
export function isUtcInstant(value: string): boolean {
  const m = UTC_INSTANT.exec(value);
  return !!m && isCalendarDate(m[1]!);
}

/** 時点（ISO 8601）のエポックからのミリ秒（解釈できない値は NaN） */
export const epochMsOf = (instant: string): number => Date.parse(instant);

/** 1日のミリ秒 */
export const DAY_MS = 86_400_000;
