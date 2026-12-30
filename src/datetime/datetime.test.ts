import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import { createClock, datesOf, epochMsOf, formatDate, formatDateSpan, formatDateTime, formatRelative, instantRangeOf, isCalendarDate, isPeriodKey, isTimeZone, lastDayOfMonths, monthWeeks, parseDateInput, parseDateTimeInput, parseInstant, parseInstantInput, parseSpanInput, parseStoredInstant, parseTimeInput, periodKeyOf, periodKeysOf, periodRange, presetSpan, rangeToSpan, shiftPeriodKey, spanToRange, startOfWeek } from './index.ts';

const SUNDAY_FIRST = { weekStart: 0, fiscalYearStart: 4 } as const;

describe('厳密な解釈', () => {
  it('暦にない日付（2026-13-45、2026-02-30、2025-02-29）は日付にならないこと', () => {
    expect(['2026-13-45', '2026-02-30', '2025-02-29', '2026-1-02', '2026-00-10'].map(isCalendarDate)).toEqual([false, false, false, false, false]);
  });

  it('うるう年の2024-02-29と年末は日付になること', () => {
    expect(['2024-02-29', '2026-12-31', '2000-02-29'].map(isCalendarDate)).toEqual([true, true, true]);
  });

  it('時点は時差つきの実在する日時だけで、UTC の形に直すこと', () => {
    expect(parseInstant('2026-12-01T09:00:00+09:00')).toBe('2026-12-01T00:00:00.000Z');
    expect(parseInstant('2026-12-01T09:00Z')).toBe('2026-12-01T09:00:00.000Z');
    expect(parseInstant('2026-12-01T09:00:00.123456Z')).toBe('2026-12-01T09:00:00.123Z');
    expect(['2026-12-01T09:00:00', '2026-12-01', '2026-02-30T10:00:00Z', '2026-12-01T25:00:00Z', 'Dec 1 2026'].map(parseInstant)).toEqual([null, null, null, null, null]);
  });

  it('保存の値の SQLite の形は UTC の時点として読むこと', () => {
    expect(parseStoredInstant('2026-11-02 02:23:44')).toBe('2026-11-02T02:23:44.000Z');
    expect(parseStoredInstant('2026-11-02T02:23:44.123Z')).toBe('2026-11-02T02:23:44.123Z');
  });

  it('時間帯の名前は IANA の名前だけで、時差の文字は名前にならないこと', () => {
    expect(['Asia/Tokyo', 'America/New_York', 'UTC'].map(isTimeZone)).toEqual([true, true, true]);
    expect(['+09:00', 'Mars/Base', ''].map(isTimeZone)).toEqual([false, false, false]);
  });
});

describe('時計', () => {
  it('日本の0時から9時の時点は、日本の日付ではその日になること', () => {
    const now = () => Date.parse('2026-11-01T15:00:00Z');
    expect(createClock({ timeZone: 'Asia/Tokyo', now }).today()).toBe('2026-11-02');
    expect(createClock({ timeZone: 'UTC', now }).today()).toBe('2026-11-01');
  });

  it('夏時間の始まりの存在しない時刻は進んだ後の時刻にし、終わりの2回ある時刻は早い方にすること', () => {
    const clock = createClock({ timeZone: 'America/New_York' });
    expect(clock.fromLocal('2026-03-08', '02:30')).toBe('2026-03-08T07:30:00.000Z');
    expect(clock.fromLocal('2026-11-01', '01:30')).toBe('2026-11-01T05:30:00.000Z');
    expect(createClock({ timeZone: 'Australia/Lord_Howe' }).fromLocal('2026-10-04', '02:15')).toBe('2026-10-03T15:45:00.000Z');
  });

  it('真夜中に夏時間が始まる時間帯の日の始まりは1時で、その日は23時間であること', () => {
    const clock = createClock({ timeZone: 'America/Santiago' });
    expect(clock.startOfDay('2026-09-06')).toBe('2026-09-06T04:00:00.000Z');
    expect(clock.endOfDay('2026-09-05')).toBe('2026-09-06T04:00:00.000Z');
    expect(epochMsOf(clock.endOfDay('2026-09-06')) - epochMsOf(clock.startOfDay('2026-09-06'))).toBe(23 * 3_600_000);
  });

  it('時計は時間帯の日付、時刻、日の始まりと終わりを返すこと', () => {
    const clock = createClock({ timeZone: 'Asia/Tokyo', now: () => Date.parse('2026-11-01T15:00:00Z') });
    expect(clock.nowIso()).toBe('2026-11-01T15:00:00.000Z');
    expect(clock.dateOf('2026-11-01T15:30:00.000Z')).toBe('2026-11-02');
    expect(clock.dateOf('2026-11-04')).toBe('2026-11-04');
    expect(clock.timeOf('2026-11-01T22:00:00.000Z')).toBe('07:00');
    expect(clock.fromLocal('2026-11-04', '07:00')).toBe('2026-11-03T22:00:00.000Z');
    expect(clock.endOfDay('2026-10-16')).toBe('2026-10-16T15:00:00.000Z');
    expect(clock.storedInstant('2026-11-04')).toBe('2026-11-03T15:00:00.000Z');
    expect(clock.weekStart).toBe(0);
  });

  it('時計の時点の解釈は、時差のない日時と日付だけの値を受け付けないこと', () => {
    const clock = createClock({ timeZone: 'Asia/Tokyo' });
    expect(clock.toDateTime('2026-12-01T09:00:00')).toBeNull();
    expect(clock.toDateTime('2026-12-01')).toBeNull();
    expect(clock.toDateTime('2026-12-01T09:00:00+09:00')).toBe('2026-12-01T00:00:00.000Z');
  });
});

