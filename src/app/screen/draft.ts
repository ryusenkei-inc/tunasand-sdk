/* remote DOM の画面の下書き（公開の入口は app/screen の useDraft）
   - 保存した値から下書きを作り、save は EditScreen と SettingsScreen の save にそのまま渡す。離れるときの確認は host が save.dirty で行う
   - 保存した値が変わったら（取り直し）、変えていない下書きはその値に合わせ、変えた下書きは残す */
import { useReducer, useState } from 'react';
import type { RemoteEventValue } from '../bridge/remote.ts';

/** 下書きの状態（base は最後に保存した値） */
export type DraftState<T> = Readonly<{ base: T; values: T; pending: boolean; failed: boolean }>;

/** 下書きの変化 */
export type DraftAction<T> =
  | Readonly<{ kind: 'edit'; update: (values: T) => T }>
  | Readonly<{ kind: 'saving' }>
  | Readonly<{ kind: 'saved'; values: T }>
  | Readonly<{ kind: 'failed' }>
  | Readonly<{ kind: 'discard' }>
  | Readonly<{ kind: 'rebase'; base: T }>;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** 下書きが保存した値と違うか */
export const draftDirty = <T>(state: DraftState<T>): boolean => !same(state.values, state.base);

/** 下書きの次の状態 */
export function draftReducer<T>(state: DraftState<T>, action: DraftAction<T>): DraftState<T> {
  switch (action.kind) {
    case 'edit':
      return { ...state, values: action.update(state.values), failed: false };
    case 'saving':
      return { ...state, pending: true, failed: false };
    case 'saved':
      return { base: action.values, values: same(state.values, action.values) ? action.values : state.values, pending: false, failed: false };
    case 'failed':
      return { ...state, pending: false, failed: true };
    case 'discard':
      return { ...state, values: state.base, failed: false };
    case 'rebase':
      return { ...state, base: action.base, values: draftDirty(state) ? state.values : action.base };
  }
}

/** 保存の帯の属性（EditScreen と SettingsScreen の save） */
export type DraftSave = Readonly<{ dirty: boolean; pending: boolean; failed: boolean; onSave: (value: RemoteEventValue) => void; onDiscard: (value: RemoteEventValue) => void }>;

/** 下書き（values は入力中の値、set は値の変更、save は保存の帯の属性） */
export type Draft<T> = Readonly<{ values: T; set: (update: (values: T) => T) => void; dirty: boolean; save: DraftSave }>;

/**
 * 下書き（saved は保存した値、write は保存。write の失敗は save.failed で出し、知らせは write の中で送る）
 * - 保存の後は書いた値を保存した値とし、取り直した saved が来たらそれに合わせる
 */
export function useDraft<T>(saved: T, write: (values: T) => Promise<unknown>): Draft<T> {
  const [state, dispatch] = useReducer(draftReducer<T>, { base: saved, values: saved, pending: false, failed: false });
  const savedKey = JSON.stringify(saved);
  const [seen, setSeen] = useState(savedKey);
  if (seen !== savedKey) {
    setSeen(savedKey);
    dispatch({ kind: 'rebase', base: saved });
  }
  const dirty = draftDirty(state);
  const onSave = () => {
    if (state.pending || !dirty) return;
    const values = state.values;
    dispatch({ kind: 'saving' });
    write(values).then(
      () => dispatch({ kind: 'saved', values }),
      () => dispatch({ kind: 'failed' }),
    );
  };
  return {
    values: state.values,
    set: (update) => dispatch({ kind: 'edit', update }),
    dirty,
    save: { dirty, pending: state.pending, failed: state.failed, onSave, onDiscard: () => dispatch({ kind: 'discard' }) },
  };
}
