import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Bridge } from '../bridge/port.ts';
import { screenElement, useValues } from './bridge.ts';
import { screenQueryClient } from './query.ts';

/** 橋渡しの代わり（values は最後に受けた値） */
const bridgeOf = (values: Bridge['values']): Bridge => ({ values, on: () => () => undefined }) as unknown as Bridge;

function Title() {
  const values = useValues();
  return createElement('p', null, values === null ? '未受信' : String(values.title));
}

describe('remote DOM の画面の値（useValues）', () => {
  it('描画の前に受けた値を最初の描画で読めること', () => {
    expect(renderToStaticMarkup(screenElement(bridgeOf({ title: '最初' }), Title, screenQueryClient()))).toBe('<p>最初</p>');
  });

  it('値をまだ受けていない画面は null を読むこと', () => {
    expect(renderToStaticMarkup(screenElement(bridgeOf(null), Title, screenQueryClient()))).toBe('<p>未受信</p>');
  });

  it('画面の外の useValues は失敗すること', () => {
    expect(() => renderToStaticMarkup(createElement(Title))).toThrow('outside of a remote screen');
  });
});
