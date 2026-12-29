import { describe, expect, it } from 'vitest';
import { imageParamsKey, imageParamsOf, isMediaId, mediaPathOf, mediaUrlAt, mediaUrlIn, parseMediaPath, withImageParams } from './mediaUrl.ts';

describe('実体の ID', () => {
  it('英数字・ハイフン・アンダーラインだけ（保存先のほかのキーと区切りを含む値は不可）', () => {
    expect(['6e40d6fd-4763-4b6f-9145-10f2a375267f', 'a_b'].map(isMediaId)).toEqual([true, true]);
    expect(['.media-signing', 'private/x', '', 'a.png'].map(isMediaId)).toEqual([false, false, false, false]);
  });
});

const ID = '0193a1e1-a7a0-7000-8000-0000000000a1';

describe('配信の URL', () => {
  it('パスは実体の ID だけ、解析で同じ ID に戻る', () => {
    expect(mediaPathOf(ID)).toBe(`/${ID}`);
    expect(parseMediaPath(`/${ID}`)).toEqual({ id: ID });
  });

  it('旧い形、派生の予約、任意の名前、ID でないパスは null', () => {
    for (const path of ['/', `/images/p/${ID}-800x600.png`, `/videos/p/${ID}.mp4`, `/files/p/${ID}.pdf`, `/${ID}/`, `/${ID}/_/`, `/${ID}/_/hls.m3u8`, `/${ID}/name.png`, `/${ID}.png`, `/${ID.toUpperCase()}`, '/.media-signing', `/.published/${ID}`, `//${ID}`, '/img1']) expect([path, parseMediaPath(path)]).toEqual([path, null]);
  });

  it('オリジンのひな形のプロジェクトを置き換える。プロジェクトの場所のないひな形と、ID の形でない値は null', () => {
    expect(mediaUrlIn('https://{project}.files.example/', 'abc', ID)).toBe(`https://abc.files.example/${ID}`);
    expect(mediaUrlIn('https://files.example', 'abc', ID)).toBeNull();
    expect(mediaUrlIn('https://{project}.files.example', 'evil.example/x', ID)).toBeNull();
    expect(mediaUrlIn('https://{project}.files.example', 'abc', '../x')).toBeNull();
    expect(mediaUrlAt('https://{project}.files.example', 'abc', `/images/p/${ID}-1x1.png`)).toBeNull();
  });
});

describe('画像の変換のクエリ', () => {
  it('設定と解析で同じ値、ほかのクエリは残す', () => {
    const url = withImageParams('https://cdn.example/a?x=1', { w: 640, rect: { left: 10.4, top: 0, width: 400, height: 400 }, auto: 'format', fit: 'cover' });
    expect(url).toBe('https://cdn.example/a?x=1&w=640&auto=format&fit=cover&rect=10%2C0%2C400%2C400');
    expect(imageParamsOf(new URL(url).searchParams)).toEqual({ w: 640, auto: 'format', fit: 'cover', rect: { left: 10, top: 0, width: 400, height: 400 } });
    expect(imageParamsOf(new URLSearchParams())).toEqual({});
  });

  it('範囲の外・不明な値は null', () => {
    for (const q of ['w=0', 'w=5000', 'h=1.5', 'q=101', 'fit=fill', 'fm=gif', 'auto=compress', 'rect=1,2,3', 'rect=0,0,0,10']) expect([q, imageParamsOf(new URLSearchParams(q))]).toEqual([q, null]);
  });

  it('変換の鍵: クエリの順と知らないクエリによらず同じ', () => {
    const key = (q: string) => imageParamsKey(imageParamsOf(new URLSearchParams(q))!);
    expect(key('rect=1,2,3,4&w=10&x=1&fit=cover')).toBe('w=10&fit=cover&rect=1,2,3,4');
    expect(key('fit=cover&w=010&utm=a&rect=1,2,3,4')).toBe(key('rect=1,2,3,4&w=10&x=1&fit=cover'));
    expect(key('w=10')).not.toBe(key('w=11'));
  });
});
