/* マスクの試験の画像（自作。構造だけで、画素は読めない文字） */

type Piece = string | readonly number[] | Uint8Array;

/** 並べたバイト列（文字は Latin-1） */
export function bytes(...pieces: readonly Piece[]): Uint8Array<ArrayBuffer> {
  const all = pieces.map((p) => (typeof p === 'string' ? Uint8Array.from(p, (c) => c.charCodeAt(0)) : Uint8Array.from(p)));
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  all.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}

/** EXIF（リトルエンディアン。make と gps は配らない項目、gps は IFD0 の外の値） */
export function exif({ orientation, artist, copyright, make, gps }: Readonly<{ orientation?: number; artist?: string | Uint8Array; copyright?: string; make?: string; gps?: string }>): Uint8Array {
  const text = (v: string | Uint8Array) => bytes(typeof v === 'string' ? new TextEncoder().encode(v) : v, [0]);
  const entries = [...(make ? [[0x010f, text(make)] as const] : []), ...(artist ? [[0x013b, text(artist)] as const] : []), ...(copyright ? [[0x8298, text(copyright)] as const] : [])];
  const count = entries.length + (orientation ? 1 : 0);
  let at = 8 + 2 + count * 12 + 4;
  const head = new Uint8Array(at);
  const v = new DataView(head.buffer);
  head.set([0x49, 0x49, 42, 0, 8]);
  v.setUint16(8, count, true);
  let e = 10;
  if (orientation) {
    v.setUint16(e, 0x0112, true);
    v.setUint16(e + 2, 3, true);
    v.setUint32(e + 4, 1, true);
    v.setUint16(e + 8, orientation, true);
    e += 12;
  }
  for (const [tag, value] of entries) {
    v.setUint16(e, tag, true);
    v.setUint16(e + 2, 2, true);
    v.setUint32(e + 4, value.length, true);
    v.setUint32(e + 8, at, true);
    at += value.length;
    e += 12;
  }
  return bytes(head, ...entries.map(([, value]) => value), gps ?? '');
}

/** XMP（extra は配らない項目） */
export const xmp = ({ creator, rights, extra }: Readonly<{ creator: string; rights: string; extra: string }>): Uint8Array =>
  bytes(`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description exif:GPSLatitude="${extra}"><dc:creator><rdf:Seq><rdf:li>${creator}</rdf:li></rdf:Seq></dc:creator><dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${rights}</rdf:li></rdf:Alt></dc:rights></rdf:Description></rdf:RDF></x:xmpmeta>`);

/** JPEG のセグメント */
export function jpegSegment(marker: number, ...pieces: readonly Piece[]): Uint8Array {
  const body = bytes(...pieces);
  return bytes([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff], body);
}

/** JPEG（量子化の表・フレーム・走査1つ） */
export const jpegImage = (...segments: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => bytes([0xff, 0xd8], ...segments, jpegSegment(0xdb, [0, 1]), jpegSegment(0xc0, [8, 0, 1, 0, 1, 1]), jpegSegment(0xda, [1]), 'SCAN-DATA', [0xff, 0xd9]);

/** PNG のチャンク（CRC は見ないので0） */
export function pngChunk(type: string, ...pieces: readonly Piece[]): Uint8Array {
  const body = bytes(...pieces);
  return bytes([body.length >>> 24, (body.length >> 16) & 0xff, (body.length >> 8) & 0xff, body.length & 0xff], type, body, [0, 0, 0, 0]);
}

/** PNG（chunks は IHDR と IDAT の間） */
export const pngImage = (...chunks: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => bytes([0x89], 'PNG\r\n\x1a\n', pngChunk('IHDR', new Uint8Array(13)), ...chunks, pngChunk('IDAT', 'PIXELS'), pngChunk('IEND'));

/** RIFF のチャンク */
export function webpChunk(type: string, ...pieces: readonly Piece[]): Uint8Array {
  const body = bytes(...pieces);
  return bytes(type, [body.length & 0xff, (body.length >> 8) & 0xff, 0, 0], body, body.length & 1 ? [0] : []);
}

/** WebP */
export function webpImage(...chunks: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const body = bytes('WEBP', ...chunks);
  return bytes('RIFF', [body.length & 0xff, (body.length >> 8) & 0xff, 0, 0], body);
}

/** GIF（blocks は画像の前） */
export const gifImage = (...blocks: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => bytes('GIF89a', [1, 0, 1, 0, 0, 0, 0], ...blocks, [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 6], 'GIFPIX', [0, 0x3b]);
