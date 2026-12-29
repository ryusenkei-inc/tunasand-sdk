import { describe, expect, test } from 'vitest';
import { formRequestOf, PortFileReference } from './files.ts';

describe('formRequestOf', () => {
  test('参照がなければ部分を FormData の本体にすること', async () => {
    const init = await formRequestOf([{ name: 'model', value: 'm' }, { name: 'file', file: new File(['hi'], 'a.wav', { type: 'audio/wav' }) },
      { name: 'typed', file: new Blob(['x']), filename: 'b.mp3', type: 'audio/mpeg' }]);
    const form = init.body as FormData;
    const [file, typed] = [form.get('file') as File, form.get('typed') as File];
    expect([init.parts, form.get('model'), file.name, await file.text(), typed.name, typed.type]).toEqual([undefined, 'm', 'a.wav', 'hi', 'b.mp3', 'audio/mpeg']);
  });

  test('参照があれば本体を付けず、参照とファイルのバイトを部分にすること', async () => {
    const init = await formRequestOf([
      { name: 'model', value: 'm' },
      { name: 'file', file: new PortFileReference('r1', 'audio/mpeg', 30), filename: 'a.mp3' },
      { name: 'mask', file: new Blob([new Uint8Array([1, 2])], { type: 'image/png' }) },
      { name: 'typed', file: new PortFileReference('r2', '', 1), type: 'audio/wav' },
    ]);
    expect(init).toEqual({ parts: [
      { name: 'model', value: 'm' },
      { name: 'file', filename: 'a.mp3', type: 'audio/mpeg', ref: 'r1' },
      { name: 'mask', filename: null, type: 'image/png', bytes: new Uint8Array([1, 2]) },
      { name: 'typed', filename: null, type: 'audio/wav', ref: 'r2' },
    ] });
  });
});
