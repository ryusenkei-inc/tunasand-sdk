import { z } from 'zod';
import type * as Gen from '../gen/workspace/types.gen.ts';
import type { IndicatorValue } from '../app/server/types.ts';
import { Temporal } from 'temporal-polyfill';
import type { Immutable } from '../internal/immutable.ts';
import { plainDateOf } from '../internal/temporal.ts';

/** 項目の参照（key か内部の id） */
const FIELD_REF_PATTERN = /^(?:[a-z][a-z0-9_]{0,63}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

const CALENDAR_DATE = z.string().refine((v): boolean => plainDateOf(v) !== null, { message: 'calendar_date' });

/* カスタムレポート（集計表）の定義と、集計の読み取りの形
   - 定義は分析のアプリのコレクション report のレコードが持つ。コアは集計の読み取り（POST /v0/records:summarize）だけを持つ
   - 比率（ratio）と値の表示（show）は結果の表の上で計算し、集計の読み取りに渡さない
   - コレクションはコレクションの ID、項目は項目の内部の id（key も受け付ける）、アクティビティはアクティビティの ID */

/** カスタムレポートとして保存するダイアログに渡す値（label は名前の欄の最初の値） */
export type SaveReportInput = Readonly<{ label: string; definition: ReportDefinition }>;

/** 定義と集計の上限（conditionValuesMax は1つの値の数え方に当てる条件の値の合計で、DB の1文の引数の上限に収める） */
export const REPORT_LIMITS = {
  valuesMax: 6,
  rowsMax: 2,
  columnsMax: 1,
  conditionsMax: 10,
  valuesPerConditionMax: 20,
  conditionValuesMax: 40,
  rowGroupsMax: 200,
  columnGroupsMax: 50,
  bucketsMax: 100,
  dayBucketDaysMax: 92,
  lastMax: 60,
  labelMax: 80,
  suffixMax: 8,
} as const satisfies Readonly<Record<string, number>>;

/** 期間の区切り（week は月曜から） */
export type ReportBucket = Immutable<Gen.ReportBucket>;
export const REPORT_BUCKETS = ['day', 'week', 'month', 'quarter', 'year'] as const satisfies readonly ReportBucket[];

/** 最初に開く表示（bar は足し合わせられる値なら積み上げ、そうでなければ並べる。trend は折れ線） */
export type ReportChart = Immutable<Gen.ReportChart>;
export const REPORT_CHARTS = ['table', 'bar', 'trend', 'donut'] as const satisfies readonly ReportChart[];

/** 値の表示（diff_previous、ratio_previous、cumulative は期間の軸の並びの上だけ） */
export const REPORT_SHOWS = ['value', 'share_total', 'share_row', 'share_column', 'diff_previous', 'ratio_previous', 'cumulative'] as const;
export type ReportShow = (typeof REPORT_SHOWS)[number];
/** 期間の軸の並びの上だけで計算する表示 */
export const REPORT_PERIOD_SHOWS: ReadonlySet<ReportShow> = new Set(['diff_previous', 'ratio_previous', 'cumulative']);

/** 条件の比べ方（between は values の [下限, 上限] で両端を含む） */
export type ReportConditionOp = Immutable<Gen.ReportConditionOp>;
export const REPORT_CONDITION_OPS = ['in', 'not_in', 'filled', 'empty', 'between'] as const satisfies readonly ReportConditionOp[];

/** 人の別のコレクションのレコードの選び方（作成の日時の最初か最新） */
export type ReportPick = Immutable<Gen.ReportPick>;
export const REPORT_PICKS = ['first', 'latest'] as const satisfies readonly ReportPick[];

/** 項目の値をまとめる集計 */
export const REPORT_AGGREGATES = ['sum', 'avg', 'min', 'max'] as const;
export type ReportAggregate = (typeof REPORT_AGGREGATES)[number];

/** 相対の期間の単位 */
export type ReportPeriodUnit = Immutable<Gen.ReportPeriodUnit>;
export const REPORT_PERIOD_UNITS = ['month', 'quarter', 'year'] as const satisfies readonly ReportPeriodUnit[];

/** 期間に置く日時のうち、レコードの作成と更新の日時 */
export const REPORT_SYSTEM_TIMES = ['_created_at', '_updated_at'] as const;

/** 数えるコレクションのレコード（指標の records と共通。at は期間に当てる日付か日時の項目、F は項目の参照の形） */
export type CountedRecords<F = string> = Readonly<{ collection: string; at: F }>;

/** 数えるアクティビティ（指標の activity と共通。日時はアクティビティの日時） */
export type CountedActivity = Immutable<Gen.CountedActivity>;

/** 人の別のコレクションのレコード */
export type ReportPerson = Immutable<Gen.ReportPerson>;

/** 条件（through は元の参照の項目で、1回たどった先の項目に当てる。person は人の別のコレクションの項目に当てる） */
export type ReportCondition = Immutable<Gen.ReportCondition>;

/** 値の元 */
export type ReportSource = Immutable<Gen.ReportSource>;

/** 数え方（people は元の行のエンドユーザーの重複なしの数） */
export type ReportMeasure = Immutable<Gen.ReportMeasure>;

/** 量の単位（yen は円の書式、suffix は値の後に付ける「kg」などの単位） */
export type ReportAmountUnit = 'yen' | Readonly<{ suffix: string }>;

/** 数える値（unit は合計、平均、最小、最大の単位で、件数と人数には付けない） */
export type ReportMeasuredValue = Immutable<Gen.ReportMeasuredValue>;

/** 比率の値（同じ定義の2つの数える値の比。percent は百分率） */
export type ReportRatioValue = Immutable<Gen.ReportRatioValue>;

export type ReportValue = Immutable<Gen.ReportValue>;

/** 軸（field の through は元の参照の項目で1回だけたどる。person は人の別のコレクションのレコードの項目） */
export type ReportAxis =
  | Readonly<{ kind: 'period'; bucket: ReportBucket }>
  | Readonly<{ kind: 'field'; field: string; through?: string }>
  | Readonly<{ kind: 'person'; collection: string; field: string; pick: ReportPick }>;

/** 期間（relative は直近の last 単位で、current は今の単位を含むか。fixed の from と to は日付で、to は含まない） */
export type ReportPeriod = Immutable<Gen.ReportPeriod>;

/** カスタムレポートの定義（分析のアプリのコレクション report のレコードの definition。chartValue はグラフに描く値の key） */
export type ReportDefinition = Immutable<Gen.ReportDefinition>;

export const isRatioValue = (v: ReportValue): v is ReportRatioValue => 'ratio' in v;
export const isActivitySource = (s: ReportSource): s is CountedActivity => 'activity' in s;

/** 数え方の集計と項目（count と people は null） */
export function measureAggregateOf(measure: ReportMeasure): Readonly<{ aggregate: ReportAggregate; field: string }> | null {
  if (typeof measure === 'string') return null;
  const aggregate = REPORT_AGGREGATES.find((a) => measure[a] !== undefined);
  return aggregate ? { aggregate, field: measure[aggregate]! } : null;
}

/* 形 */

const KEY = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);
const FIELD = z.string().regex(FIELD_REF_PATTERN);
const ID = z.string().min(1).max(64);
const ACTIVITY = z.string().min(1).max(200);
const LABEL = z.string().trim().min(1).max(REPORT_LIMITS.labelMax);
const DATE = CALENDAR_DATE;

