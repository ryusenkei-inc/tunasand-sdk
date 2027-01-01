import { describe, expect, it } from 'vitest';
import { richTextToHtml } from '../../delivery/richTextHtml.ts';
import { type ScreenKitElement, type ScreenKitWindow, screenKit } from './kit.ts';

type FakeElement = ScreenKitElement & { tag: string; attributes: Record<string, string>; innerHTML: string };

const elementOf = (tag: string): FakeElement => {
  const node: FakeElement = {
    tag,
    attributes: {},
    innerHTML: '',
    setAttribute: (name, value) => void (node.attributes[name] = value),
    append: () => undefined,
    replaceChildren: () => undefined,
    addEventListener: () => undefined,
    focus: () => undefined,
  };
  return node;
};

const created: FakeElement[] = [];
const win: ScreenKitWindow = {
  document: {
    documentElement: { lang: 'ja', style: { setProperty: () => undefined }, getBoundingClientRect: () => ({ height: 0 }) },
    body: {},
    getElementById: () => null,
    createElement: (tag) => {
      const node = elementOf(tag);
      created.push(node);
      return node;
    },
  },
};

describe('画面の部品', () => {
  it('本文の要素は div.body に、サーバーが描いた本文の HTML をそのまま入れること', () => {
    const html = richTextToHtml([{ type: 'paragraph', content: ['<script>x</script>'] }], { image: () => null });
    screenKit(win, 'app', () => undefined).bodyOf(html);
    expect(created.at(-1)).toMatchObject({ tag: 'div', attributes: { class: 'body' }, innerHTML: html });
    expect(html).not.toContain('<script>');
  });
});
