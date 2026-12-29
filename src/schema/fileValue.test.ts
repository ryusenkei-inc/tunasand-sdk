import { describe, expect, it } from 'vitest';
import { fileValueOf } from './file.ts';

describe('fileValueOf', () => {
  it('既存のファイルの ID、URL、インポート元の元の ID を区別し、ほかは invalid', () => {
    expect(['https://a.example/x.png', 'file.png', { id: 'f1', alt: 'a' }, { id: '' }, { $file: 'o1' }, { url: 'http://a.example/x.png', alt: ' 代替 ' }, { url: 'x' }, { file: 'f1' }, null, ['f1']].map(fileValueOf)).toEqual([
      { kind: 'url', url: 'https://a.example/x.png', alt: '' },
      { kind: 'invalid' },
      { kind: 'ref', id: 'f1' },
      { kind: 'invalid' },
      { kind: 'origin', origin: 'o1' },
      { kind: 'url', url: 'http://a.example/x.png', alt: '代替' },
      { kind: 'invalid' },
      { kind: 'invalid' },
      { kind: 'invalid' },
      { kind: 'invalid' },
    ]);
  });
});
