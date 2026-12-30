import { describe, expect, it } from 'vitest';
import { coverPosition, coverStart, croppedHotspot, cropRect, objectPosition } from './image.ts';

describe('objectPosition', () => {
  it('0〜1 を百分率に', () => {
    expect(objectPosition({ x: 0.6, y: 0.35 })).toBe('60% 35%');
    expect(objectPosition({ x: 1 / 3, y: 0 })).toBe('33.3% 0%');
    expect(objectPosition()).toBeUndefined();
  });
});

describe('cropRect・croppedHotspot', () => {
  const crop = { top: 0.1, bottom: 0.1, left: 0.25, right: 0.25 };

  it('割合から元の画像の画素の範囲', () => {
    expect(cropRect(1000, 500, crop)).toEqual({ left: 250, top: 50, width: 500, height: 400 });
  });

  it('見せたい点を切り抜いた後の割合に変換し、範囲の外は端に寄せる', () => {
    expect(croppedHotspot({ x: 0.5, y: 0.5, width: 0.25, height: 0.4 }, crop)).toEqual({ x: 0.5, y: 0.5, width: 0.5, height: 0.5 });
    expect(croppedHotspot({ x: 0.1, y: 0.95 }, crop)).toEqual({ x: 0, y: 1 });
  });
});

describe('coverStart', () => {
  it('見せたい範囲の中心を窓の中央に寄せ、画像の端で止める', () => {
    expect(coverStart(0.5, 0.5)).toBe(0.25);
    expect(coverStart(0.1, 0.5)).toBe(0);
    expect(coverStart(0.95, 0.5)).toBe(0.5);
    expect(coverStart(undefined, 0.6)).toBeCloseTo(0.2);
  });
});

describe('coverPosition', () => {
  const size = { width: 1600, height: 900 };

  it('16:9の画像を正方形の枠に: 見せたい範囲（横50〜90%）が窓に入る位置', () => {
    const hotspot = { x: 0.7, y: 0.5, width: 0.4, height: 0.4 };
    const [x] = coverPosition(hotspot, size, 1)!.split(' ').map((v) => Number.parseFloat(v) / 100);
    const window = 900 / 1600;
    const start = x! * (1 - window);
    expect(start).toBeLessThanOrEqual(0.5);
    expect(start + window).toBeGreaterThanOrEqual(0.9);
  });

  it('枠と同じ向きで余らない軸は中央、枠の比なしは見せたい点の百分率', () => {
    expect(coverPosition({ x: 0.2, y: 0.3 }, size, 16 / 9)).toBe('50% 50%');
    expect(coverPosition({ x: 0.2, y: 0.3 }, size)).toBe('20% 30%');
    expect(coverPosition(undefined, size, 1)).toBeUndefined();
  });
});