const PERSON = z.strictObject({ collection: ID.describe('Collection ID with exactly one end user field'), pick: z.enum(REPORT_PICKS).describe('The first or the latest record of each end user') });
const CONDITION = z
  .strictObject({
    field: FIELD.describe('ID or key of the field'),
    through: FIELD.optional().describe('ID or key of a reference field of the source; the condition applies to the field of the referenced record'),
    person: PERSON.optional().describe('The condition applies to the field of a record of the end user in another collection'),
    op: z.enum(REPORT_CONDITION_OPS).describe('in and not_in take values, between takes [from, to] inclusive, filled and empty take none'),
    values: z.array(z.string().min(1).max(256)).min(1).max(REPORT_LIMITS.valuesPerConditionMax).optional(),
  })
  .refine((c) => !(c.through && c.person), { path: ['person'] })
  .refine((c) => (c.op === 'filled' || c.op === 'empty' ? c.values === undefined : c.op === 'between' ? c.values?.length === 2 : c.values !== undefined), { path: ['values'] });
const CONDITIONS = z.array(CONDITION).max(REPORT_LIMITS.conditionsMax);
const SOURCE = z.union([
  z.strictObject({ collection: ID.describe('Collection ID'), at: z.union([FIELD, z.enum(REPORT_SYSTEM_TIMES)]).describe('ID or key of the date or datetime field, or _created_at or _updated_at, that places a record in the period'), where: CONDITIONS.optional() }),
  z.strictObject({ activity: ACTIVITY.describe('Activity ID; the activity date places a record in the period') }),
]);
const MEASURE = z.union([z.enum(['count', 'people']), ...REPORT_AGGREGATES.map((a) => z.strictObject({ [a]: FIELD }))] as unknown as [z.ZodType<'count' | 'people'>, ...z.ZodType<ReportMeasure>[]]);
const AXIS = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('period'), bucket: z.enum(REPORT_BUCKETS) }),
  z.strictObject({ kind: z.literal('field'), field: FIELD.describe('ID or key of the field of the source'), through: FIELD.optional().describe('ID or key of a reference field of the source; groups by the field of the referenced record') }),
  z.strictObject({ kind: z.literal('person'), collection: ID.describe('Collection ID with exactly one end user field'), field: FIELD.describe('ID or key of the field'), pick: z.enum(REPORT_PICKS) }),
]);
const SHOW = z.enum(REPORT_SHOWS).optional();

