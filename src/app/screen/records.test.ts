import type { RemoteMutationRecord } from '@remote-dom/core';
import { describe, expect, it, vi } from 'vitest';
import { encodeRecords, type RemoteHandlers } from './records.ts';

describe('変更の記録の送る形（encodeRecords）', () => {
  it('挿入と属性の更新の中の関数をイベントの名前に置き換え、名前で関数を引けること', () => {
    const handlers: RemoteHandlers = new Map();
    const onPress = vi.fn();
    const onChange = vi.fn();
    const records = [
      [0, '~', { id: '1', type: 1, element: 'tunasand-form-stack', properties: {}, children: [{ id: '2', type: 1, element: 'tunasand-button', properties: { label: '記録する', onPress }, children: [] }] }, 0],
      [3, '3', 'primary', { label: '追加', onPress: onChange }, 1],
      [2, '4', '文字'],
    ] as unknown as RemoteMutationRecord[];
    expect(encodeRecords(records, handlers)).toEqual([
      [0, '~', { id: '1', type: 1, element: 'tunasand-form-stack', properties: {}, children: [{ id: '2', type: 1, element: 'tunasand-button', properties: { label: '記録する', onPress: '2.onPress' }, children: [] }] }, 0],
      [3, '3', 'primary', { label: '追加', onPress: '3.primary.onPress' }, 1],
      [2, '4', '文字'],
    ]);
    handlers.get('2.onPress')?.(null);
    handlers.get('3.primary.onPress')?.('x');
    expect(onPress).toHaveBeenCalledWith(null);
    expect(onChange).toHaveBeenCalledWith('x');
  });
});
