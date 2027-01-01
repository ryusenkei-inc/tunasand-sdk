import workspaceDocument from '@tunasand/spec/openapi/workspace.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { bucketStartOf, bucketStartsOf, isReportDefinition, REPORT_DEFINITION_SCHEMA_NAMES, type ReportDefinition, reportProblems, reportRangeOf, summaryRequestOf } from './definition.ts';
import type { SummarizeRecordsData } from '../gen/workspace/types.gen.ts';

const DEAL = '0193b5a0-0000-7000-8000-000000000001';
const PAYMENT = '0193b5a0-0000-7000-8000-000000000002';

const base: ReportDefinition = {
  values: [
    { key: 'deals', label: '成約数', source: { collection: DEAL, at: 'closed_on' }, measure: 'count' },
    { key: 'amount', label: '成約額', source: { collection: DEAL, at: 'closed_on' }, measure: { sum: 'amount' } },
    { key: 'unit', label: '客単価', ratio: ['amount', 'deals'], unit: { suffix: '円' } },
  ],
  rows: [{ kind: 'field', field: 'status' }],
  columns: [{ kind: 'period', bucket: 'month' }],
  filters: [],
  period: { kind: 'relative', last: 6, unit: 'month', current: true },
  chart: 'table',
  chartValue: 'deals',
};

describe('定義の誤り', () => {
  it('正しい定義は誤りがないこと', () => {
    expect(reportProblems(base, '2026-12-19')).toEqual([]);
  });

  it('形の違う定義は invalid と位置を返すこと', () => {
    expect(reportProblems({ ...base, values: [] })).toEqual([{ path: 'values', code: 'invalid' }]);
  });

  it('比率がない値か比率を指すと ratio_target を返すこと', () => {
    const values = [...base.values, { key: 'bad', label: '誤り', ratio: ['unit', 'missing'], unit: 'percent' } as const];
    expect(reportProblems({ ...base, values })).toEqual([{ path: 'values.3.ratio', code: 'ratio_target' }]);
  });

  it('件数と人数に単位を付けると value_unit を返すこと', () => {
    const values = [{ ...base.values[0]!, unit: 'yen' } as const, { ...base.values[1]!, unit: 'yen' } as const, base.values[2]!];
    expect(reportProblems({ ...base, values })).toEqual([{ path: 'values.0.unit', code: 'value_unit' }]);
  });

  it('グラフの値が値にないと chart_value を返すこと', () => {
    expect(reportProblems({ ...base, chartValue: 'missing' })).toEqual([{ path: 'chartValue', code: 'chart_value' }]);
  });

  it('元のコレクションが違う値の組では、元の項目の軸と絞り込みが source_field になること', () => {
    const values = [base.values[0]!, { key: 'paid', label: '入金額', source: { collection: PAYMENT, at: 'paid_on' }, measure: { sum: 'amount' } } as const];
    const filters = [{ field: 'kind', op: 'in', values: ['a'] }, { field: 'plan', person: { collection: DEAL, pick: 'latest' }, op: 'filled' }] as const;
    expect(reportProblems({ ...base, values, filters })).toEqual([
      { path: 'rows.0', code: 'source_field' },
      { path: 'filters.0', code: 'source_field' },
    ]);
  });

  it('期間の軸のない定義の前の列との差は show_period になること', () => {
    const values = [{ ...base.values[0]!, show: 'diff_previous' } as const];
    expect(reportProblems({ ...base, values, columns: [] })).toEqual([{ path: 'values.0.show', code: 'show_period' }]);
  });

  it('日の区切りが92日を超える期間は day_range になること', () => {
    expect(reportProblems({ ...base, columns: [{ kind: 'period', bucket: 'day' }], period: { kind: 'fixed', from: '2026-01-01', to: '2026-06-01' } })).toEqual([{ path: 'period', code: 'day_range' }]);
  });

  it('同じ軸を2回置くと axis_duplicate になること', () => {
    expect(reportProblems({ ...base, rows: [base.rows[0]!, base.rows[0]!] })).toEqual([{ path: 'rows.1', code: 'axis_duplicate' }]);
  });

  it('文書の上限を超える値は invalid とその値の位置を返すこと', () => {
    expect(reportProblems({ ...base, period: { kind: 'relative', last: 61, unit: 'month', current: true } })).toEqual([{ path: 'period.last', code: 'invalid' }]);
  });

  it('暦にない日付の期間は invalid を返すこと', () => {
    expect(reportProblems({ ...base, period: { kind: 'fixed', from: '2026-01-01', to: '2026-02-30' } })).toEqual([{ path: 'period', code: 'invalid' }]);
  });

  it('条件の through と person を両方持つと invalid を返すこと', () => {
    const filters = [{ field: 'plan', through: 'deal', person: { collection: DEAL, pick: 'latest' }, op: 'filled' }] as const;
    expect(reportProblems({ ...base, filters })).toEqual([{ path: 'filters.0.person', code: 'invalid' }]);
  });

  it('比べ方に合わない数の値の条件は invalid を返すこと', () => {
    expect(reportProblems({ ...base, filters: [{ field: 'plan', op: 'between', values: ['a'] }] })).toEqual([{ path: 'filters.0.values', code: 'invalid' }]);
    expect(reportProblems({ ...base, filters: [{ field: 'plan', op: 'empty', values: ['a'] }] })).toEqual([{ path: 'filters.0.values', code: 'invalid' }]);
  });

  it('集計を2つ持つ数え方は invalid を返すこと', () => {
    const values = [base.values[0]!, { ...base.values[1]!, measure: { sum: 'amount', avg: 'amount' } }, base.values[2]!];
    expect(reportProblems({ ...base, values })).toEqual([{ path: 'values.1.measure', code: 'invalid' }]);
  });

  it('誤りのない定義だけを定義とみなすこと', () => {
    expect(isReportDefinition(base)).toBe(true);
    expect(isReportDefinition({ ...base, chartValue: 'missing' })).toBe(false);
  });

  it('定義の検査の部品が文書の ReportDefinition の参照の閉包と同じであること', () => {
    const schemas: Readonly<Record<string, unknown>> = workspaceDocument.components.schemas;
    const names = new Set<string>();
    const visit = (name: string): void => {
      if (names.has(name)) return;
      names.add(name);
      for (const [, ref] of JSON.stringify(schemas[name]).matchAll(/"#\/components\/schemas\/([^"]+)"/g)) visit(ref!);
    };
    visit('ReportDefinition');
    expect([...REPORT_DEFINITION_SCHEMA_NAMES].sort()).toEqual([...names].sort());
  });
});

