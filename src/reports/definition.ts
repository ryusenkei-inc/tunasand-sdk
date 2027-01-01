import { Validator } from '@cfworker/json-schema';
import type * as Gen from '../gen/workspace/types.gen.ts';
import type { SaveReportInput as GenSaveReportInput } from '../gen/app/types.gen.ts';
import {
  CountedActivitySchema,
  RecordSummarySchema,
  ReportAxisSchema,
  ReportBucketSchema,
  ReportChartSchema,
  ReportConditionOpSchema,
  ReportConditionSchema,
  ReportDefinitionSchema,
  ReportMeasuredValueSchema,
  ReportMeasureSchema,
  ReportPeriodSchema,
  ReportPeriodUnitSchema,
  ReportPersonSchema,
  ReportPickSchema,
  ReportRatioValueSchema,
  ReportSourceSchema,
  ReportValueSchema,
} from '../gen/workspace/schemas.gen.ts';
import type { IndicatorValue } from '../app/server/types.ts';
import { Temporal } from 'temporal-polyfill';
import type { Immutable } from '../internal/immutable.ts';
import limits from '@tunasand/spec/definitions/limits.json' with { type: 'json' };

/* カスタムレポート（集計表）の定義と、集計の読み取りの形
   - 定義は分析のアプリのコレクション report のレコードが持つ。コアは集計の読み取り（POST /v0/records:summarize）だけを持つ
   - 比率（ratio）と値の表示（show）は結果の表の上で計算し、集計の読み取りに渡さない
   - コレクションはコレクションの ID、項目は項目の内部の id（key も受け付ける）、アクティビティはアクティビティの ID */

/** カスタムレポートとして保存するダイアログに渡す値（label は名前の欄の最初の値） */
export type SaveReportInput = Immutable<GenSaveReportInput>;

/** 定義と集計の上限（定義の数と字数は文書の ReportDefinition とその部品。bucketsMax は期間の区切りの数、dayBucketDaysMax は日の区切りの期間の日数で definitions/limits.json） */
export const REPORT_LIMITS = {
  valuesMax: ReportDefinitionSchema.properties.values.maxItems,
  rowsMax: ReportDefinitionSchema.properties.rows.maxItems,
  columnsMax: ReportDefinitionSchema.properties.columns.maxItems,
  conditionsMax: ReportDefinitionSchema.properties.filters.maxItems,
  valuesPerConditionMax: ReportConditionSchema.properties.values.maxItems,
  bucketsMax: limits.reports.buckets_max,
  dayBucketDaysMax: limits.reports.day_bucket_days_max,
  lastMax: ReportPeriodSchema.oneOf[0].properties.last.maximum,
  labelMax: ReportMeasuredValueSchema.properties.label.maxLength,
  suffixMax: ReportMeasuredValueSchema.properties.unit.anyOf[1].properties.suffix.maxLength,
} as const;

/** 期間の区切り（week は月曜から） */
export type ReportBucket = Immutable<Gen.ReportBucket>;
export const REPORT_BUCKETS = ReportBucketSchema.enum;

/** 最初に開く表示（bar は足し合わせられる値なら積み上げ、そうでなければ並べる。trend は折れ線） */
export type ReportChart = Immutable<Gen.ReportChart>;
export const REPORT_CHARTS = ReportChartSchema.enum;

/** 値の表示（diff_previous、ratio_previous、cumulative は期間の軸の並びの上だけ） */
export const REPORT_SHOWS = ReportMeasuredValueSchema.properties.show.enum;
export type ReportShow = (typeof REPORT_SHOWS)[number];
/** 期間の軸の並びの上だけで計算する表示 */
export const REPORT_PERIOD_SHOWS: ReadonlySet<ReportShow> = new Set(['diff_previous', 'ratio_previous', 'cumulative']);

/** 条件の比べ方（between は values の [下限, 上限] で両端を含む） */
export type ReportConditionOp = Immutable<Gen.ReportConditionOp>;
export const REPORT_CONDITION_OPS = ReportConditionOpSchema.enum;

