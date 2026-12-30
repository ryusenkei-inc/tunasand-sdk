import { describe, expect, it } from 'vitest';
import { checkFields } from './check.ts';
import type { Collection } from './collection.ts';
import { hasPublicPage, hasRecordPages, imageFrameOf, pagePathOf, publicPathOf, publicRecordPathOf, withPagesFrom } from './page.ts';
import { jaProblems, strictSchema } from './test/strict.ts';

const NOW = '2026-11-03T12:00:00.000Z';
const kind = (...values: string[]) => ({ key: 'kind', in: values });

const POST: Collection = {
  id: '01900000-0000-7000-8000-000000000057', slug: 'post',
  label: '投稿',
  fields: [
    { key: 'kind', label: '種類', type: 'select', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
    { key: 'image', label: '画像', type: 'file', accept: ['image'], frames: [{ when: kind('a'), ratio: '1 / 1', size: { width: 100, height: 100 }, label: '正方形' }] },
  ],
  pages: [
    { when: kind('a'), path: '/a/{_slug}', public: [{ key: 'published', truthy: true }, { key: 'count', not_in: ['1'] }] },
    { path: '/posts/{_slug}', public: [{ key: 'status', in: ['published'] }, { key: 'at', not_future: true }] },
  ],
};

describe('ページの宣言', () => {
  it('先頭から条件に合う宣言の雛形をレコードの値で置き換え、値がなければ null', () => {
    expect(pagePathOf(POST, { _id: 'x', _slug: 'x', kind: 'a' })).toBe('/a/x');
    expect(pagePathOf(POST, { _id: 'x', _slug: 'x', kind: 'b' })).toBe('/posts/x');
    expect(pagePathOf(POST, { kind: 'b' })).toBeNull();
    expect(pagePathOf({ ...POST, pages: undefined }, { _id: 'x' })).toBeNull();
  });

  it('雛形が {key} を持つ宣言はレコードのページ、持たない宣言はすべてのレコードが載る一覧のページで、1件だけのコレクションはレコードのページであること', () => {
    const FAQ: Collection = { id: '01900000-0000-7000-8000-000000000058', slug: 'faq', label: 'よくある質問', fields: [], pages: [{ path: '/faq' }] };
    expect([pagePathOf(POST, { _id: 'x', _slug: 'x', kind: 'b' }), pagePathOf(FAQ, { _id: 'q1', _slug: 'q1' }), pagePathOf(FAQ, { _id: 'q2', _slug: 'q2' })]).toEqual(['/posts/x', '/faq', '/faq']);
    expect([hasRecordPages(POST), hasRecordPages(FAQ), hasRecordPages({ ...FAQ, format: 'object' }), hasRecordPages({ ...FAQ, pages: undefined })]).toEqual([true, false, true, false]);
    expect([publicRecordPathOf(POST, { _id: 'x', _slug: 'x', kind: 'b', status: 'published' }, NOW), publicRecordPathOf(FAQ, { _id: 'q1', _slug: 'q1' }, NOW), publicPathOf(FAQ, { _id: 'q1', _slug: 'q1' }, NOW)]).toEqual(['/posts/x', null, '/faq']);
  });

  it('公開中の条件: すべてを満たすときだけパス', () => {
    expect(publicPathOf(POST, { _id: 'x', _slug: 'x', kind: 'a', published: 1, count: 2 }, NOW)).toBe('/a/x');
    expect(publicPathOf(POST, { _id: 'x', _slug: 'x', kind: 'a', published: 1, count: 1 }, NOW)).toBeNull();
    expect(publicPathOf(POST, { _id: 'x', _slug: 'x', kind: 'a', published: 0 }, NOW)).toBeNull();
    expect(publicPathOf(POST, { _id: 'x', _slug: 'x', kind: 'b', status: 'published', at: '2026-11-04T00:00:00.000Z' }, NOW)).toBeNull();
    expect(publicPathOf(POST, { _id: 'x', _slug: 'x', kind: 'b', status: 'published', at: null }, NOW)).toBe('/posts/x');
    expect(hasPublicPage(POST, { kind: 'a', published: true }, NOW)).toBe(true);
  });

  it('画像の枠: 条件に合う枠、なければ null', () => {
    expect(imageFrameOf(POST, 'image', { kind: 'a' })).toEqual({ ratio: '1 / 1', size: { width: 100, height: 100 }, label: '正方形' });
    expect(imageFrameOf(POST, 'image', { kind: 'b' })).toBeNull();
    expect(imageFrameOf(POST, 'kind', {})).toBeNull();
  });

  it('スキーマの検査: 宣言を保持し、条件が選択肢を指さなければ例外', () => {
    expect(strictSchema({ collections: [POST] }).collections[0]).toEqual({ ...POST, fields: POST.fields.map((f) => ({ ...f, audience: 'public' })) });
    expect(() => strictSchema({ collections: [{ ...POST, pages: [{ when: kind('z'), path: '/z/{_slug}' }] }] })).toThrow();
    expect(() => strictSchema({ collections: [{ ...POST, pages: [{ path: 'posts/{_slug}' }] }] })).toThrow();
  });

  it('宣言のない保存済みの版は最初の版の宣言を補い、空の配列はそのまま', () => {
    const { pages: _p, ...stored } = POST;
    expect(withPagesFrom({ collections: [POST] }, { collections: [stored] }).collections[0]?.pages).toEqual(POST.pages);
    expect(withPagesFrom({ collections: [POST] }, { collections: [{ ...stored, pages: [] }] }).collections[0]?.pages).toEqual([]);
  });
});

describe('項目の属性による検査', () => {
  const POLICY: Collection = {
    id: '01900000-0000-7000-8000-000000000056', slug: 'policy',
    label: '方針',
    fields: [
      { key: 'enacted', label: '制定日', type: 'date' },
      { key: 'owner', label: '責任者', type: 'text', pending_until: 'enacted' },
      { key: 'items', label: '項目', type: 'object', multiple: true, pending_until: 'enacted', fields: [{ key: 'note', label: '補足', type: 'text', pending_until: 'enacted' }] },
      { key: 'refs', label: '参照', type: 'reference', to: '01900000-0000-7000-8000-000000000057', multiple: true, unique: true },
    ],
  };

  it('未定の期限: 期限の項目が空なら未定を許し、値があれば null を問題に（複数の値の空の配列は値）', () => {
    expect(jaProblems(checkFields(POLICY, { enacted: null, owner: null, items: null }, 'save'))).toEqual([]);
    expect(jaProblems(checkFields(POLICY, { enacted: '2026-10-01', owner: null, items: null }, 'save'))).toEqual([
      { path: 'owner', message: '責任者が未定' },
      { path: 'items', message: '項目が未定' },
    ]);
    expect(jaProblems(checkFields(POLICY, { enacted: '2026-10-01', owner: '人', items: [{ note: null }] }, 'save'))).toEqual([{ path: 'items.0.note', message: '補足が未定' }]);
    expect(jaProblems(checkFields(POLICY, { enacted: '2026-10-01', owner: '人', items: [] }, 'save'))).toEqual([]);
  });

  it('参照の重複・日付の形', () => {
    expect(jaProblems(checkFields(POLICY, { refs: ['a', 'a'] }, 'save'))).toEqual([{ path: 'refs', message: '参照が重複' }]);
    expect(jaProblems(checkFields(POLICY, { enacted: '2026/10/01', owner: '人', items: [] }, 'save'))).toEqual([{ path: 'enacted', message: '制定日は日付（YYYY-MM-DD）' }]);
  });
});