const AMOUNT_UNIT = z.union([z.literal('yen'), z.strictObject({ suffix: z.string().trim().min(1).max(REPORT_LIMITS.suffixMax) })]);

/** 数える値の形 */
const REPORT_MEASURED_VALUE = z.strictObject({ key: KEY, label: LABEL, source: SOURCE, measure: MEASURE, unit: AMOUNT_UNIT.optional().describe('Unit of sum, avg, min and max; yen formats as Japanese yen'), show: SHOW }) satisfies z.ZodType<ReportMeasuredValue>;
const RATIO_VALUE = z.strictObject({ key: KEY, label: LABEL, ratio: z.tuple([KEY, KEY]), unit: z.union([z.literal('percent'), AMOUNT_UNIT]), show: SHOW }) satisfies z.ZodType<ReportRatioValue>;
const PERIOD = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('relative'), last: z.int().min(1).max(REPORT_LIMITS.lastMax), unit: z.enum(REPORT_PERIOD_UNITS), current: z.boolean() }),
  z.strictObject({ kind: z.literal('fixed'), from: DATE, to: DATE }),
]);

/** 定義の形 */
export const REPORT_DEFINITION = z.strictObject({
  values: z.array(z.union([RATIO_VALUE, REPORT_MEASURED_VALUE])).min(1).max(REPORT_LIMITS.valuesMax),
  rows: z.array(AXIS).min(1).max(REPORT_LIMITS.rowsMax),
  columns: z.array(AXIS).max(REPORT_LIMITS.columnsMax),
  filters: CONDITIONS,
  period: PERIOD,
  chart: z.enum(REPORT_CHARTS),
  chartValue: KEY.describe('Key of the value drawn in the chart'),
}) satisfies z.ZodType<ReportDefinition>;

/* 期間 */

/** 週の始まり（0が日曜。プロジェクトの一般の設定の week_start） */
type Weekday = Gen.GetGeneralSettingsResponses[200]['week_start'];
const SUNDAY: Weekday = 0;

const MONTHS_OF = { month: 1, quarter: 3, year: 12 } as const satisfies Record<ReportPeriodUnit, number>;
const rangeOf = (from: Temporal.PlainDate, length: Temporal.DurationLike) => ({ from: from.toString(), to: from.add(length).toString() });
/** 日付を含む区切り（週は weekStart から、四半期と年は1月から） */
function bucketRangeOf(date: string, bucket: ReportBucket, weekStart: Weekday): Readonly<{ from: string; to: string }> {
  const day = Temporal.PlainDate.from(date);
  if (bucket === 'day') return rangeOf(day, { days: 1 });
  if (bucket === 'week') return rangeOf(day.subtract({ days: (day.dayOfWeek - weekStart + 7) % 7 }), { weeks: 1 });
  const months = MONTHS_OF[bucket];
  return rangeOf(day.with({ month: day.month - ((day.month - 1) % months), day: 1 }), { months });
}

/** 日付を含む区切りの最初の日（週は weekStart から） */
export const bucketStartOf = (date: string, bucket: ReportBucket, weekStart: Weekday): string => bucketRangeOf(date, bucket, weekStart).from;

