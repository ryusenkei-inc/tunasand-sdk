import { describe, expect, it } from 'vitest';
import { type DraftState, draftDirty, draftReducer } from './draft.ts';

type Values = Readonly<{ title: string }>;

const start = (title: string): DraftState<Values> => ({ base: { title }, values: { title }, pending: false, failed: false });
const edit = (title: string) => ({ kind: 'edit', update: () => ({ title }) }) as const;

describe('下書き（draftReducer）', () => {
  it('入力で保存した値と違えば変更ありになり、元の値に戻せば変更なしになること', () => {
    const edited = draftReducer(start('交通費'), edit('出張費'));
    expect(draftDirty(edited)).toBe(true);
    expect(draftDirty(draftReducer(edited, edit('交通費')))).toBe(false);
  });

  it('保存の後は書いた値を保存した値とし、保存の間の入力は残すこと', () => {
    const saving = draftReducer(draftReducer(start('交通費'), edit('出張費')), { kind: 'saving' });
    expect(saving.pending).toBe(true);
    expect(draftDirty(draftReducer(saving, { kind: 'saved', values: { title: '出張費' } }))).toBe(false);
    const typed = draftReducer(saving, edit('出張費（大阪）'));
    const saved = draftReducer(typed, { kind: 'saved', values: { title: '出張費' } });
    expect(saved.values).toEqual({ title: '出張費（大阪）' });
    expect(draftDirty(saved)).toBe(true);
  });

  it('保存の失敗は下書きを残して失敗の印を付け、次の入力で印を外すこと', () => {
    const failed = draftReducer(draftReducer(draftReducer(start('交通費'), edit('出張費')), { kind: 'saving' }), { kind: 'failed' });
    expect(failed).toMatchObject({ values: { title: '出張費' }, pending: false, failed: true });
    expect(draftReducer(failed, edit('出張費2')).failed).toBe(false);
  });

  it('取り消しで保存した値に戻すこと', () => {
    expect(draftReducer(draftReducer(start('交通費'), edit('出張費')), { kind: 'discard' }).values).toEqual({ title: '交通費' });
  });

  it('取り直した値は、変えていない下書きに当て、変えた下書きは残すこと', () => {
    expect(draftReducer(start('交通費'), { kind: 'rebase', base: { title: '交通費（承認済み）' } }).values).toEqual({ title: '交通費（承認済み）' });
    const kept = draftReducer(draftReducer(start('交通費'), edit('出張費')), { kind: 'rebase', base: { title: '交通費（承認済み）' } });
    expect(kept).toMatchObject({ base: { title: '交通費（承認済み）' }, values: { title: '出張費' } });
  });
});
