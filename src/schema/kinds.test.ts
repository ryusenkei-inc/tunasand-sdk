import { describe, expect, it } from 'vitest';
import { ja } from './test/strict.ts';
import { parseSchema, ruleIssues, validateSchemaForSave } from './schema.ts';

const ID = '01900000-0000-7000-8000-000000000091';
const newFieldId = (() => {
  let n = 0;
  return () => `01900000-0000-7000-8000-${(0xa00 + n++).toString(16).padStart(12, '0')}`;
})();

const DAILY = {
  id: ID,
  slug: 'daily_views',
  label: '日ごとの閲覧数',
  kind: 'aggregate',
  time: 'date',
  bucket: 'day',
  dimensions: ['record'],
  measures: [{ field: 'views', op: 'sum' }],
  fields: [
    { key: 'date', label: '日付', type: 'date', audience: 'none' },
    { key: 'record', label: 'レコード', type: 'text', audience: 'none', pii: 'none' },
    { key: 'views', label: '閲覧数', type: 'number', audience: 'none' },
  ],
};

const SERIES = {
  id: ID,
  slug: 'page_views',
  label: '閲覧',
  kind: 'timeseries',
  time: 'at',
  retention_days: 90,
  fields: [
    { key: 'at', label: '時刻', type: 'datetime', audience: 'none' },
    { key: 'path', label: 'パス', type: 'text', audience: 'none', pii: 'none' },
  ],
};

const issuesOf = (collection: object): string[] => ruleIssues(parseSchema({ collections: [collection] })).map((i) => ja(i.message));

describe('コレクションの種類の宣言', () => {
  it('集計: 時刻・次元・値のフィールドだけで、値は数値', () => {
    expect(issuesOf(DAILY)).toEqual([]);
    expect(issuesOf({ ...DAILY, measures: [{ field: 'record', op: 'sum' }] })).toEqual([
      'コレクション daily_views: 集計の値のフィールド record は数値のフィールドにする',
      'コレクション daily_views: 集計のフィールド views は時刻・次元・値のいずれかに宣言する',
    ]);
    expect(issuesOf({ ...DAILY, bucket: undefined })).toEqual(['コレクション daily_views: 集計の時刻のフィールド time と時間の区切り bucket は両方を宣言するか、どちらも宣言しない']);
  });

  it('集計: 本人を指すフィールドは次元にできない', () => {
    const person = { key: 'person', label: '人', type: 'end_user', audience: 'none', on_delete: 'cascade' };
    expect(issuesOf({ ...DAILY, dimensions: ['record', 'person'], fields: [...DAILY.fields, person] })).toContain('コレクション daily_views: 本人を指すフィールド person を集計の次元にできない');
  });

  it('時系列: time と retention_days は必須、個人情報の分類のフィールドを持てば subject も必須', () => {
    expect(issuesOf(SERIES)).toEqual([]);
    expect(issuesOf({ ...SERIES, time: undefined, retention_days: undefined })).toEqual(['コレクション page_views: 種類 timeseries は time を宣言する', 'コレクション page_views: 種類 timeseries は retention_days を宣言する']);
    expect(issuesOf({ ...SERIES, fields: [SERIES.fields[0], { key: 'email', label: 'メール', type: 'email', audience: 'none' }] })).toEqual(['コレクション page_views: 種類 timeseries は subject を宣言する']);
  });

  it('時系列と集計は能力に頼る宣言と、ほかの種類の宣言を持てない', () => {
    expect(issuesOf({ ...SERIES, publication: true, measures: [] })).toEqual(['コレクション page_views: 種類 timeseries は publication を宣言できない']);
    expect(issuesOf({ ...SERIES, kind: undefined, bucket: 'day' })).toEqual(['コレクション page_views: 種類 standard は time を宣言できない', 'コレクション page_views: 種類 standard は bucket を宣言できない']);
  });
});

describe('置き場のない種類の作成', () => {
  const save = (collection: object) => validateSchemaForSave({ collections: [] }, { collections: [collection] }, { newFieldId });

  it('時系列と、元のコレクションを持つ集計は、スキーマの保存で拒む', () => {
    expect(save(DAILY).ok).toBe(true);
    const series = save(SERIES);
    expect(!series.ok && series.issues.map((i) => ja(i.message))).toEqual(['コレクション page_views: 種類 timeseries のこの宣言はまだ作成できない']);
  });
});
