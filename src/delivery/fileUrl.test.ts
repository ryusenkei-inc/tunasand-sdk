import { describe, expect, it } from 'vitest';
import { mediaUrlIn, parseMediaPath } from './fileUrl.ts';

const ID = '0193a1e1-a7a0-7000-8000-0000000000a1';

describe('配信の URL', () => {
  it('パスは実体の ID だけで、解析で同じ ID に戻ること', () => {
    expect(parseMediaPath(new URL(mediaUrlIn('https://{project}.files.example', 'abc', ID)!).pathname)).toEqual({ id: ID });
  });

  it('旧い形、派生の予約、任意の名前、ID でないパスは null であること', () => {
    for (const path of ['/', `/images/p/${ID}-800x600.png`, `/${ID}/`, `/${ID}/_/hls.m3u8`, `/${ID}/name.png`, `/${ID}.png`, `/${ID.toUpperCase()}`, '/.media-signing', `/.published/${ID}`, `//${ID}`, '/img1']) expect([path, parseMediaPath(path)]).toEqual([path, null]);
  });

  it('オリジンのひな形のプロジェクトを置き換え、プロジェクトの場所のないひな形と ID の形でない値は null であること', () => {
    expect(mediaUrlIn('https://{project}.files.example/', 'abc', ID)).toBe(`https://abc.files.example/${ID}`);
    expect(mediaUrlIn('https://files.example', 'abc', ID)).toBeNull();
    expect(mediaUrlIn('https://{project}.files.example', 'evil.example/x', ID)).toBeNull();
    expect(mediaUrlIn('https://{project}.files.example', 'abc', '../x')).toBeNull();
    expect(mediaUrlIn('https://{project}.files.example', 'abc', '.media-signing')).toBeNull();
  });
});