describe('期間', () => {
  it('今の月を含む直近の6か月は、5か月前の月の初めから来月の初めまでであること', () => {
    expect(reportRangeOf({ kind: 'relative', last: 6, unit: 'month', current: true }, '2026-12-19')).toEqual({ from: '2026-07-01', to: '2027-01-01' });
  });

  it('今の四半期を含まない直近の2四半期は、今の四半期の前で切ること', () => {
    expect(reportRangeOf({ kind: 'relative', last: 2, unit: 'quarter', current: false }, '2026-12-19')).toEqual({ from: '2026-04-01', to: '2026-10-01' });
  });

  it('週の区切りは週の始まりの設定の曜日から始まること', () => {
    expect(bucketStartOf('2026-12-19', 'week', 0)).toBe('2026-12-13');
    expect(bucketStartOf('2026-12-19', 'week', 1)).toBe('2026-12-14');
    expect(bucketStartsOf({ from: '2026-12-01', to: '2026-12-15' }, 'week', 0)).toEqual(['2026-11-29', '2026-12-06', '2026-12-13']);
  });

  it('区切りが上限を超えると null を返すこと', () => {
    expect(bucketStartsOf({ from: '2026-01-01', to: '2026-06-01' }, 'day', 0)).toBeNull();
  });
});

describe('集計の読み取りの本文', () => {
  it('比率を除いた値と軸と条件を、summarizeRecords の本文の型で返すこと', () => {
    const condition = { field: 'status', op: 'in', values: ['won'] } as const;
    const d: ReportDefinition = { ...base, values: [{ ...base.values[0]!, source: { collection: DEAL, at: 'closed_on', where: [condition] } }, base.values[2]!], filters: [condition] };
    const body: SummarizeRecordsData['body'] = summaryRequestOf(d, { from: '2026-07-01', to: '2027-01-01' });
    expect(body).toEqual({
      values: [{ key: 'deals', source: { collection: DEAL, at: 'closed_on', where: [condition] }, measure: 'count' }],
      rows: base.rows,
      columns: base.columns,
      filters: [condition],
      from: '2026-07-01',
      to: '2027-01-01',
    });
    expect(body.filters[0]!.values).not.toBe(condition.values);
  });
});