/** 人の別のコレクションのレコードの選び方（作成の日時の最初か最新） */
export type ReportPick = Immutable<Gen.ReportPick>;
export const REPORT_PICKS = ReportPickSchema.enum;

/** 項目の値をまとめる集計 */
export const REPORT_AGGREGATES = ReportMeasureSchema.anyOf[2].propertyNames.enum;
export type ReportAggregate = (typeof REPORT_AGGREGATES)[number];

/** 相対の期間の単位 */
export type ReportPeriodUnit = Immutable<Gen.ReportPeriodUnit>;
export const REPORT_PERIOD_UNITS = ReportPeriodUnitSchema.enum;

/** 期間に置く日時のうち、レコードの作成と更新の日時 */
export const REPORT_SYSTEM_TIMES = ReportSourceSchema.anyOf[0].properties.at.anyOf[1].enum;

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
export type ReportAxis = Immutable<Gen.ReportAxis>;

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

/* 形（文書の ReportDefinition とその部品。検査は @cfworker/json-schema） */

const DEFINITION_SCHEMAS = {
  ReportDefinition: ReportDefinitionSchema,
  ReportValue: ReportValueSchema,
  ReportMeasuredValue: ReportMeasuredValueSchema,
  ReportRatioValue: ReportRatioValueSchema,
  ReportSource: ReportSourceSchema,
  ReportCondition: ReportConditionSchema,
  ReportPerson: ReportPersonSchema,
  ReportPick: ReportPickSchema,
  ReportConditionOp: ReportConditionOpSchema,
  CountedActivity: CountedActivitySchema,
  ReportMeasure: ReportMeasureSchema,
  ReportAxis: ReportAxisSchema,
  ReportBucket: ReportBucketSchema,
  ReportPeriod: ReportPeriodSchema,
  ReportPeriodUnit: ReportPeriodUnitSchema,
  ReportChart: ReportChartSchema,
};

/** 部品の名前（定義の検査が参照を解く部品。文書の参照の閉包と同じことは definition.test.ts が確かめる） */
export const REPORT_DEFINITION_SCHEMA_NAMES = Object.keys(DEFINITION_SCHEMAS);

// 検査器は部品に解いた参照を書き込むため、生成の値の複製を渡す
const DEFINITION_VALIDATOR = new Validator(JSON.parse(JSON.stringify({ $ref: '#/components/schemas/ReportDefinition', components: { schemas: DEFINITION_SCHEMAS } })), '2020-12', true);

/** 子の検査を束ねるだけの誤り（位置は子の誤りで示す） */
const COMPOSITE_KEYWORDS: ReadonlySet<string> = new Set(['$ref', 'properties', 'items', 'prefixItems', 'additionalProperties', 'anyOf', 'oneOf', 'allOf']);

