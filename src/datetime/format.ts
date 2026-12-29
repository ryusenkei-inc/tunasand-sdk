import { Temporal } from 'temporal-polyfill';
import { DAY_MS, isCalendarDate, parseStoredInstant, type Weekday, zonedOf } from './instants.ts';

/* 日付と時刻の表示の書式
   - 日時は「2026/11/26 14:30」、日付は「2026/11/26」、期間は「2026/11/26 〜 2026/12/03」、秒なし
   - 流れで見る所は相対の表示（今、分前、時間前、昨日と時刻、日前）、7日より前と先は日時の形
   - 空と解釈できない値は「—」
   - 日付だけの値は時間帯に依らない暦の日付、日時は timeZone の壁時計 */

/** 書式の言語 */
export const DATE_LOCALES = ['ja', 'en'] as const;
export type DateLocale = (typeof DATE_LOCALES)[number];

/** 言語ごとの Intl の言語のタグ */
const LOCALE_TAGS = { ja: 'ja-JP', en: 'en-US' } as const satisfies Record<DateLocale, string>;

/** 空と解釈できない値の表示 */
export const NO_DATE = '—';

/** 書式の設定（timeZone は日時の壁時計の時間帯で、省くと実行の環境の時間帯） */
export type FormatOptions = Readonly<{ timeZone?: string | undefined; locale?: DateLocale | undefined }>;

/** 表示する値（時点の文字、日付だけの文字、エポックからのミリ秒、Date） */
export type DateValue = string | number | Date;

/** 表示する値の解釈（日付だけの文字は暦の日付、ほかは時点。空と解釈できない値は null） */
export function readDateValue(value: DateValue | null | undefined): Readonly<{ date: string } | { ms: number }> | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? { ms: value } : null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : { ms: value.getTime() };
  if (isCalendarDate(value)) return { date: value };
  const at = parseStoredInstant(value);
  return at ? { ms: Date.parse(at) } : null;
}

