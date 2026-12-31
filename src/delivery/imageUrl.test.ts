import { describe, expect, it } from 'vitest';
import { signMediaUrl } from '../schema/fileSignature.ts';
import { rectParam, withImageParams } from './imageUrl.ts';

const BASE = 'https://p.files.example/0193a1e1-a7a0-7000-8000-0000000000b2';

describe('withImageParams', () => {
  it('変換のクエリを足し、ほかのクエリは残すこと', () => {
    expect(withImageParams(`${BASE}?x=1`, { w: '640', fit: 'cover', auto: 'format', rect: rectParam({ left: 10.4, top: 0, width: 400, height: 400 }) })).toBe(`${BASE}?x=1&w=640&fit=cover&auto=format&rect=10%2C0%2C400%2C400`);
  });
  it('範囲が exact の署名つきの URL には足さず、any の署名つきの URL には足すこと', async () => {
    const secret = 'k'.repeat(32);
    expect(() => withImageParams(`${BASE}?sig=${'a'.repeat(64)}`, { w: '10' })).toThrow('exact_signed_url');
    const exact = await signMediaUrl(BASE, secret);
    expect(() => withImageParams(exact, { w: '10' })).toThrow('exact_signed_url');
    expect(withImageParams(await signMediaUrl(BASE, secret, { scope: 'any' }), { w: '10' })).toContain('w=10');
  });
});