/** 文書の形の誤りの位置（最初の束ねない誤りの位置。形が合えば null） */
function shapeProblemPath(value: unknown): string | null {
  const { valid, errors } = DEFINITION_VALIDATOR.validate(value);
  if (valid) return null;
  const at = (errors.find((e) => !COMPOSITE_KEYWORDS.has(e.keyword)) ?? errors[0])?.instanceLocation ?? '#';
  return at.replace(/^#\/?/, '').split('/').filter(Boolean).join('.');
}

const isDefinitionShape = (value: unknown): value is ReportDefinition => shapeProblemPath(value) === null;

/** 文書の形の外の規則（through と person は片方だけ、values は比べ方の数、数え方の集計は1つ） */
function ruleProblemPath(d: ReportDefinition): string | null {
  const conditions = [...d.filters.map((c, i) => [`filters.${i}`, c] as const), ...d.values.flatMap((v, i) => (!isRatioValue(v) && !isActivitySource(v.source) ? (v.source.where ?? []).map((c, j) => [`values.${i}.source.where.${j}`, c] as const) : []))];
  for (const [path, c] of conditions) {
    if (c.through !== undefined && c.person !== undefined) return `${path}.person`;
    const count = c.values?.length;
    if (c.op === 'filled' || c.op === 'empty' ? count !== undefined : c.op === 'between' ? count !== 2 : count === undefined) return `${path}.values`;
  }
  const measure = d.values.findIndex((v) => !isRatioValue(v) && typeof v.measure !== 'string' && Object.keys(v.measure).length !== 1);
  return measure === -1 ? null : `values.${measure}.measure`;
}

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
  if (!isDefinitionShape(value)) return [{ path: shapeProblemPath(value) ?? '', code: 'invalid' }];
  const d = value;
  const rule = ruleProblemPath(d);
  if (rule !== null) return [{ path: rule, code: 'invalid' }];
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

/** 誤りのない定義か（reportProblems が空） */
export const isReportDefinition = (value: unknown, today?: string, weekStart?: Weekday): value is ReportDefinition => reportProblems(value, today, weekStart).length === 0;

/* 集計の読み取り */

/**
 * 範囲を複数のプロジェクトにした集計の上限
 * - projectsMax は範囲のプロジェクトの数、waitMs は対象のプロジェクトごとの応答の待ち時間
 */
/** 集計の読み取りの軸（project は範囲を複数のプロジェクトにした集計だけで、まとまりはプロジェクトの ID） */
export type SummaryRequestAxis = ReportAxis | Readonly<{ kind: 'project' }>;

/** 集計の読み取りの本文（from と to はプロジェクトのタイムゾーンの日付で、to は含まない。projects は範囲のプロジェクトの ID で、なしは呼んだプロジェクト） */
export type RecordSummaryRequest = Gen.SummarizeRecordsData['body'];

const summaryConditionOf = ({ values, ...rest }: ReportCondition): Gen.ReportCondition => (values ? { ...rest, values: [...values] } : rest);

const summarySourceOf = (source: ReportSource): Gen.ReportSource => {
  if ('activity' in source) return source;
  const { where, ...rest } = source;
  return where ? { ...rest, where: where.map(summaryConditionOf) } : rest;
};

/** 定義と期間の日付の組から、集計の読み取りの本文（比率と表示は除く。summarizeRecords の body にそのまま渡せる） */
export const summaryRequestOf = (d: ReportDefinition, range: Readonly<{ from: string; to: string }>): RecordSummaryRequest => ({
  values: d.values.filter((v): v is ReportMeasuredValue => !isRatioValue(v)).map(({ key, source, measure }) => ({ key, source: summarySourceOf(source), measure })),
  rows: [...d.rows],
  columns: [...d.columns],
  filters: d.filters.map(summaryConditionOf),
  from: range.from,
  to: range.to,
});

/**
 * 値を数えられない理由
 * - source: 元のコレクションかアクティビティがない、field: 元の項目がないか数え方に使えない
 * - forbidden: 呼んだ人が元か、軸と絞り込みでたどるコレクションのすべての行か、項目を読めない
 */
export const SUMMARY_REASONS = RecordSummarySchema.properties.values.items.properties.reason.anyOf[0].enum;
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
export const UNCOUNTED_PROJECT_REASONS = RecordSummarySchema.properties.projects.properties.uncounted.items.properties.reason.enum;
export type UncountedProjectReason = (typeof UNCOUNTED_PROJECT_REASONS)[number];

/** 範囲を複数のプロジェクトにした集計の、数えたプロジェクトと数えなかったプロジェクト（ID は本文の projects の順） */
export type SummaryProjects = Readonly<{ counted: readonly string[]; uncounted: readonly Readonly<{ id: string; reason: UncountedProjectReason }>[] }>;

/** 集計の読み取りの結果（rows は行の軸ごと、columns は列の軸ごとのまとまり。projects は範囲を複数のプロジェクトにした集計だけ） */
export type RecordSummary = Immutable<Gen.RecordSummary>;
