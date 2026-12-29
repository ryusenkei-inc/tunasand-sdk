import { Temporal } from 'temporal-polyfill';
import { type DateSpan } from './periods.ts';
import { type Instant, instantOf, parseInstant } from './instants.ts';

/* 入力の解釈（画面の入力の欄、インポートの値、列の変換）
   - 区切り（`/`、`-`、`.`、年、月、日）、全角の数字と記号、8桁の数字、年を省いた月日（年は今日の年）、曜日の括弧を受け付ける
   - 時刻は `9:30`、`9時30分`、`930`、秒つきの `09:30:00`（秒は捨てる）
   - 暦にない日付と時刻は解釈できない値（null）
   - 結果は欄の値の ISO の文字（日付は `YYYY-MM-DD`、時刻は `HH:MM`、日時は `YYYY-MM-DDTHH:MM`） */

/** 暦にある年月日の日付（暦にない年月日は null） */
function dateOfParts(year: number, month: number, day: number): string | null {
  try {
    return Temporal.PlainDate.from({ year, month, day }, { overflow: 'reject' }).toString();
  } catch {
    return null;
  }
}

// 年、月、日を区切る記号（`/`、`-`、`.`、年、月）。末尾の「日」と曜日の括弧（表示の`2026/12/01(火)`）は読み飛ばす
const FULL = /^(\d{4})\s*[/\-.年]\s*(\d{1,2})\s*[/\-.月]\s*(\d{1,2})\s*日?$/;
const MONTH_DAY = /^(\d{1,2})\s*[/\-.月]\s*(\d{1,2})\s*日?$/;
const DIGITS = /^(\d{4})(\d{2})(\d{2})$/;
const WEEKDAY_SUFFIX = /\s*\([^)]*\)\s*$/;

/**
 * 日付の入力の解釈。解釈できない文字は null
 * - 形: 2026/12/1、2026-12-01、2026.12.1、2026年12月1日、20261201、年を省いた12/1と12月1日（年は today の年）
 */
export function parseDateInput(text: string, today: string): string | null {
  const s = text.normalize('NFKC').trim().replace(WEEKDAY_SUFFIX, '');
  const full = FULL.exec(s) ?? DIGITS.exec(s);
  if (full) return dateOfParts(Number(full[1]), Number(full[2]), Number(full[3]));
  const md = MONTH_DAY.exec(s);
  return md ? dateOfParts(Number(today.slice(0, 4)), Number(md[1]), Number(md[2])) : null;
}

const CLOCK_TEXT = /^(\d{1,2})\s*(?::|時)\s*(?:(\d{1,2})\s*分?)?(?::(\d{1,2})(?:\.\d+)?)?$/;
const CLOCK_DIGITS = /^\d{1,4}$/;

function clockOf(hour: number, minute: number, second = 0): string | null {
  try {
    return Temporal.PlainTime.from({ hour, minute, second }, { overflow: 'reject' }).toString({ smallestUnit: 'minute' });
  } catch {
    return null;
  }
}

/**
 * 時刻の入力の解釈（HH:MM）。解釈できない文字は null
 * - 形: 9:30、09:30、09:30:00、9時30分、9時、1〜2桁は時（9は9:00）、3〜4桁は末尾の2桁が分（930は9:30、1730は17:30）
 */
export function parseTimeInput(text: string): string | null {
  const s = text.normalize('NFKC').trim();
  const clock = CLOCK_TEXT.exec(s);
  if (clock) return clockOf(Number(clock[1]), Number(clock[2] ?? 0), Number(clock[3] ?? 0));
  if (!CLOCK_DIGITS.test(s)) return null;
  return s.length <= 2 ? clockOf(Number(s), 0) : clockOf(Number(s.slice(0, -2)), Number(s.slice(-2)));
}

// 表示の曜日の括弧（`2026/12/01(火) 9:30`）と、ISO の日付と時刻の間の T は区切りの空白にする
const WEEKDAY_ANYWHERE = /\([^)]*\)/g;
const ISO_SEPARATOR = /(\d)T(\d)/;

/**
 * 日時の入力の解釈（YYYY-MM-DDTHH:MM）。解釈できない文字は null
 * - 日付と時刻を空白か T で区切る（2026/12/25 9:30、12/25 930、2026-12-25T09:30）
 * - 日付だけは current の時刻（空は0:00）、時刻だけは current の日付（空は today）
 */
export function parseDateTimeInput(text: string, today: string, current = ''): string | null {
  const parts = text.normalize('NFKC').replace(WEEKDAY_ANYWHERE, ' ').replace(ISO_SEPARATOR, '$1 $2').trim().split(/\s+/);
  const [first = '', second] = parts;
  if (parts.length > 2) return null;
  const currentDate = current.slice(0, 10) || today;
  const currentTime = current.slice(11, 16) || '00:00';
  if (second !== undefined) {
    const date = parseDateInput(first, today);
    const time = parseTimeInput(second);
    return date && time ? `${date}T${time}` : null;
  }
  const date = parseDateInput(first, today);
  if (date) return `${date}T${currentTime}`;
  const time = parseTimeInput(first);
  return time ? `${currentDate}T${time}` : null;
}

/**
 * 時点の入力の解釈（インポートの日時の値、列の変換）。解釈できない文字は null
 * - 時差つきの日時（RFC 3339）はその時点。時差のない日時と日付だけは timeZone の壁時計（日付だけは0時）
 */
const LOOSE_DATE = /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/;
const LOOSE_DATE_TIME = /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}[T ]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;

/** 日付らしい文字か（列の型の推定。区切りは `-`、`/`、`.`、月と日は1桁でもよい。暦は確かめない） */
const looksLikeDate = (text: string): boolean => LOOSE_DATE.test(text);

/** 日時らしい文字か（列の型の推定。日付の後に `T` か空白と時刻、秒と時差は省いてよい。暦は確かめない） */
const looksLikeDateTime = (text: string): boolean => LOOSE_DATE_TIME.test(text);

export function parseInstantInput(text: string, timeZone: string, today: string): Instant | null {
  const strict = parseInstant(text.trim());
  if (strict) return strict;
  const local = parseDateTimeInput(text, today);
  return local ? instantOf(Temporal.PlainDateTime.from(local).toZonedDateTime(timeZone).epochMilliseconds) : null;
}

// 期間の文字の区切り（〜、~。全角の～は NFKC で ~ になる）
const RANGE_TEXT_SEPARATOR = /\s*[〜~]\s*/;

/** 端のない側を空の文字にした両端を含む期間（画面の期間の欄の値） */
export type OpenDateSpan = Readonly<{ from: string; to: string }>;

/**
 * 期間の入力の解釈（両端を含む。端のない側は空）。解釈できない文字は null
 * - 形: `2026/12/1〜12/31`（終わりの年を省くと開始の年）、片側だけの `2026/12/1〜`、1つの日付はその日だけ、空は期間なし
 * - 開始が終了より後なら入れ替える
 */
export function parseSpanInput(text: string, today: string): OpenDateSpan | null {
  const s = text.normalize('NFKC').trim();
  if (!s) return { from: '', to: '' };
  const parts = s.split(RANGE_TEXT_SEPARATOR);
  if (parts.length > 2) return null;
  const [first = '', second] = parts;
  const from = first ? parseDateInput(first, today) : '';
  if (second === undefined) return from ? ({ from, to: from } satisfies DateSpan) : null;
  const to = second ? parseDateInput(second, from || today) : '';
  if (from === null || to === null || (!from && !to)) return null;
  return from && to && from > to ? { from: to, to: from } : { from, to };
}
