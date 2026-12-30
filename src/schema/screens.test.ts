import { describe, expect, it } from 'vitest';
import { embedItem, parseScreens, placedItemsOf, resolveLayout, collectionItem, collectionOfItem } from './screens.ts';

describe('parseScreens', () => {
  it('置き場所・編集画面・一覧の列、編集画面と一覧の列の省略は空であること', () => {
    const places = { [collectionItem('member')]: 'customers', [embedItem('e1')]: 'hidden' };
    expect(parseScreens({ places })).toEqual({ places, editors: {}, columns: {} });
  });

  it('置き場所を選べない項目（保存したビュー、ファイル、空の参照）は誤りであること', () => {
    for (const key of ['view:v1', 'files', 'collection:']) expect(() => parseScreens({ places: { [key]: 'content' } })).toThrow('invalid_place_item');
  });

  it('前のメニューの並びは読み捨てること', () => {
    expect(parseScreens({ menu: [{ id: 'collections', items: [] }, 'files'] })).toEqual({ editors: {}, columns: {} });
  });

  it('ロールの表示のデータの区切りの指定は誤りであること', () => {
    expect(() => parseScreens({ roles: { writer: { data: false } } })).toThrow();
  });

  it('編集画面: 同じ項目を2か所に配置できない、見出しなしのセクションは可', () => {
    const editors = { article: { sections: [{ id: 'a', label: '', items: ['theme'] }, { id: 'b', label: '分類', items: ['kind'] }] } };
    expect(placedItemsOf(parseScreens({ editors }).editors.article!)).toEqual(['theme', 'kind']);
    expect(() => parseScreens({ editors: { article: { sections: [{ id: 'a', label: '', items: ['x'] }, { id: 'b', label: '', items: ['x'] }] } } })).toThrow('duplicate_placement');
    expect(() => parseScreens({ editors: { article: { sections: [{ id: 'a', label: '', items: ['x'] }], hidden: ['x'] } } })).toThrow('duplicate_placement');
  });

  it('一覧の列の重複は誤り', () => {
    expect(() => parseScreens({ columns: { article: ['kind', 'kind'] } })).toThrow('duplicate_column');
  });
});

describe('collectionOfItem', () => {
  it('コレクションの項目はコレクションの id、ほかは null', () => {
    expect(collectionOfItem(collectionItem('topics'))).toBe('topics');
    expect(collectionOfItem('files')).toBeNull();
  });
});

describe('resolveLayout', () => {
  it('指定なしは見出しなしの1つのセクション', () => {
    expect(resolveLayout(undefined, ['a', 'b'])).toEqual({ sections: [{ id: 'main', label: '', items: ['a', 'b'] }], hidden: [] });
  });

  it('一覧にない項目は除外、どこにもない項目は最後のセクションの末尾', () => {
    const layout = { sections: [{ id: 's1', label: 'A', items: ['b', 'gone'] }, { id: 's2', label: 'B', items: [] }], hidden: ['c'] };
    expect(resolveLayout(layout, ['a', 'b', 'c'])).toEqual({ sections: [{ id: 's1', label: 'A', items: ['b'] }, { id: 's2', label: 'B', items: ['a'] }], hidden: ['c'] });
  });
});

describe('ロールの表示', () => {
  it('前のスペースと部品の並びの設定は読み捨てること', () => {
    const parsed = parseScreens({ spaces: [{ id: 'inbox' }], dashboard: { order: ['a:x'], hidden: [] }, analysis: { order: [], hidden: [] } });
    expect(['spaces', 'dashboard', 'analysis'].map((k) => k in parsed)).toEqual([false, false, false]);
  });

  it('割り当てたダッシュボードのタブを受け付け、重なりと空の ID を拒むこと', () => {
    const roles = { clerk: { dashboardTabs: ['school:overview', 'booking:overview'] } };
    expect(parseScreens({ roles }).roles).toEqual(roles);
    expect(() => parseScreens({ roles: { clerk: { dashboardTabs: ['school:overview', 'school:overview'] } } })).toThrow('duplicate_placement');
    expect(() => parseScreens({ roles: { clerk: { dashboardTabs: [''] } } })).toThrow();
  });

  it('ロールごとの表示を受け付け、目的の群の重なりと知らない項目を拒むこと', () => {
    const roles = { editor: { suites: ['customers', 'app:school'], home: 'collection:c1' }, viewer: {} };
    expect(parseScreens({ roles }).roles).toEqual(roles);
    expect(() => parseScreens({ roles: { editor: { suites: ['customers', 'customers'] } } })).toThrow('duplicate_placement');
    expect(() => parseScreens({ roles: { editor: { spaces: ['inbox'] } } })).toThrow();
    expect(() => parseScreens({ roles: { editor: { hidden: true } } })).toThrow();
  });
});