describe('暦の規則', () => {
  const date = (text: string) => Temporal.PlainDate.from(text);
  const texts = (dates: readonly (Temporal.PlainDate | null)[] | undefined) => dates?.map((d) => d?.toString() ?? null);

  it('月の単位の期間の最終日は応当日の前日で、応当日がなければ月の末日であること', () => {
    expect(lastDayOfMonths(date('2026-01-15'), 1).toString()).toBe('2026-02-14');
    expect(lastDayOfMonths(date('2026-01-31'), 1).toString()).toBe('2026-02-28');
    expect(lastDayOfMonths(date('2026-11-01'), 3).toString()).toBe('2027-01-31');
  });

  it('週の始まりを日曜にした月の格子は日曜から並ぶこと', () => {
    expect(texts(monthWeeks(Temporal.PlainYearMonth.from('2026-12'), 0)[0])).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(startOfWeek(date('2026-12-23'), 0).toString()).toBe('2026-12-20');
    expect(startOfWeek(date('2026-12-23'), 1).toString()).toBe('2026-12-21');
  });
});

describe('期間と区切り', () => {
  it('両端を含む期間と終わりを含まない期間を往復できること', () => {
    const span = { from: '2026-12-01', to: '2026-12-31' } as const;
    expect(spanToRange(span)).toEqual({ from: '2026-12-01', to: '2027-01-01' });
    expect(rangeToSpan(spanToRange(span))).toEqual(span);
    expect(datesOf({ from: '2026-02-27', to: '2026-03-02' })).toEqual(['2026-02-27', '2026-02-28', '2026-03-01']);
  });

  it('日付の期間の時点の期間は、時間帯の日の始まりから始まりまでであること', () => {
    expect(instantRangeOf({ from: '2026-12-01', to: '2026-12-02' }, 'Asia/Tokyo')).toEqual({ from: '2026-11-30T15:00:00.000Z', to: '2026-12-01T15:00:00.000Z' });
  });

  it('週の区切りのキーは設定の週の始まりの日付であること', () => {
    expect(periodKeyOf('week', '2026-12-23', SUNDAY_FIRST)).toBe('2026-12-20');
    expect(isPeriodKey('week', '2026-12-20', SUNDAY_FIRST)).toBe(true);
    expect(isPeriodKey('week', '2026-12-21', SUNDAY_FIRST)).toBe(false);
    expect(periodRange('week', '2026-12-20', SUNDAY_FIRST)).toEqual({ from: '2026-12-20', to: '2026-12-27' });
  });

  it('四半期と年度は会計年度の開始の月で区切ること', () => {
    expect(periodKeyOf('quarter', '2027-02-10', SUNDAY_FIRST)).toBe('2026-Q4');
    expect(periodRange('quarter', '2026-Q4', SUNDAY_FIRST)).toEqual({ from: '2027-01-01', to: '2027-04-01' });
    expect(periodRange('fiscal_year', '2026', SUNDAY_FIRST)).toEqual({ from: '2026-04-01', to: '2027-04-01' });
    expect(shiftPeriodKey('quarter', '2026-Q4', 1)).toBe('2027-Q1');
  });

  it('月の区切りの並びは1月31日から始まっても2月を飛ばさないこと', () => {
    expect(periodKeysOf('month', { from: '2026-01-31', to: '2026-04-01' }, SUNDAY_FIRST)).toEqual(['2026-01', '2026-02', '2026-03']);
  });

  it('今週の候補は週の始まりの設定に従うこと', () => {
    expect(presetSpan('thisWeek', '2026-12-23', 0)).toEqual({ from: '2026-12-20', to: '2026-12-26' });
    expect(presetSpan('thisWeek', '2026-12-23', 1)).toEqual({ from: '2026-12-21', to: '2026-12-27' });
    expect(presetSpan('lastMonth', '2026-03-31', 0)).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });
});