/** 区切りの次の区切りの最初の日（start は区切りの最初の日） */
export const nextBucketOf = (start: string, bucket: ReportBucket, weekStart: Weekday): string => bucketRangeOf(start, bucket, weekStart).to;

/** 期間の区切りの最初の日の並び（from を含む区切りから to の前まで。上限を超えると null） */
export function bucketStartsOf(range: Readonly<{ from: string; to: string }>, bucket: ReportBucket, weekStart: Weekday): readonly string[] | null {
  const out: string[] = [];
  for (let at = bucketStartOf(range.from, bucket, weekStart); at < range.to; at = nextBucketOf(at, bucket, weekStart)) {
    if (out.length === REPORT_LIMITS.bucketsMax) return null;
    out.push(at);
  }
  return out;
}

/** 期間の日付の組（today はプロジェクトのタイムゾーンの今日。to は含まない） */
export function reportRangeOf(period: ReportPeriod, today: string): Readonly<{ from: string; to: string }> {
  if (period.kind === 'fixed') return { from: period.from, to: period.to };
  const current = bucketRangeOf(today, period.unit, SUNDAY);
  const to = period.current ? current.to : current.from;
  return { from: Temporal.PlainDate.from(to).toPlainYearMonth().subtract({ months: period.last * MONTHS_OF[period.unit] }).toPlainDate({ day: 1 }).toString(), to };
}

/** 期間の軸（列が期間ならその軸、列がなく行が1つの期間ならその軸） */
export function periodAxisOf(d: Pick<ReportDefinition, 'rows' | 'columns'>): Readonly<{ on: 'rows' | 'columns'; bucket: ReportBucket }> | null {
  const column = d.columns[0];
  if (column?.kind === 'period') return { on: 'columns', bucket: column.bucket };
  const row = d.rows[0];
  return d.columns.length === 0 && d.rows.length === 1 && row?.kind === 'period' ? { on: 'rows', bucket: row.bucket } : null;
}

/** 期間と区切りの誤り（期間の向き、区切りの数、日の区切りの日数） */
export function rangeProblemOf(range: Readonly<{ from: string; to: string }>, axes: readonly ReportAxis[], weekStart: Weekday): ReportProblemCode | null {
  if (range.from >= range.to) return 'period_order';
  for (const a of axes) {
    if (a.kind !== 'period') continue;
    if (a.bucket === 'day' && Temporal.PlainDate.from(range.from).until(range.to).days > REPORT_LIMITS.dayBucketDaysMax) return 'day_range';
    if (!bucketStartsOf(range, a.bucket, weekStart)) return 'period_buckets';
  }
  return null;
}

/* チェック */

/**
 * 定義の誤りの種類
 * - invalid: 形が違う、key_duplicate: 値の key の重なり、ratio_target: 比率の指す値がないか比率
 * - axis_duplicate: 同じ軸を2回置いた、period_axis: 期間の軸が2つ以上
 * - source_field: 元の項目の軸と絞り込みを、元が同じコレクションでない値の組で使った（人の属性と期間だけを使える）
 * - show_period: 期間の軸の並びの上だけの表示を、期間の軸のない定義で使った
 * - period_order: 期間の向き、period_buckets: 区切りの数（REPORT_LIMITS.bucketsMax）
 * - day_range: 日の区切りの日数（REPORT_LIMITS.dayBucketDaysMax）
 */
export const REPORT_PROBLEM_CODES = ['invalid', 'key_duplicate', 'ratio_target', 'axis_duplicate', 'period_axis', 'source_field', 'show_period', 'period_order', 'period_buckets', 'day_range', 'chart_value', 'value_unit'] as const;
export type ReportProblemCode = (typeof REPORT_PROBLEM_CODES)[number];

/** 定義の誤り（path は定義の中の位置で、values.2.ratio など） */
export type ReportProblem = Readonly<{ path: string; code: ReportProblemCode }>;

const axisKey = (a: ReportAxis) => JSON.stringify(a.kind === 'period' ? ['period'] : a);

/** 元が同じコレクションか（アクティビティの元は、コアがアクティビティのコレクションに解いて確かめる） */
export function sharedCollectionOf(values: readonly ReportValue[]): string | null | 'mixed' {
  const sources = values.filter((v): v is ReportMeasuredValue => !isRatioValue(v)).map((v) => v.source);
  const collections = new Set(sources.map((s) => (isActivitySource(s) ? null : s.collection)));
  if (collections.size !== 1) return 'mixed';
  return [...collections][0] ?? null;
}

