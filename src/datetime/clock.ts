import { Temporal } from 'temporal-polyfill';
import { DEFAULT_WEEK_START, type Instant, instantOf, isCalendarDate, parseInstant, parseStoredInstant, type Weekday, zonedOf } from './instants.ts';

/* 時計: 今の時点と、時間帯と週の始まりを持つ変換（サーバーの操作は実行者の時計、画面は表示の時計）
   日付と時刻は ISO の文字（`YYYY-MM-DD`、`HH:MM`）で返す（保存の値と比べ、そのまま保存する） */

/** 時間帯を固定した時計 */
export type Clock = Readonly<{
  /** 時間帯（IANA の名前） */
  timeZone: string;
  /** 週の始まり */
  weekStart: Weekday;
  /** 今の時点 */
  nowIso: () => Instant;
  /** 時間帯の日付と時刻（HH:MM、省略は0時）の時点（存在しない時刻は進んだ後、2回ある時刻は早い方。Temporal の compatible） */
  fromLocal: (date: string, time?: string) => Instant;
  /** API と入力の検査の値の時点（厳密な解釈。時差のない日時、日付だけの値、解釈できない値は null。保存の値は parseStoredInstant） */
  toDateTime: (value: string) => Instant | null;
  /** 保存の値の時点（日付だけの値は時間帯の0時、SQLite の旧い形は UTC。解釈できない値は null） */
  storedInstant: (value: string) => Instant | null;
  /** 時点の時間帯の日付（日付だけの値はそのまま） */
  dateOf: (value: string) => string;
  /** 時点の時間帯の時刻（HH:MM） */
  timeOf: (value: string) => string;
  /** 時間帯の日の始まりの時点（その日の最初の時点） */
  startOfDay: (date: string) => Instant;
  /** 時間帯の日の終わりの時点（翌日の始まり。終わりを含まない） */
  endOfDay: (date: string) => Instant;
  /** 時間帯の今日（nowMs は今のミリ秒） */
  today: (nowMs?: number) => string;
}>;

/** 時計の設定（now は今のミリ秒で、テストが固定する） */
export type ClockSettings = Readonly<{ timeZone: string; weekStart?: Weekday | undefined; now?: (() => number) | undefined }>;

const instantOfZoned = (at: Temporal.ZonedDateTime): Instant => instantOf(at.epochMilliseconds);

/** 時計を作成 */
// now の既定は呼ぶたびに Date.now を引く（テストが後から Date を差し替える）
export function createClock({ timeZone, weekStart = DEFAULT_WEEK_START, now = () => Date.now() }: ClockSettings): Clock {
  const zonedOfValue = (value: string) => {
    const at = parseStoredInstant(value);
    if (!at) throw new RangeError('invalid_instant');
    return zonedOf(at, timeZone);
  };
  const startOfDay = (date: string) => instantOfZoned(Temporal.PlainDate.from(date).toZonedDateTime(timeZone));
  return {
    timeZone,
    weekStart,
    nowIso: () => instantOf(now()),
    fromLocal: (date, time = '00:00') => instantOfZoned(Temporal.PlainDate.from(date).toZonedDateTime({ timeZone, plainTime: Temporal.PlainTime.from(time) })),
    toDateTime: parseInstant,
    storedInstant: (value) => (isCalendarDate(value) ? startOfDay(value) : parseStoredInstant(value)),
    dateOf: (value) => (isCalendarDate(value) ? value : zonedOfValue(value).toPlainDate().toString()),
    timeOf: (value) => zonedOfValue(value).toPlainTime().toString({ smallestUnit: 'minute' }),
    startOfDay,
    endOfDay: (date) => startOfDay(Temporal.PlainDate.from(date).add({ days: 1 }).toString()),
    today: (nowMs = now()) => zonedOf(nowMs, timeZone).toPlainDate().toString(),
  };
}
