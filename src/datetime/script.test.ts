import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import { monthWeeks, weekdayOf } from './index.ts';
import { type ScriptDates, scriptDates } from './script.ts';

/* スクリプトの日付の関数（関数の文字列から組むエンドユーザーの画面の部品が使う） */

const embedded = new Function(`return (${scriptDates.toString()})();`)() as ScriptDates;

describe('scriptDates', () => {
  it('関数の文字列だけで動き、Temporal の暦の計算と同じ値を返すこと', () => {
    for (const [date, days] of [['2026-12-31', 1], ['2028-02-28', 1], ['2026-03-01', -1]] as const) expect(embedded.addDays(date, days)).toBe(Temporal.PlainDate.from(date).add({ days }).toString());
    for (const [month, months] of [['2026-12', 1], ['2026-01', -1], ['2026-06', 13]] as const) expect(embedded.addYearMonths(month, months)).toBe(Temporal.PlainYearMonth.from(month).add({ months }).toString());
    for (const date of ['2026-12-24', '2027-01-03']) expect(embedded.weekdayOf(date)).toBe(weekdayOf(Temporal.PlainDate.from(date)));
    for (const weekStart of [0, 1] as const) expect(embedded.monthWeeks('2026-02', weekStart)).toEqual(monthWeeks(Temporal.PlainYearMonth.from('2026-02'), weekStart).map((week) => week.map((d) => d?.toString() ?? null)));
  });

  it('時点の時間帯の日付と時刻と曜日が、Temporal の時間帯の変換と一致すること', () => {
    const at = '2026-12-24T15:30:00.000Z';
    for (const zone of ['Asia/Tokyo', 'America/New_York']) {
      const zoned = Temporal.Instant.from(at).toZonedDateTimeISO(zone);
      expect(embedded.zonedOf(at, zone)).toEqual({ date: zoned.toPlainDate().toString(), time: zoned.toPlainTime().toString({ smallestUnit: 'minute' }), weekday: weekdayOf(zoned.toPlainDate()) });
    }
  });

  it('時点を ISO 8601の基本形式の UTC にすること', () => {
    expect(embedded.basicUtcOf('2026-12-24T10:00:00.000Z')).toBe('20261224T100000Z');
    expect(embedded.basicUtcOf('2026-12-24T19:00:00+09:00')).toBe('20261224T100000Z');
  });
});