describe('入力の解釈', () => {
  it('表計算のソフトウェアの日付の形と全角の数字を読み、暦にない日付を落とすこと', () => {
    expect(['2026/12/1', '2026-12-01', '2026年12月1日', '２０２６／１２／０１', '20261201', '2026/12/01(火)', '12/1'].map((t) => parseDateInput(t, '2026-06-01'))).toEqual(Array(7).fill('2026-12-01'));
    expect(parseDateInput('2026/02/30', '2026-06-01')).toBeNull();
  });

  it('時刻と日時の入力を読むこと', () => {
    expect(['9:30', '9時30分', '930', '09:30:00'].map(parseTimeInput)).toEqual(['09:30', '09:30', '09:30', '09:30']);
    expect(parseTimeInput('25:00')).toBeNull();
    expect(parseDateTimeInput('2026/12/25 9:30', '2026-01-01')).toBe('2026-12-25T09:30');
    expect(parseDateTimeInput('2026-12-25T09:30:00.000', '2026-01-01')).toBe('2026-12-25T09:30');
  });

  it('時差のない日時はプロジェクトの時間帯の時点にし、時差つきの日時はそのままにすること', () => {
    expect(parseInstantInput('2026/12/01 09:00', 'Asia/Tokyo', '2026-01-01')).toBe('2026-12-01T00:00:00.000Z');
    expect(parseInstantInput('2026-12-01T09:00:00Z', 'Asia/Tokyo', '2026-01-01')).toBe('2026-12-01T09:00:00.000Z');
    expect(parseInstantInput('2026-12-01', 'Asia/Tokyo', '2026-01-01')).toBe('2026-11-30T15:00:00.000Z');
    expect(parseInstantInput('2026-02-30 09:00', 'Asia/Tokyo', '2026-01-01')).toBeNull();
  });

  it('期間の入力は終わりの年を省くと開始の年にし、逆の期間を入れ替えること', () => {
    expect(parseSpanInput('2026/12/1〜12/31', '2026-01-01')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(parseSpanInput('2026/12/31〜2026/12/1', '2026-01-01')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(parseSpanInput('2026/12/1〜', '2026-01-01')).toEqual({ from: '2026-12-01', to: '' });
  });
});

describe('書式', () => {
  const options = { timeZone: 'Asia/Tokyo' } as const;

  it('日時と日付の表示を、表示の値の形からインポートの入力の解釈で同じ値に戻せること', () => {
    const at = '2026-12-01T00:00:00.000Z';
    expect(formatDateTime(at, options)).toBe('2026/12/01 09:00');
    expect(parseInstantInput(formatDateTime(at, options), 'Asia/Tokyo', '2026-01-01')).toBe(at);
    expect(formatDate('2026-12-01')).toBe('2026/12/01');
    expect(parseDateInput(formatDate('2026-12-01'), '2026-01-01')).toBe('2026-12-01');
  });

  it('暦にない保存済みの日付は繰り越さず、解釈できない値として表示すること', () => {
    expect(formatDate('2026-02-30')).toBe('—');
    expect(formatDateTime('')).toBe('—');
  });

  it('相対の表示は分、時間、昨日、日前の順で、7日より前は日時の形であること', () => {
    const now = Date.parse('2026-12-10T03:00:00Z');
    expect(formatRelative('2026-12-10T02:50:00Z', now, options)).toBe('10分前');
    expect(formatRelative('2026-12-09T03:00:00Z', now, options)).toBe('昨日 12:00');
    expect(formatRelative('2026-12-01T03:00:00Z', now, options)).toBe('2026/12/01 12:00');
  });

  it('期間の短い表示は同じ年の終わりの年を省くこと', () => {
    expect(formatDateSpan('2026-12-01', '2026-12-31')).toBe('2026/12/1〜12/31');
    expect(formatDateSpan('2026-12-01', '2027-01-05')).toBe('2026/12/1〜2027/1/5');
  });
});
