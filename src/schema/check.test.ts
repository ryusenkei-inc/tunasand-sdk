import { jaProblems } from './test/strict.ts';
import { describe, expect, it } from 'vitest';
import { checkFields, shapeProblems } from './check.ts';
import { normalizeValues } from './input.ts';
import type { Collection } from './collection.ts';
import { createClock } from '@tunasand/foundation/datetime';

const NOTE: Collection = {
  id: '01900000-0000-7000-8000-000000000044', slug: 'note',
  label: 'ノート',
  fields: [
    { key: 'at', label: '日時', type: 'datetime' },
    { key: 'cover', label: '画像', type: 'file' },
    { key: 'text', label: '本文', type: 'rich_text', profile: { headings: [2], marks: [], components: [] } },
    { key: 'log', label: '履歴', type: 'object', multiple: true, fields: [{ key: 'at', label: '日時', type: 'datetime' }] },
  ],
};
const OPTIONS = { toDateTime: createClock({ timeZone: 'Asia/Tokyo' }).toDateTime };

describe('値の形の検査（すべての格納先で共通）', () => {
  it('日時・ファイルの参照・本文の形を検査（まとまりの中も、path は key と行の番号）', () => {
    expect(jaProblems(checkFields(NOTE, { at: '2026-11-06T10:00:00.000Z', cover: { id: 'a1' }, text: [{ type: 'paragraph', content: ['文'] }], log: [{ at: '2026-11-06T10:00:00+09:00' }] }, 'save'))).toEqual([]);
    expect(jaProblems(checkFields(NOTE, { at: 'Nov 6 2026', cover: { file: 'a1' }, text: [{ type: 'heading', level: 3, content: ['見出し'] }], log: [{ at: 'x' }] }, 'save'))).toEqual([
      { path: 'at', message: '日時は日時（ISO 8601）' },
      { path: 'cover', message: '画像の形が不正' },
      { path: 'text', message: expect.any(String) },
      { path: 'log.0.at', message: '日時は日時（ISO 8601）' },
    ]);
    expect(jaProblems(checkFields(NOTE, { text: [{ any: 1 }] }, 'save'))).toEqual([{ path: 'text', message: '本文の形が不正' }]);
  });

  it('まとまりの空の文字は空とみなさず、保存の検査と形だけの検査で形の誤りにすること', () => {
    expect(jaProblems(checkFields(NOTE, { log: '' }, 'save'))).toEqual([{ path: 'log', message: '履歴の形が不正' }]);
    expect(jaProblems(shapeProblems(NOTE, { log: '' }, new Set(['log'])))).toEqual([{ path: 'log', message: '履歴の形が不正' }]);
    expect(jaProblems(checkFields(NOTE, { log: null }, 'save'))).toEqual([]);
  });

  it('保存の形に整形すること（日時は時差つきの値だけを UTC の時点に、ファイルは { id } だけ、誤りはそのまま）', () => {
    const values = normalizeValues(NOTE.fields, { at: '2026-11-06T00:00:00+09:00', cover: { id: 'a1', extra: 1 }, log: [{ at: '2026-11-06T01:02:03Z' }, { at: '2026-11-06 01:02:03' }], other: 'keep' }, OPTIONS);
    expect(values).toEqual({ at: '2026-11-05T15:00:00.000Z', cover: { id: 'a1' }, log: [{ at: '2026-11-06T01:02:03.000Z' }, { at: '2026-11-06 01:02:03' }], other: 'keep' });
  });
});

describe('スキーマで宣言した本文の部品', () => {
  const NOTE: Collection = { id: '01900000-0000-7000-8000-000000000044', slug: 'note', label: 'メモ', fields: [{ key: 'body', label: '本文', type: 'rich_text', profile: { headings: [2], marks: [], components: ['Judge'] } }] };
  const JUDGE = { name: 'Judge', label: '判定', props: { type: 'object', properties: { usecase: { type: 'string', title: '用途', enum: ['llm'] } }, required: ['usecase'] } } as const;
  const block = (props: unknown) => ({ body: [{ type: 'component', name: 'Judge', props }] });

  it('宣言の一覧を渡すと宣言の形で検査、渡さないと宣言のない部品として拒否', () => {
    expect(jaProblems(checkFields(NOTE, block({ usecase: 'llm' }), 'save', { components: [JUDGE] }))).toEqual([]);
    expect(jaProblems(checkFields(NOTE, block({}), 'save', { components: [JUDGE] }))).toEqual([{ path: 'body', message: '用途が未入力' }]);
    expect(jaProblems(checkFields(NOTE, block({ usecase: 'llm' }), 'save'))).toEqual([{ path: 'body', message: 'コンポーネント Judge はない' }]);
  });
});

describe('形だけの検査', () => {
  const SHAPED: Collection = {
    id: '01900000-0000-7000-8000-000000000069', slug: 'shaped',
    label: '形',
    fields: [
      { key: 'code', label: '番号', type: 'text', max_length: 3, pattern: '[0-9]+', required: 'save' },
      { key: 'kind', label: '種類', type: 'select', options: [{ value: 'a', label: 'A' }] },
      { key: 'tags', label: 'タグ', type: 'reference', to: 'tag', multiple: true, max_items: 1 },
      { key: 'rows', label: 'レコード', type: 'object', multiple: true, fields: [{ key: 'n', label: '数', type: 'number' }] },
    ],
  };
  const all = new Set(['code', 'kind', 'tags', 'rows']);

  it('JSON の形と長さの上限だけを見て、必須、形式、選択肢は見ない', () => {
    expect(jaProblems(shapeProblems(SHAPED, { code: 'ab', kind: 'zz', tags: ['t1'], rows: [{ n: 1 }] }, all))).toEqual([]);
    expect(jaProblems(shapeProblems(SHAPED, {}, all))).toEqual([]);
    expect(shapeProblems(SHAPED, { code: 'abcd', kind: 1, tags: ['t1', 't2'], rows: [{ n: 'x' }] }, all).map((p) => p.path)).toEqual(['code', 'kind', 'tags', 'rows.0.n']);
  });

  it('対象の key だけ', () => {
    expect(shapeProblems(SHAPED, { code: 'abcd', kind: 1 }, new Set(['kind'])).map((p) => p.path)).toEqual(['kind']);
  });
});
