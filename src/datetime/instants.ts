import { Temporal } from 'temporal-polyfill';
import { DAY_MS, epochMsOf, isCalendarDate } from './values.ts';

/* 境界の値（API、契約、保存の値、設定、URL のクエリ）の形と厳密な解釈
   - 日付、月、時刻は ISO の文字（`YYYY-MM-DD`、`YYYY-MM`、`HH:MM`）で受け渡し、計算は Temporal の型で行う
   - 時点は保存の形の文字（Instant）とエポックからのミリ秒。DB、JSON、Worker の間の RPC、postMessage は Temporal のオブジェクトを渡せない
   - Date.parse で日付を解釈しない（時差のない日時の時間帯が実行の環境で変わり、暦にない日付を翌月へ繰り越すため） */

/** 起きた時点の保存の形（`YYYY-MM-DDTHH:MM:SS.sssZ`、UTC、ミリ秒の3桁。Temporal の toString の既定は桁が揺れ、文字の順が時点の順にならない） */
export type Instant = `${number}-${number}-${number}T${string}Z`;

/** 曜日（0が日曜。週の始まりの設定の保存の形。Temporal の dayOfWeek は月曜が1、日曜が7） */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** 曜日の並び（0が日曜） */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const satisfies readonly Weekday[];

export { DEFAULT_TIME_ZONE, DEFAULT_WEEK_START } from './defaults.ts';
export { DAY_MS, epochMsOf, isCalendarDate } from './values.ts';

/** インスタンスの運用（課金、上限、バックアップ、ログ）の時間帯 */
export const UTC_TIME_ZONE = 'UTC' as const satisfies string;


/** 日付の曜日（0が日曜） */
export const weekdayOf = (date: Temporal.PlainDate): Weekday => (date.dayOfWeek % 7) as Weekday;

/** 日付の形の正規表現の文字（JSON Schema の pattern。暦にある日付かは isCalendarDate で確かめる） */
export const CALENDAR_DATE_PATTERN = '^\\d{4}-\\d{2}-\\d{2}$';

/** 月の形の正規表現の文字（フィールドの pattern） */
export const YEAR_MONTH_PATTERN = '^[0-9]{4}-(0[1-9]|1[0-2])$';

const DATE_SHAPE = new RegExp(CALENDAR_DATE_PATTERN);
const YEAR_MONTH_SHAPE = new RegExp(YEAR_MONTH_PATTERN);
const WALL_TIME_SHAPE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const LOCAL_DATE_TIME_SHAPE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;
const INSTANT_SHAPE = /^\d{4}-\d{2}-\d{2}[Tt]([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:[Zz]|[+-]([01]\d|2[0-3]):[0-5]\d)$/;
const STORED_SQLITE_SHAPE = /^(\d{4}-\d{2}-\d{2}) (([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?)$/;

/** Temporal の解釈（解釈できない値は null。Temporal は例外を投げる） */
function orNull<T>(make: () => T): T | null {
  try {
    return make();
  } catch {
    return null;
  }
}


/** 暦の月か（`YYYY-MM`） */
export const isYearMonth = (value: string): boolean => YEAR_MONTH_SHAPE.test(value);

/** 壁時計の時刻か（`HH:MM`、00:00から23:59） */
export const isWallTime = (value: string): boolean => WALL_TIME_SHAPE.test(value);

/** 時間帯を持たない日付と時刻か（`YYYY-MM-DDTHH:MM`。入力の欄の値） */
const isLocalDateTime = (value: string): boolean => LOCAL_DATE_TIME_SHAPE.test(value) && isCalendarDate(value.slice(0, 10));

/** 時間帯の名前か（IANA の名前で、Temporal が解ける名前だけ。Temporal が受け付ける時差の文字 `+09:00` は偽） */
export const isTimeZone = (name: string): boolean => /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(name) && orNull(() => Temporal.Now.instant().toZonedDateTimeISO(name)) !== null;

/** エポックからのミリ秒の時点 */
export const instantOf = (ms: number): Instant => new Date(ms).toISOString() as Instant;


/** 時点（保存の形かエポックからのミリ秒）の時間帯の日時（Temporal の暦と時刻の計算への入口） */
export const zonedOf = (at: Instant | number, timeZone: string): Temporal.ZonedDateTime => Temporal.Instant.fromEpochMilliseconds(typeof at === 'number' ? at : epochMsOf(at)).toZonedDateTimeISO(timeZone);

/**
 * 時点の厳密な解釈（RFC 3339の、時差 `Z` か `±HH:MM` を持つ実在する日時）。UTC の形に直す
 * - 秒と秒の小数は省いてよい（ミリ秒より細かい桁は切り捨て）。時差のない日時と日付だけの文字は null
 */
export const parseInstant = (value: string): Instant | null => (INSTANT_SHAPE.test(value) ? orNull(() => instantOf(Temporal.Instant.from(value).epochMilliseconds)) : null);

/** 時点の文字か（parseInstant で解釈できる） */
export const isInstantText = (value: string): boolean => parseInstant(value) !== null;

/** 日付か日時の文字か（暦の日付、時差つきの日時、時差のない日時。秒と秒の小数は省いてよい） */
const isDateOrDateTimeText = (value: string): boolean => isCalendarDate(value) || isInstantText(value) || isInstantText(`${value}Z`);

/**
 * 保存の値の時点の解釈（parseInstant と、SQLite の `datetime('now')` の形 `YYYY-MM-DD HH:MM:SS` の UTC）
 * - SQLite の形は、バージョンのコピーの JSON に残る旧い保存の値（本番の件数を数えて消す）
 */
export function parseStoredInstant(value: string): Instant | null {
  const m = STORED_SQLITE_SHAPE.exec(value);
  return m ? parseInstant(`${m[1]}T${m[2]}Z`) : parseInstant(value);
}