/**
 * 定義の誤り（画面、API、MCP の保存で同じ規則。today があれば相対の期間の区切りも確かめる。週の区切りの数は weekStart で数える）
 * - コレクションと項目があるか、読めるか、軸に使える種類かは、集計の読み取りが値ごとと軸ごとに返す（消えた項目の定義も保存は残す）
 */
export function reportProblems(value: unknown, today?: string, weekStart: Weekday = SUNDAY): ReportProblem[] {
  const parsed = REPORT_DEFINITION.safeParse(value);
  if (!parsed.success) return parsed.error.issues.slice(0, 1).map((i) => ({ path: i.path.join('.'), code: 'invalid' }));
  const d = parsed.data as ReportDefinition;
  const problems: ReportProblem[] = [];
  const keys = new Map<string, ReportValue>();
  d.values.forEach((v, i) => {
    if (keys.has(v.key)) problems.push({ path: `values.${i}.key`, code: 'key_duplicate' });
    keys.set(v.key, v);
  });
  d.values.forEach((v, i) => {
    if (!isRatioValue(v)) return;
    const target = (k: string) => keys.get(k);
    if (v.ratio.some((k) => k === v.key || !target(k) || isRatioValue(target(k)!))) problems.push({ path: `values.${i}.ratio`, code: 'ratio_target' });
  });
  if (!keys.has(d.chartValue)) problems.push({ path: 'chartValue', code: 'chart_value' });
  d.values.forEach((v, i) => void (!isRatioValue(v) && v.unit && typeof v.measure === 'string' && problems.push({ path: `values.${i}.unit`, code: 'value_unit' })));
  const axes = [...d.rows.map((a, i) => [`rows.${i}`, a] as const), ...d.columns.map((a, i) => [`columns.${i}`, a] as const)];
  const seen = new Set<string>();
  for (const [path, a] of axes) {
    if (seen.has(axisKey(a))) problems.push({ path, code: a.kind === 'period' ? 'period_axis' : 'axis_duplicate' });
    seen.add(axisKey(a));
  }
  if (sharedCollectionOf(d.values) === 'mixed') {
    for (const [path, a] of axes) if (a.kind === 'field') problems.push({ path, code: 'source_field' });
    d.filters.forEach((f, i) => void (!f.person && problems.push({ path: `filters.${i}`, code: 'source_field' })));
  }
  if (!periodAxisOf(d)) d.values.forEach((v, i) => void (v.show && REPORT_PERIOD_SHOWS.has(v.show) && problems.push({ path: `values.${i}.show`, code: 'show_period' })));
  if (d.period.kind === 'fixed' || today) {
    const code = rangeProblemOf(reportRangeOf(d.period, today ?? ''), axes.map(([, a]) => a), weekStart);
    if (code) problems.push({ path: 'period', code });
  }
  return problems;
}

/* 集計の読み取り */

/**
 * 範囲を複数のプロジェクトにした集計の上限
 * - projectsMax は範囲のプロジェクトの数、waitMs は対象のプロジェクトごとの応答の待ち時間
 */
/** 集計の読み取りの軸（project は範囲を複数のプロジェクトにした集計だけで、まとまりはプロジェクトの ID） */
export type SummaryRequestAxis = ReportAxis | Readonly<{ kind: 'project' }>;

/** 集計の読み取りの本文（from と to はプロジェクトのタイムゾーンの日付で、to は含まない。projects は範囲のプロジェクトの ID で、なしは呼んだプロジェクト） */
export type RecordSummaryRequest = Readonly<{
  values: readonly Pick<ReportMeasuredValue, 'key' | 'source' | 'measure'>[];
  rows: readonly SummaryRequestAxis[];
  columns: readonly SummaryRequestAxis[];
  filters: readonly ReportCondition[];
  from: string;
  to: string;
  projects?: readonly string[];
}>;

