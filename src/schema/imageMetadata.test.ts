import { describe, expect, it } from 'vitest';
import { maskedImage } from './imageMetadata.ts';
import { bytes, exif, gifImage, jpegImage, jpegSegment, pngChunk, pngImage, webpChunk, webpImage, xmp } from './imageMetadata.fixtures.ts';

const latin = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join('');
const maskedBytes = async (b: Uint8Array, mime: string): Promise<Uint8Array | null> => {
  const m = await maskedImage(b, mime);
  if (!m) return null;
  const out = bytes(...m.parts);
  expect(out.length).toBe(m.size);
  return out;
};
const masked = async (b: Uint8Array, mime: string) => {
  const out = await maskedBytes(b, mime);
  return out && latin(out);
};

/** 位置などの、配ってはいけない値の目印 */
const SECRET = 'SECRET-PLACE';
const EXIF = exif({ orientation: 6, artist: 'Taro', copyright: '(c) Taro', make: SECRET, gps: SECRET });
const XMP = xmp({ creator: 'Taro &amp; Hanako', rights: 'R', extra: SECRET });
const XMP_HEAD = 'http://ns.adobe.com/xap/1.0/\0';

describe('JPEG のマスク', () => {
  const build = (...segments: Uint8Array[]) => jpegImage(...segments);

  it('EXIF は向き・作成者・著作権だけの EXIF に書き直す', async () => {
    const out = (await masked(build(jpegSegment(0xe1, 'Exif\0\0', EXIF)), 'image/jpeg'))!;
    expect(out).not.toContain(SECRET);
    for (const kept of ['Exif\0\0MM\0*', '\x01\x12\0\x03\0\0\0\x01\0\x06', 'Taro\0', '(c) Taro\0', 'SCAN-DATA']) expect(out).toContain(kept);
  });

  it('XMP・IPTC・コメント・C2PA・FlashPix・サムネイル・知らない APPn と、末尾の付け足しを落とし、著作権と作成者は残す', async () => {
    const iptc = bytes('8BIM', [4, 4, 0, 0, 0, 0, 0, 25], [0x1c, 2, 80, 0, 4], 'Jiro', [0x1c, 2, 90, 0, 11], SECRET.slice(0, 11), [0]);
    const out = (await masked(bytes(build(jpegSegment(0xe0, 'JFIF\0', [1, 1, 0, 0, 1, 0, 1, 2, 2], SECRET), jpegSegment(0xed, 'Photoshop 3.0\0', iptc), jpegSegment(0xe1, XMP_HEAD, XMP), jpegSegment(0xe1, 'http://ns.adobe.com/xmp/extension/\0', SECRET), jpegSegment(0xeb, 'JP\0\x01jumb c2pa', SECRET), jpegSegment(0xe2, 'MPF\0', SECRET), jpegSegment(0xe2, 'FPXR\0', SECRET), jpegSegment(0xe5, SECRET), jpegSegment(0xfe, SECRET)), 'ftypmp4', SECRET), 'image/jpeg'))!;
    expect(out).not.toMatch(new RegExp(`${SECRET.slice(0, 11)}|jumb|ftypmp4|MPF|8BIM|xap`));
    expect(out).toContain('Taro & Hanako\0');
    expect(out).toContain('JFIF\0\x01\x01\0\0\x01\0\x01\0\0');
    expect(out.endsWith('SCAN-DATA\xff\xd9')).toBe(true);
  });

  it('IPTC だけの作成者も残す', async () => {
    const iptc = bytes('8BIM', [4, 4, 0, 0, 0, 0, 0, 9], [0x1c, 2, 80, 0, 4], 'Jiro', [0]);
    expect(await masked(build(jpegSegment(0xed, 'Photoshop 3.0\0', iptc)), 'image/jpeg')).toContain('Jiro\0');
  });

  it('色のプロファイルと Adobe の色の指定は残す（Adobe の後ろの付け足しは落とす）', async () => {
    const out = (await masked(build(jpegSegment(0xe2, 'ICC_PROFILE\0\x01\x01PROFILE'), jpegSegment(0xee, 'Adobe', [0, 100, 0, 0, 0, 0, 1], SECRET)), 'image/jpeg'))!;
    expect(out).toContain('ICC_PROFILE\0\x01\x01PROFILE');
    expect(out).toContain('\xff\xee\0\x0eAdobe\0d\0\0\0\0\x01\xff');
    expect(out).not.toContain(SECRET);
  });

  it('走査の間のメタ情報も落とす。符号の列の FF00 と再開のマーカーはそのまま', async () => {
    const image = bytes([0xff, 0xd8], jpegSegment(0xc2, [8, 0, 1, 0, 1, 1]), jpegSegment(0xda, [1]), 'A', [0xff, 0, 0xff, 0xd0], 'B', jpegSegment(0xfe, SECRET), jpegSegment(0xda, [1]), 'C', [0xff, 0xd9]);
    const out = (await masked(image, 'image/jpeg'))!;
    expect(out).not.toContain(SECRET);
    expect(out).toContain('A\xff\0\xff\xd0B\xff\xda\0\x03\x01C\xff\xd9');
  });

  it('終わりのない JPEG は、終わりを足して返す', async () => {
    expect((await masked(build().subarray(0, -2), 'image/jpeg'))!.endsWith('SCAN-DATA\xff\xd9')).toBe(true);
  });

  it('著作権の文字: 長さの上限で切り、壊れた文字は残さない。Latin-1 の著作権の記号は読む', async () => {
    const long = (await masked(build(jpegSegment(0xe1, 'Exif\0\0', exif({ artist: 'あ'.repeat(5000) }))), 'image/jpeg'))!;
    expect(long.length).toBeLessThan(1700);
    const text = async (raw: readonly number[]) => masked(build(jpegSegment(0xe1, 'Exif\0\0', exif({ artist: bytes(raw) }))), 'image/jpeg');
    expect(await text([0x8e, 0x52, 0x93, 0x63])).not.toContain('Exif');
    expect(await text([0xa9, 0x20, 0x41, 0x41])).toContain('\xc2\xa9 AA\0');
    expect(await text([0x41, 0x0a, 0x42, 0x42, 0x42])).toContain('A BBB\0');
  });
});

