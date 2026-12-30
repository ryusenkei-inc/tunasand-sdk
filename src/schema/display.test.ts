import { describe, expect, it } from 'vitest';
import type { Collection, FieldDef } from './collection.ts';
import { labelKeysOf, recordLabelOf, summaryFieldsOf, valueText } from './display.ts';

const ID = '01900000-0000-7000-8000-0000000000a1';

const LOG: Collection = {
  id: '01900000-0000-7000-8000-0000000000a2',
  slug: 'log',
  label: '送信の記録',
  fields: [
    { key: 'end_user', label: '宛先', type: 'end_user' },
    { key: 'origin', label: '起点', type: 'select', options: [{ value: 'staff', label: '画面から' }] },
    { key: 'sent_on', label: '送信の日', type: 'date' },
  ],
};

describe('レコードの表示名', () => {
  it('題の項目がなければコレクションの名前と作成の日付になり、ID を含まないこと', () => {
    const label = recordLabelOf(LOG, { _id: ID, end_user: ID, _created_at: '2026-12-15T16:00:00Z' }, { timeZone: 'Asia/Tokyo' });
    expect(label).toBe('送信の記録 2026/12/16');
    expect(label).not.toContain(ID);
  });

  it('題の項目に値があればその値になること', () => {
    const titled: Collection = { ...LOG, fields: [...LOG.fields, { key: 'memo', label: 'メモ', type: 'text' }], title_field: 'memo' };
    expect(recordLabelOf(titled, { memo: '再送', _created_at: '2026-12-15T16:00:00Z' })).toBe('再送');
  });

  it('雛形があれば項目の値で埋め、値がすべて空なら名前と日付になること', () => {
    const templated: Collection = { ...LOG, label_template: '{origin}（{sent_on}）' };
    expect(recordLabelOf(templated, { origin: 'staff', sent_on: '2026-12-01' })).toBe('画面から（2026/12/01）');
    expect(recordLabelOf(templated, { _created_at: '2026-12-15T16:00:00Z' }, { timeZone: 'Asia/Tokyo' })).toBe('送信の記録 2026/12/16');
    expect(labelKeysOf(templated)).toEqual(['origin', 'sent_on']);
  });
});

describe('値の表示の文字', () => {
  const ref: FieldDef = { key: 'course', label: '講座', type: 'reference', to: LOG.id };

  it('参照の項目の値は参照先の表示名になり、表示名がなければ ID を出さないこと', () => {
    expect(valueText(ref, { _id: ID, _slug: 'a', _label: '入門' })).toBe('入門');
    expect(valueText(ref, { _id: ID, _slug: 'a' })).toBe('');
    expect(valueText(ref, ID)).toBe('');
    expect(valueText(ref, ID, { names: (kind, id) => (kind === 'reference' && id === ID ? '入門' : undefined) })).toBe('入門');
  });

  it('人とチャネルの値は名前で引き、引けなければ空になること', () => {
    expect(valueText({ key: 'end_user', label: '人', type: 'end_user' }, ID)).toBe('');
    expect(valueText({ key: 'channel', label: 'チャネル', type: 'channel' }, ID, { names: () => 'LINE' })).toBe('LINE');
  });

  it('選択肢は表示名、複数の値は区切りで連結し、まとまりは空になること', () => {
    const tags: FieldDef = { key: 'tags', label: 'タグ', type: 'select', multiple: true, options: [{ value: 'a', label: '会員' }, { value: 'b', label: '休会' }] };
    expect(valueText(tags, ['a', 'b'])).toBe('会員、休会');
    expect(valueText({ key: 'rows', label: '行', type: 'object', fields: [] }, [{ x: 1 }])).toBe('');
    expect(valueText({ key: 'ok', label: '済み', type: 'boolean' }, true)).toBe('✓');
  });
});

describe('要約の項目', () => {
  it('題の項目と機械の識別子（machine_id と外部 ID の項目）を選ばないこと', () => {
    const mail: Collection = {
      ...LOG,
      title_field: 'subject',
      fields: [
        { key: 'message_id', label: 'Message-ID', type: 'text', machine_id: true },
        { key: 'customer', label: '顧客の ID', type: 'text', external_id: true },
        { key: 'subject', label: '件名', type: 'text' },
        { key: 'from', label: '差出人', type: 'text' },
      ],
    };
    expect(summaryFieldsOf(mail).map((f) => f.key)).toEqual(['from']);
  });

  it('アプリが書く項目（app_written）を選ばないこと', () => {
    const runs: Collection = { ...LOG, title_field: 'name', fields: [{ key: 'name', label: '名前', type: 'text' }, { key: 'person', label: '人', type: 'text' }, { key: 'next_at', label: '次の時刻', type: 'datetime', app_written: true }, { key: 'note', label: 'メモ', type: 'text' }] };
    expect(summaryFieldsOf(runs).map((f) => f.key)).toEqual(['person', 'note']);
  });
});

describe('金額の表示の文字', () => {
  const price: FieldDef = { key: 'price', label: '価格', type: 'money' };

  it('金額は Intl の通貨の書式にし、形の合わない値は空にすること', () => {
    expect(valueText(price, { amount: 9800, currency: 'jpy' })).toBe('￥9,800');
    expect(valueText(price, { amount: -9800, currency: 'jpy' })).toBe('-￥9,800');
    expect(valueText(price, { amount: 9850, currency: 'usd' }, { locale: 'en' })).toBe('$98.50');
    expect(valueText(price, '9800')).toBe('');
  });
});
