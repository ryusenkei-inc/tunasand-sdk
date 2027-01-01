import { describe, expect, it } from 'vitest';
import { BRIDGE_RESULT_READERS, bridgeContextOf, bridgeErrorOf, bridgeEventOf } from './received.ts';

const CONTEXT = {
  version: 2,
  project: 'p',
  embed: { id: 'e', label: 'app' },
  slot: 'record.panel',
  collection: 'c',
  record: null,
  path: '',
  records: [],
  account: { id: 'a' },
  locale: 'ja',
  region: { currency: 'jpy', timeZone: 'Asia/Tokyo' },
  theme: { scheme: 'light', tokens: { accent: '#000' } },
  dialog: null,
};

describe('host から届いた値の形', () => {
  it('握手の文脈を組み、知らない運びの形は除き、形の違う文脈は null にすること', () => {
    expect(bridgeContextOf(CONTEXT)).toEqual(CONTEXT);
    expect(bridgeContextOf({ ...CONTEXT, remote: { screen: 'page:a', formats: ['remote-dom-1', 'remote-dom-9'], images: [] } })?.remote).toEqual({ screen: 'page:a', formats: ['remote-dom-1'], images: [] });
    for (const bad of [null, { ...CONTEXT, slot: 'nowhere' }, { ...CONTEXT, records: [1] }, { ...CONTEXT, theme: { scheme: 'dim', tokens: {} } }, { ...CONTEXT, dialog: 'x' }]) expect(bridgeContextOf(bad)).toBeNull();
  });

  it('知らせは種類ごとの形に合うときだけ返し、知らない種類は null にすること', () => {
    expect(bridgeEventOf('route', { path: 'a' })).toEqual({ name: 'route', data: { path: 'a' } });
    expect(bridgeEventOf('invoke', { handler: 'h', value: { item: 'i', list: 'l', index: 0 } })).toEqual({ name: 'invoke', data: { handler: 'h', value: { item: 'i', list: 'l', index: 0 } } });
    expect(bridgeEventOf('route', { path: 1 })).toBeNull();
    expect(bridgeEventOf('invoke', { handler: 'h', value: { unknown: true } })).toBeNull();
    expect(bridgeEventOf('other', {})).toBeNull();
  });

  it('依頼の返事は種類ごとの形で読み、形が違えば undefined、値のない依頼は null にすること', () => {
    expect(BRIDGE_RESULT_READERS.confirm({ confirmed: true })).toEqual({ confirmed: true });
    expect(BRIDGE_RESULT_READERS.confirm({ confirmed: 'yes' })).toBeUndefined();
    expect(BRIDGE_RESULT_READERS.can({ allowed: ['admin', 'nowhere'] })).toBeUndefined();
    expect(BRIDGE_RESULT_READERS.resize(undefined)).toBeNull();
  });

  it('知らない失敗の理由は failed にすること', () => {
    expect([bridgeErrorOf('forbidden'), bridgeErrorOf('other'), bridgeErrorOf(undefined)]).toEqual(['forbidden', 'failed', 'failed']);
  });
});
