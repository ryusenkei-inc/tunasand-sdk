/**
 * 関数の文字列から組むスクリプト（エンドユーザーの画面の部品）の日付の関数
 * - スクリプトは関数の文字列を埋め込むため、関数の外の値を参照しない。規則はモジュールのほかの関数と同じ（テストで突き合わせる）
 * - 日付は `YYYY-MM-DD`、月は `YYYY-MM`、時点は ISO 8601の UTC の文字、時刻は `HH:MM`、曜日は0が日曜
 */
export function scriptDates() {
  const DAY_MS = 86_400_000;
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  const msOfDate = (date: string) => Date.parse(`${date}T00:00:00Z`);
  const instantOf = (ms: number): string => new Date(ms).toISOString();
  const epochMsOf = (instant: string): number => Date.parse(instant);
  const addDays = (date: string, days: number): string => instantOf(msOfDate(date) + days * DAY_MS).slice(0, 10);
  const weekdayOf = (date: string): number => new Date(msOfDate(date)).getUTCDay();
  const addYearMonths = (month: string, months: number): string => {
    const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + months;
    return `${pad(Math.floor(index / 12), 4)}-${pad((index % 12) + 1)}`;
  };
  const daysInMonth = (month: string): number => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  /** 月の格子: 週の始まりからの7日の並び。月の外の日は null */
  const monthWeeks = (month: string, weekStart: number): (string | null)[][] => {
    const first = `${month.slice(0, 7)}-01`;
    const cells: (string | null)[] = [...Array<null>((weekdayOf(first) - weekStart + 7) % 7).fill(null), ...Array.from({ length: daysInMonth(month) }, (_, i) => addDays(first, i))];
    while (cells.length % 7) cells.push(null);
    return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, (i + 1) * 7));
  };
  /** 時点の時間帯の日付、時刻、曜日 */
  const zonedOf = (at: string | number, timeZone: string): { date: string; time: string; weekday: number } => {
    const p: Record<string, string> = {};
    const format = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    for (const part of format.formatToParts(typeof at === 'number' ? at : epochMsOf(at))) p[part.type] = part.value;
    return { date: `${pad(Number(p.year), 4)}-${pad(Number(p.month))}-${pad(Number(p.day))}`, time: `${p.hour}:${p.minute}`, weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday ?? '') };
  };
  /** 時点の ISO 8601の基本形式の UTC（`20261224T010000Z`。iCalendar と Google カレンダーの日時） */
  const basicUtcOf = (instant: string): string => instantOf(epochMsOf(instant)).replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const systemTimeZone = (): string => new Intl.DateTimeFormat().resolvedOptions().timeZone;
  return { DAY_MS, addDays, addYearMonths, basicUtcOf, epochMsOf, instantOf, monthWeeks, systemTimeZone, weekdayOf, zonedOf };
}

/** スクリプトの日付の関数 */
export type ScriptDates = ReturnType<typeof scriptDates>;
