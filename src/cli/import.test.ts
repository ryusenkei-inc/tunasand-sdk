import { describe, expect, it } from 'vitest';
import { issueLinesOf, rowsOfFile } from './import.ts';

describe('tunasand import のファイルと出力', () => {
  it('JSON Lines、行の配列、batches の配列の配列と { batches }、{ rows } を行に並べる', () => {
    expect(rowsOfFile('a.jsonl', '{"a":1}\n\n{"a":2}\n')).toEqual([{ a: 1 }, { a: 2 }]);
    expect(rowsOfFile('a.json', '[{"a":1},{"a":2}]')).toEqual([{ a: 1 }, { a: 2 }]);
    expect(rowsOfFile('a.json', '[[{"a":1}],[{"a":2}]]')).toEqual([{ a: 1 }, { a: 2 }]);
    expect(rowsOfFile('a.json', '{"batches":[[{"a":1}],[{"a":2}]]}')).toEqual([{ a: 1 }, { a: 2 }]);
    expect(rowsOfFile('a.json', '{"rows":[{"a":1}]}')).toEqual([{ a: 1 }]);
    expect(() => rowsOfFile('a.json', '{"x":1}')).toThrow('invalid_file: a.json');
  });

  it('出力は conflict、skipped、エラーの行の番号、コレクション、結果、コード、パス、理由のコードだけ（警告だけの作成は出さない）', () => {
    const lines = issueLinesOf([
      { row: 1, status: 'created', collection: 'c', id: 'a', issues: [{ code: 'unknown_field', path: 'fields.x', severity: 'warning' }] },
      { row: 2, status: 'conflict', collection: 'c', id: 'b', issues: [] },
      { row: 3, status: 'skipped', collection: 'c', id: null, issues: [{ code: 'invalid_value', path: 'fields.title', severity: 'error' }, { code: 'unknown_field', path: 'fields.y', severity: 'warning' }] },
      { row: 4, status: 'skipped', collection: 'c', id: 'd', issues: [{ code: 'save_rejected', path: '', severity: 'error', problem: 'forbidden' }] },
    ] as Parameters<typeof issueLinesOf>[0]);
    expect(lines).toEqual(['2\tc\tconflict\t-\t-\t-', '3\tc\tskipped\tinvalid_value\tfields.title\t-', '4\tc\tskipped\tsave_rejected\t-\tforbidden']);
  });
});
