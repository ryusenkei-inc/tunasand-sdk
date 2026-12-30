import type { DeliveredFile } from '../schema/index.ts';
import { describe, expect, it } from 'vitest';
import { mediaOf, mediaUrlOf } from './media.ts';

const file = (id: string): DeliveredFile => ({ id, kind: 'image', media_type: 'image/png', size: 1, url: null, audience: 'public', width: 10, height: 10, alt: '' });
const media = mediaOf('/media');
const shown = (id: string) => ({ kind: 'image', src: `/media/${id}`, width: 10, height: 10, alt: '' });

describe('mediaOf', () => {
  const img: DeliveredFile = { id: 'img-1', kind: 'image', media_type: 'image/png', size: 1, url: null, audience: 'public', width: 1600, height: 800, alt: 'アイキャッチ', hotspot: { x: 0.3, y: 0.4 }, crop: { top: 0, bottom: 0.5, left: 0.25, right: 0.25 } };
  const imageUrl = (src: string, r?: { left: number; top: number; width: number; height: number }) => (r ? `${src}?trim=${r.left},${r.top},${r.width},${r.height}` : `${src}?auto`);
  it('切り抜きがある画像は、imageUrl で切り抜いた URL・寸法・見せたい点（imageUrl なしは元の画像のまま）', () => {
    expect(mediaOf('/media', imageUrl)(img)).toEqual({ kind: 'image', src: '/media/img-1?trim=400,0,800,400', width: 800, height: 400, alt: 'アイキャッチ', hotspot: { x: 0.1, y: 0.8 } });
    expect(media(img)).toEqual({ kind: 'image', src: '/media/img-1', width: 1600, height: 800, alt: 'アイキャッチ', hotspot: { x: 0.3, y: 0.4 } });
  });
  it('切り抜きのない画像も imageUrl の URL、動画の実体は元の URL のまま（代わりの画像は変換）', () => {
    expect(mediaOf('/media', imageUrl)(file('img'))).toEqual({ ...shown('img'), src: '/media/img?auto' });
    expect(mediaOf('/media', imageUrl)({ ...file('v'), kind: 'video', poster: file('p') })).toEqual({ ...shown('v'), kind: 'video', poster: { src: '/media/p?auto', width: 10, height: 10, alt: '' } });
  });
  it('実体の url: その URL、切り抜きは既定でクエリ rect（imageUrl の指定が優先）', () => {
    const url = 'https://p.files.example/0193a1e1-a7a0-7000-8000-0000000000b2';
    expect(media({ ...img, url })).toEqual({ kind: 'image', src: `${url}?rect=400%2C0%2C800%2C400`, width: 800, height: 400, alt: 'アイキャッチ', hotspot: { x: 0.1, y: 0.8 } });
    expect(media({ ...file('a'), url })).toEqual({ ...shown('a'), src: url });
    expect(mediaOf('/media', imageUrl)({ ...file('a'), url })).toEqual({ ...shown('a'), src: `${url}?auto` });
  });
  it('動画は代わりの画像つき、代わりの画像が見つからなければ画像、null はなし', () => {
    expect(media({ ...file('v'), kind: 'video', poster: file('p') })).toEqual({ ...shown('v'), kind: 'video', poster: { src: '/media/p', width: 10, height: 10, alt: '' } });
    expect(media({ ...file('v'), kind: 'video', poster: null })).toEqual(shown('v'));
    expect(media(null)).toBeUndefined();
  });
});

describe('実体の ID から配信の URL（mediaUrlOf）', () => {
  const UUID = '0193a1e1-a7a0-7000-8000-0000000000a1';
  const P = '01jegy39x0e008000000000051';
  const A = '0193a1e1-a7a0-7000-8000-0000000000b2';
  it('ホスト名のプロジェクトは base32、パスは実体の UUID だけ。プロジェクトの UUID の形、ID でない値、ひな形でないオリジンは null', () => {
    const origin = 'https://{project}.tunasandusercontent.com';
    expect(mediaUrlOf(origin, { project: P, id: A })).toBe(`https://${P}.tunasandusercontent.com/${A}`);
    expect(mediaUrlOf(origin, { project: UUID, id: A })).toBeNull();
    expect(mediaUrlOf(origin, { project: P, id: P })).toBeNull();
    expect(mediaUrlOf('https://cdn.example', { project: P, id: A })).toBeNull();
  });
});
