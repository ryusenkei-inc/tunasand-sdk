import { describe, expect, it } from 'vitest';
import { mapBodyMedia } from './media.ts';

const replaced = (body: unknown) => mapBodyMedia(body, () => 'M');
const ref = { id: 'f1' };

describe('mapBodyMedia', () => {
  it('画像とファイルのブロック、gallery の各画像、link-card の画像を置き換える', () => {
    expect(replaced([{ type: 'image', file: ref, alt: '代' }, { type: 'file', file: ref }, { type: 'component', name: 'gallery', props: { items: [{ file: ref, caption: '1' }, { file: ref }] } }, { type: 'component', name: 'link-card', props: { href: 'https://example.com/', image: ref } }, { type: 'component', name: 'link-card', props: { ref: 'a/b', image: ref } }])).toEqual([
      { type: 'image', file: 'M', alt: '代' },
      { type: 'file', file: 'M' },
      { type: 'component', name: 'gallery', props: { items: [{ file: 'M', caption: '1' }, { file: 'M' }] } },
      { type: 'component', name: 'link-card', props: { href: 'https://example.com/', image: 'M' } },
      { type: 'component', name: 'link-card', props: { ref: 'a/b', image: 'M' } },
    ]);
  });

  it('検査に通らないほかの値があっても、参照の位置は置き換える', () => {
    expect(replaced([{ type: 'component', name: 'gallery', props: { items: [{ file: ref, caption: 1 }] } }])).toEqual([{ type: 'component', name: 'gallery', props: { items: [{ file: 'M', caption: 1 }] } }]);
  });

  it('型の位置でない参照、ほかのブロック、宣言した部品の props、文字はそのまま', () => {
    const body = [
      { type: 'code', code: JSON.stringify(ref), media: ref },
      { type: 'paragraph', content: ['{"file":"f1"}', { text: 'x', media: ref }] },
      { type: 'image', alt: ref },
      { type: 'component', name: 'gallery', props: { items: ref, media: ref } },
      { type: 'component', name: 'speech', props: { text: 'x', media: ref } },
      { type: 'component', name: 'Custom', props: { file: ref, image: ref, items: [{ file: ref }] } },
      null,
      'x',
    ];
    expect(replaced(body)).toEqual(body);
    expect(replaced(JSON.stringify([{ type: 'image', file: ref }]))).toBe(JSON.stringify([{ type: 'image', file: ref }]));
  });
});