/** 定義と期間の日付の組から、集計の読み取りの本文（比率と表示は除く） */
export const summaryRequestOf = (d: ReportDefinition, range: Readonly<{ from: string; to: string }>): RecordSummaryRequest => ({
  values: d.values.filter((v): v is ReportMeasuredValue => !isRatioValue(v)).map(({ key, source, measure }) => ({ key, source, measure })),
  rows: d.rows,
  columns: d.columns,
  filters: d.filters,
  from: range.from,
  to: range.to,
});

/**
 * 値を数えられない理由
 * - source: 元のコレクションかアクティビティがない、field: 元の項目がないか数え方に使えない
 * - forbidden: 呼んだ人が元か、軸と絞り込みでたどるコレクションのすべての行か、項目を読めない
 */
export const SUMMARY_REASONS = ['source', 'field', 'forbidden'] as const;
export type SummaryReason = (typeof SUMMARY_REASONS)[number];

/** 軸のまとまり（value は区切りの最初の日、選択肢の値、真偽の true と false、参照先の ID。null は値のない行。label は選択肢の表示名と参照先の題で、ほかは null） */
export type SummaryGroup = Readonly<{ value: string | null; label: string | null }>;

/** 軸のまとまりの並び（truncated は上限で切ったか。期間は区切りの順、ほかは選択肢の順か、最初の値の大きい順） */
export type SummaryAxis = Readonly<{ groups: readonly SummaryGroup[]; truncated: boolean }>;

/**
 * 1つの値の結果（reason が null なら数えた値。target は数えられない理由の定義の中の位置で、source、measure、rows.0、filters.1 など）
 * - cells: 行と列のまとまりの値（row は行の軸ごとの value、column は列の value で列の軸がなければ null）。行のない組は含めない
 * - rows、columns、total: 行ごと、列ごと、全体の値（人数と、複数の値を持つ項目の軸があると、セルの和と違う）
 * - 値は件数と人数が整数、合計、最小、最大が数か10進の文字列（十進数と金額）か日付と日時の文字列、平均は数か10進の文字列。値のある行がなければ null
 * - 金額は、プロジェクトの既定の通貨の行だけを数え、既定の通貨の10進の文字列で返す（通貨の違う額を足さない）
 * - other_currency_rows: 金額の値で、通貨が既定の通貨と違うため数えなかった行の数（1件以上のときだけ付く）
 * - uncounted_projects: 範囲を複数のプロジェクトにした集計で、ほかの値は数えたがこの値を数えられなかったプロジェクト（1件以上のときだけ付く）
 * - 集計の委任（範囲を複数のプロジェクトにした集計が対象のプロジェクトで数える呼び出し）の応答だけ: 平均の値は合計で、n と total_n は値のある行の数
 *   currency は金額の値の通貨（合算は元のプロジェクトの既定の通貨と同じものだけ）
 */
export type SummaryValue = Readonly<{
  key: string;
  reason: SummaryReason | null;
  target: string | null;
  cells: readonly Readonly<{ row: readonly (string | null)[]; column: string | null; value: IndicatorValue; n?: number }>[];
  rows: readonly Readonly<{ row: readonly (string | null)[]; value: IndicatorValue; n?: number }>[];
  columns: readonly Readonly<{ column: string | null; value: IndicatorValue; n?: number }>[];
  total: IndicatorValue;
  total_n?: number;
  currency?: string;
  other_currency_rows?: number;
  uncounted_projects?: readonly string[];
}>;

/**
 * 範囲を複数のプロジェクトにした集計で、数えなかったプロジェクトの理由
 * - forbidden: 呼んだ主体がそのプロジェクトのメンバーシップを持たないか、数える権限がない
 * - unavailable: 同じ組織の通常のプロジェクトでない（移管、削除、サンドボックス）か、応答が待ち時間の内に返らない
 */
export const UNCOUNTED_PROJECT_REASONS = ['forbidden', 'unavailable'] as const;
export type UncountedProjectReason = (typeof UNCOUNTED_PROJECT_REASONS)[number];

/** 範囲を複数のプロジェクトにした集計の、数えたプロジェクトと数えなかったプロジェクト（ID は本文の projects の順） */
export type SummaryProjects = Readonly<{ counted: readonly string[]; uncounted: readonly Readonly<{ id: string; reason: UncountedProjectReason }>[] }>;

/** 集計の読み取りの結果（rows は行の軸ごと、columns は列の軸ごとのまとまり。projects は範囲を複数のプロジェクトにした集計だけ） */
export type RecordSummary = Immutable<Gen.RecordSummary>;