describe('PNG のマスク', () => {
  it('eXIf は書き直し、文字・時刻・C2PA・知らない補助のチャンクと末尾の付け足しを落とす。表示に要るものは残す', async () => {
    const image = bytes(pngImage(pngChunk('iCCP', 'p\0\0ICC'), pngChunk('gAMA', [0, 0, 0, 1]), pngChunk('eXIf', EXIF), pngChunk('tEXt', `Comment\0${SECRET}`), pngChunk('tEXt', `Raw profile type exif\0${SECRET}`), pngChunk('iTXt', 'XML:com.adobe.xmp\0\0\0\0\0', XMP), pngChunk('tIME', [1, 2, 3, 4, 5, 6, 7]), pngChunk('caBX', `jumb ${SECRET}`), pngChunk('prVt', SECRET)), SECRET);
    const out = (await masked(image, 'image/png'))!;
    expect(out).not.toMatch(new RegExp(`${SECRET}|tEXt|iTXt|tIME|caBX|prVt`));
    for (const kept of ['iCCP', 'gAMA', 'PIXELS', 'Taro\0', '\x01\x12\0\x03\0\0\0\x01\0\x06']) expect(out).toContain(kept);
    expect(out.indexOf('eXIf')).toBeLessThan(out.indexOf('IDAT'));
  });

  it('文字のチャンクの Author と Copyright は残す（圧縮したものも）', async () => {
    const deflated = new Uint8Array(await new Response(new Blob(['Zed']).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    const out = (await masked(pngImage(pngChunk('tEXt', 'Author\0Hanako'), pngChunk('zTXt', 'Copyright\0\0', deflated)), 'image/png'))!;
    expect(out).toContain('Hanako\0');
    expect(out).toContain('Zed\0');
  });

  it('書いた eXIf の CRC は正しい', async () => {
    const out = (await maskedBytes(pngImage(pngChunk('eXIf', exif({ artist: 'Taro' }))), 'image/png'))!;
    const at = latin(out).indexOf('eXIf');
    const v = new DataView(out.buffer, out.byteOffset);
    const n = v.getUint32(at - 4);
    // PNG の CRC（1ビットずつの素朴な計算と比べる）
    const crc32 = (b: Uint8Array) => ~b.reduce((c, x) => Array.from({ length: 8 }).reduce<number>((r) => (r & 1 ? 0xedb88320 ^ (r >>> 1) : r >>> 1), c ^ x), ~0) >>> 0;
    expect(crc32(bytes('123456789'))).toBe(0xcbf43926);
    expect(v.getUint32(at + 4 + n)).toBe(crc32(out.subarray(at, at + 4 + n)));
  });

  it('知らない必須のチャンクと、極小のチャンクの数の上限を超えるものは読めない画像', async () => {
    expect(await masked(pngImage(pngChunk('XXXX', '')), 'image/png')).toBeNull();
    expect(await masked(pngImage(bytes('\0\0\0\0tRNS\0\0\0\0'.repeat(70_000))), 'image/png')).toBeNull();
  });

  it('展開が大きすぎる文字は残さない（画像は返す）', async () => {
    const bomb = new Uint8Array(await new Response(new Blob(['a'.repeat(4_000_000)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    expect(await masked(pngImage(pngChunk('zTXt', 'Copyright\0\0', bomb)), 'image/png')).not.toContain('eXIf');
  });
});

describe('WebP のマスク', () => {
  it('EXIF は書き直し、XMP・知らないチャンク・末尾の付け足しを落とす。旗も合わせる', async () => {
    const image = bytes(webpImage(webpChunk('VP8X', [0x2c, 0, 0, 0, 0, 0, 0, 0, 0, 0]), webpChunk('ICCP', 'ICC'), webpChunk('VP8 ', 'PIXELS!'), webpChunk('EXIF', EXIF), webpChunk('XMP ', XMP), webpChunk('C2PA', SECRET)), SECRET);
    const out = (await masked(image, 'image/webp'))!;
    expect(out).not.toMatch(new RegExp(`${SECRET}|XMP |C2PA`));
    for (const kept of ['VP8X\x0a\0\0\0\x28', 'ICCP', 'PIXELS!', 'Taro\0']) expect(out).toContain(kept);
    expect(new DataView(bytes(Uint8Array.from(out, (c) => c.charCodeAt(0))).buffer).getUint32(4, true)).toBe(out.length - 8);
  });

  it('残す値がなければ EXIF の旗も落とす。動きのコマの中の知らないチャンクも落とす', async () => {
    const frame = webpChunk('ANMF', new Uint8Array(16), webpChunk('VP8L', 'FRAME'), webpChunk('EXIF', SECRET));
    const out = (await masked(webpImage(webpChunk('VP8X', [0x0a, 0, 0, 0, 0, 0, 0, 0, 0, 0]), webpChunk('ANIM', [0, 0, 0, 0, 0, 0]), frame, webpChunk('EXIF', exif({ make: SECRET }))), 'image/webp'))!;
    expect(out).not.toMatch(new RegExp(`${SECRET}|EXIF`));
    for (const kept of ['VP8X\x0a\0\0\0\x02', 'ANMF\x1e\0\0\0', 'FRAME']) expect(out).toContain(kept);
  });
});

describe('GIF のマスク', () => {
  it('コメント・文字・知らない拡張・末尾の付け足しを落とし、XMP は著作権と作成者だけに書き直す。繰り返しと色のプロファイルは残す', async () => {
    const sub = (text: string) => bytes([text.length], text);
    const image = bytes(gifImage(bytes([0x21, 0xff, 11], 'NETSCAPE2.0', [3, 1, 0, 0, 0]), bytes([0x21, 0xff, 11], 'ICCRGBG1012', sub('ICC'), [0]), bytes([0x21, 0xfe], sub(SECRET), [0]), bytes([0x21, 0x01], sub(SECRET), [0]), bytes([0x21, 0xff, 11], 'UNKNOWN1234', sub(SECRET), [0]), bytes([0x21, 0xff, 11], 'XMP DataXMP', XMP, Uint8Array.from({ length: 258 }, (_, k) => (k === 0 ? 1 : k === 257 ? 0 : 256 - k)))), SECRET);
    const out = (await masked(image, 'image/gif'))!;
    expect(out).not.toMatch(new RegExp(`${SECRET}|UNKNOWN`));
    for (const kept of ['NETSCAPE2.0', 'ICCRGBG1012', 'GIFPIX', '<rdf:li>Taro &amp; Hanako</rdf:li>', '>R</rdf:li>']) expect(out).toContain(kept);
    expect(out.endsWith('\x3b')).toBe(true);
    // 書き直したものも読める（XMP の終わりが正しい）
    expect(await masked(Uint8Array.from(out, (c) => c.charCodeAt(0)), 'image/gif')).toBe(out);
  });

  it('繰り返しの拡張に付け足した値は落とす', async () => {
    expect(await masked(gifImage(bytes([0x21, 0xff, 11], 'NETSCAPE2.0', [3, 1, 0, 0, SECRET.length], SECRET, [0])), 'image/gif')).not.toContain(SECRET);
  });
});

describe('読めない画像', () => {
  const images = { 'image/jpeg': jpegImage(), 'image/png': pngImage(), 'image/webp': webpImage(webpChunk('VP8 ', 'PIXELS!')), 'image/gif': gifImage() } as const;

  it('形式と中身が違う・受け付けない形式・途中で切れた・画素のない画像は null', async () => {
    for (const [mime, image] of Object.entries(images)) {
      expect([mime, (await masked(image, mime)) !== null]).toEqual([mime, true]);
      for (const other of [...Object.keys(images).filter((m) => m !== mime), 'image/svg+xml', 'image/avif', 'video/mp4', 'text/html']) expect([mime, other, await masked(image, other)]).toEqual([mime, other, null]);
      expect([mime, await masked(image.subarray(0, 20), mime)]).toEqual([mime, null]);
    }
    expect(await masked(new Uint8Array(), 'image/jpeg')).toBeNull();
    expect(await masked(bytes([0xff, 0xd8, 0xff, 0xd9], new Uint8Array(20)), 'image/jpeg')).toBeNull();
  });

  it('先頭のマーカーだけが違うものは、中身の構造が合っても null', async () => {
    for (const [mime, image] of Object.entries(images)) {
      for (const at of mime === 'image/webp' ? [0, 8] : [0, 1]) {
        const other = image.slice();
        other[at] = 0x58;
        expect([mime, at, await masked(other, mime)]).toEqual([mime, at, null]);
      }
    }
  });

  it('どこを壊しても例外にせず、マーカーを出さない', async () => {
    const seeded = { 'image/jpeg': jpegImage(jpegSegment(0xe1, 'Exif\0\0', EXIF)), 'image/png': pngImage(pngChunk('eXIf', EXIF)), 'image/webp': webpImage(webpChunk('VP8X', new Uint8Array(10)), webpChunk('VP8 ', 'PIXELS!'), webpChunk('EXIF', EXIF)) } as const;
    for (const [mime, image] of Object.entries(seeded)) {
      for (let i = 0; i < image.length; i++) {
        const broken = image.slice();
        broken[i] = broken[i]! ^ 0x80;
        await maskedImage(broken, mime);
        await maskedImage(image.subarray(0, i), mime);
      }
    }
  });
});