type Kind = 'dateTime' | 'dateTimeWeekday' | 'date' | 'dateWeekday' | 'time' | 'monthShort' | 'year' | 'monthFull' | 'dayShort' | 'dayFull' | 'dayNumeric' | 'weekday' | 'weekdayLong';
const OPTIONS: Readonly<Record<Kind, Intl.DateTimeFormatOptions>> = {
  dateTime: { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
  dateTimeWeekday: { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
  date: { year: 'numeric', month: '2-digit', day: '2-digit' },
  dateWeekday: { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' },
  time: { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
  monthShort: { month: 'short' },
  year: { year: 'numeric' },
  monthFull: { year: 'numeric', month: 'long' },
  dayShort: { year: 'numeric', month: 'numeric', day: 'numeric' },
  dayFull: { year: 'numeric', month: 'long', day: 'numeric' },
  dayNumeric: { month: 'numeric', day: 'numeric' },
  weekday: { weekday: 'short' },
  weekdayLong: { weekday: 'long' },
};

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterOf(kind: Kind, locale: DateLocale, timeZone: string | undefined): Intl.DateTimeFormat {
  const key = `${kind}|${locale}|${timeZone ?? ''}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(LOCALE_TAGS[locale], { ...OPTIONS[kind], timeZone });
    formatters.set(key, f);
  }
  return f;
}

/** 暦の日付の書式（日付は UTC の0時として書式にかける） */
const ofDate = (kind: Kind, date: string, locale: DateLocale) => formatterOf(kind, locale, 'UTC').format(Date.parse(`${date}T00:00:00Z`));

/** 日時（「2026/11/26 14:30」、weekday で曜日つき）。日付だけの値は日付の形 */
export function formatDateTime(value: DateValue | null | undefined, options: FormatOptions & Readonly<{ weekday?: boolean | undefined }> = {}): string {
  const v = readDateValue(value);
  if (!v) return NO_DATE;
  if ('date' in v) return formatDate(v.date, options);
  return formatterOf(options.weekday ? 'dateTimeWeekday' : 'dateTime', options.locale ?? 'ja', options.timeZone).format(v.ms);
}

/** 日付（「2026/11/26」。時点は timeZone の日付） */
export function formatDate(value: DateValue | null | undefined, options: FormatOptions & Readonly<{ weekday?: boolean | undefined }> = {}): string {
  const v = readDateValue(value);
  if (!v) return NO_DATE;
  const kind = options.weekday ? 'dateWeekday' : 'date';
  return 'date' in v ? ofDate(kind, v.date, options.locale ?? 'ja') : formatterOf(kind, options.locale ?? 'ja', options.timeZone).format(v.ms);
}

/** 時刻（「14:30」） */
export function formatTime(value: DateValue | null | undefined, options: FormatOptions = {}): string {
  const v = readDateValue(value);
  if (!v || 'date' in v) return NO_DATE;
  return formatterOf('time', options.locale ?? 'ja', options.timeZone).format(v.ms);
}

const PERIOD_SEPARATOR = ' 〜 ';

/** 期間（「2026/11/26 〜 2026/12/03」、time で日時の形） */
export function formatPeriod(from: DateValue | null | undefined, to: DateValue | null | undefined, options: FormatOptions & Readonly<{ time?: boolean | undefined }> = {}): string {
  const one = options.time ? formatDateTime : formatDate;
  return `${one(from, options)}${PERIOD_SEPARATOR}${one(to, options)}`;
}

/** 値の時間帯の日付（日付だけの値はそのまま、空と解釈できない値は ''） */
export function calendarDateOfValue(value: DateValue | null | undefined, timeZone: string | undefined): string {
  const v = readDateValue(value);
  if (!v) return '';
  return 'date' in v ? v.date : dateIn(v.ms, timeZone).toString();
}

const relativeFormatters = new Map<string, Intl.RelativeTimeFormat>();
function relativeOf(locale: DateLocale, numeric: 'always' | 'auto'): Intl.RelativeTimeFormat {
  const key = `${locale}|${numeric}`;
  let f = relativeFormatters.get(key);
  if (!f) {
    f = new Intl.RelativeTimeFormat(LOCALE_TAGS[locale], { numeric });
    relativeFormatters.set(key, f);
  }
  return f;
}
// 日本語の Intl は数と単位の間に空白を入れる。画面の表記は詰める
const compact = (text: string, locale: DateLocale) => (locale === 'ja' ? text.replace(/\s/g, '') : text);

const MINUTE_SEC = 60;
const HOUR_SEC = 3600;
const RELATIVE_DAYS = 7;

/** 時点の時間帯（省くと実行の環境の時間帯）の日付 */
const dateIn = (ms: number, timeZone: string | undefined): Temporal.PlainDate => zonedOf(ms, timeZone ?? Temporal.Now.timeZoneId()).toPlainDate();

/** 日付から日付までの日数 */
const daysFrom = (from: Temporal.PlainDate, to: Temporal.PlainDate): number => from.until(to, { largestUnit: 'days' }).days;

/** 2つの時点の間の時間帯の暦の日数 */
const calendarDaysBetween = (fromMs: number, toMs: number, timeZone: string | undefined) => daysFrom(dateIn(fromMs, timeZone), dateIn(toMs, timeZone));

/** 相対の日時（今、分前、時間前、昨日と時刻、日前。7日より前と先の日時は日時の形） */
export function formatRelative(value: DateValue | null | undefined, nowMs: number, options: FormatOptions = {}): string {
  const v = readDateValue(value);
  if (!v) return NO_DATE;
  if ('date' in v) return formatDate(v.date, options);
  const locale = options.locale ?? 'ja';
  const diffSec = Math.floor((nowMs - v.ms) / 1000);
  if (diffSec < 0) return formatDateTime(v.ms, options);
  if (diffSec < MINUTE_SEC) return relativeOf(locale, 'auto').format(0, 'second');
  if (diffSec < HOUR_SEC) return compact(relativeOf(locale, 'always').format(-Math.floor(diffSec / MINUTE_SEC), 'minute'), locale);
  const days = calendarDaysBetween(v.ms, nowMs, options.timeZone);
  if (days === 0) return compact(relativeOf(locale, 'always').format(-Math.floor(diffSec / HOUR_SEC), 'hour'), locale);
  if (days === 1) return `${relativeOf(locale, 'auto').format(-1, 'day')} ${formatTime(v.ms, options)}`;
  if (days < RELATIVE_DAYS) return compact(relativeOf(locale, 'always').format(-days, 'day'), locale);
  return formatDateTime(v.ms, options);
}

/** 流れの日付の見出し（今日、昨日、それより前は曜日つきの日付） */
export function formatDayHeading(value: DateValue | null | undefined, nowMs: number, options: FormatOptions = {}): string {
  const v = readDateValue(value);
  if (!v) return NO_DATE;
  const days = 'date' in v ? daysFrom(Temporal.PlainDate.from(v.date), dateIn(nowMs, options.timeZone)) : calendarDaysBetween(v.ms, nowMs, options.timeZone);
  return days === 0 || days === 1 ? relativeOf(options.locale ?? 'ja', 'auto').format(-days, 'day') : formatDate(value, { ...options, weekday: true });
}

/** グラフの横の区間の文字（label は目盛り、sub は目盛りの下の小さい文字、title はツールチップの見出し） */
export type AxisLabel = Readonly<{ label: string; sub?: string; title: string }>;

/**
 * 暦の区間の文字（at は区間の始まりの YYYY-MM-DD か YYYY-MM）
 * - 月: 「7月」、最初の区間と1月の下に年。日: 「12/1」、最初の区間と年の変わる区間の下に年
 */
export function calendarAxisLabel(at: string, unit: 'day' | 'month', first: boolean, locale: DateLocale = 'ja'): AxisLabel {
  const date = at.length === 7 ? `${at}-01` : at.slice(0, 10);
  if (!isCalendarDate(date)) return { label: at, title: at };
  const newYear = unit === 'month' ? date.slice(5, 7) === '01' : date.slice(5) === '01-01';
  const year = first || newYear ? ofDate('year', date, locale) : undefined;
  return unit === 'month' ? { label: ofDate('monthShort', date, locale), sub: year, title: ofDate('monthFull', date, locale) } : { label: ofDate('dayNumeric', date, locale), sub: year, title: ofDate('dayFull', date, locale) };
}

/** 月（YYYY-MM）の見出し（「2026年12月」） */
export const formatMonthTitle = (month: string, locale: DateLocale = 'ja'): string => ofDate('monthFull', `${month.slice(0, 7)}-01`, locale);

/** 月（YYYY-MM）の短い名前（「12月」） */
export const formatMonthName = (month: string, locale: DateLocale = 'ja'): string => ofDate('monthShort', `${month.slice(0, 7)}-01`, locale);

/** 年（「2026年」） */
export const formatYear = (year: number, locale: DateLocale = 'ja'): string => ofDate('year', `${String(year).padStart(4, '0')}-01-01`, locale);

/** 年の範囲（「2016年 〜 2027年」） */
export const formatYearRange = (from: number, to: number, locale: DateLocale = 'ja'): string => `${formatYear(from, locale)}${PERIOD_SEPARATOR}${formatYear(to, locale)}`;

// 1970-01-04は日曜
const SUNDAY_MS = 3 * DAY_MS;

/** 曜日の名前（0が日曜。短い「日」「月」、long で「日曜日」） */
export const weekdayName = (weekday: Weekday, locale: DateLocale = 'ja', width: 'short' | 'long' = 'short'): string => formatterOf(width === 'long' ? 'weekdayLong' : 'weekday', locale, 'UTC').format(SUNDAY_MS + weekday * DAY_MS);

const SPAN_SEPARATOR = '〜';

/** 両端を含む期間の短い表示（「2026/12/1〜12/31」、同じ年の終わりは年を省く。同じ日は1つ、端のない期間は片側だけ、期間なしは空） */
export function formatDateSpan(from: string, to: string, locale: DateLocale = 'ja'): string {
  const day = (d: string) => ofDate('dayShort', d, locale);
  if (!from && !to) return '';
  if (!to) return `${day(from)}${SPAN_SEPARATOR}`;
  if (!from) return `${SPAN_SEPARATOR}${day(to)}`;
  if (from === to) return day(from);
  const end = from.slice(0, 4) === to.slice(0, 4) ? ofDate('dayNumeric', to, locale) : day(to);
  return `${day(from)}${SPAN_SEPARATOR}${end}`;
}

/** 時刻（HH:MM）の表示（「9:30」。時の0を詰める） */
export const formatClock = (time: string): string => time.replace(/^0(?=\d:)/, '');

/** 時間帯の表示の名前（zone は IANA の名前、name は Intl の名前、offset は UTC との差の「UTC+9」） */
export function timeZoneParts(timeZone: string | undefined, nowMs: number, locale: DateLocale = 'ja'): Readonly<{ zone: string; name: string; offset: string }> {
  const zone = timeZone ?? Temporal.Now.timeZoneId();
  const part = (timeZoneName: 'longGeneric' | 'long' | 'shortOffset') => new Intl.DateTimeFormat(LOCALE_TAGS[locale], { timeZone: zone, timeZoneName }).formatToParts(nowMs).find((p) => p.type === 'timeZoneName')?.value ?? '';
  // 名前のない時間帯（UTC）の longGeneric は「GMT+00:00」のような差だけになる
  const generic = part('longGeneric');
  return { zone, name: generic.startsWith('GMT') ? part('long') : generic, offset: part('shortOffset').replace('GMT', 'UTC') };
}
