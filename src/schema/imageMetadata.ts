/* 画像に埋め込まれたメタ情報のマスク（設計は docs の design/data のファイルのメタ情報）
   作り方: 表示に要る構造だけを列挙して写し、ファイルを組み直す。列挙にない構造（知らない項目、C2PA、サムネイル、末尾の付け足し）は写さない
   - 画素の符号はそのまま写し、復号しない
   - 残す値: 向き、色のプロファイル、著作権と作成者（EXIF・XMP・IPTC・PNG の文字から読み、最小の EXIF に書き直す。GIF は XMP）
   - 著作権と作成者の文字は、長さの上限で切り、UTF-8 として読めないものは残さない
   読めない・壊れた・構造の数が上限を超える画像は null（呼び出し側は、マスクなしで返さない）
   対象外: 画素の中に隠した値、動画と文書 */

/** 配る項目のまとまりの既定（向きと色のプロファイルは常に残し、ほかのまとまりは配らない） */
export const DELIVERED_METADATA_DEFAULT = ['copyright', 'creator'] as const;

/** マスクした画像（parts は並べると1つのファイル、元のバイト列の部分参照を含む） */
export type MaskedImage = Readonly<{ parts: readonly Uint8Array[]; size: number }>;

/** 1つの画像の構造（チャンク、セグメント、ブロック）の数の上限 */
const STRUCTURES_MAX = 65_536;

/** 著作権と作成者の文字の長さの上限（文字） */
const TEXT_MAX = 512;

/** メタ情報として読む1つの構造の大きさの上限（展開の後も、バイト） */
const READ_MAX = 256 * 1024;

/** メタ情報として読む構造の数の上限 */
const READS_MAX = 16;

type Kept = { orientation?: number; creator?: string; copyright?: string };

class Unreadable extends Error {}
const refuse = (): never => {
  throw new Unreadable('image_unreadable');
};

const utf8 = new TextEncoder();
const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const ascii = (b: Uint8Array, at: number, n: number): string => String.fromCharCode(...b.subarray(at, at + n));
const startsWith = (b: Uint8Array, at: number, text: string) => ascii(b, at, text.length) === text;

/** 出す文字（制御の文字を除き、長さの上限で切る。欠けた文字を含むものは出さない） */
function cleanText(text: string): string | undefined {
  if (!text.isWellFormed() || text.includes('\uFFFD')) return undefined;
  const clean = [...text.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').trim()].slice(0, TEXT_MAX).join('').trim();
  return clean || undefined;
}

/** バイト列の文字（UTF-8 だけ。UTF-8 でなくても、ASCII と Latin-1 の著作権の記号だけなら読む） */
function textOf(bytes: Uint8Array): string | undefined {
  try {
    return cleanText(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes));
  } catch {
    return bytes.every((x) => x < 0x80 || x === 0xa9) ? cleanText(String.fromCharCode(...bytes.subarray(0, TEXT_MAX * 4))) : undefined;
  }
}

const EXIF_ORIENTATION = 0x0112;
const EXIF_ARTIST = 0x013b;
const EXIF_COPYRIGHT = 0x8298;

/** EXIF（TIFF の並び）の最初の IFD から読む */
function readExif(t: Uint8Array): Kept {
  if (t.length < 8) return {};
  const le = startsWith(t, 0, 'II');
  const v = viewOf(t);
  const ifd = v.getUint32(4, le);
  if (ifd + 2 > t.length) return {};
  const found: Kept = {};
  const count = v.getUint16(ifd, le);
  for (let n = 0; n < count; n++) {
    const e = ifd + 2 + n * 12;
    if (e + 12 > t.length) break;
    const [tag, type, length] = [v.getUint16(e, le), v.getUint16(e + 2, le), v.getUint32(e + 4, le)];
    if (tag === EXIF_ORIENTATION && type === 3) {
      const value = v.getUint16(e + 8, le);
      if (value >= 1 && value <= 8) found.orientation = value;
    } else if ((tag === EXIF_ARTIST || tag === EXIF_COPYRIGHT) && (type === 2 || type === 129)) {
      const at = length <= 4 ? e + 8 : v.getUint32(e + 8, le);
      if (at + length > t.length || length > READ_MAX) continue;
      const text = textOf(t.subarray(at, at + length));
      if (text) found[tag === EXIF_ARTIST ? 'creator' : 'copyright'] = text;
    }
  }
  return found;
}

/** 残す値だけの EXIF（残す値がなければ null） */
function exifOf({ orientation, creator, copyright }: Kept): Uint8Array<ArrayBuffer> | null {
  const texts = [[EXIF_ARTIST, creator], [EXIF_COPYRIGHT, copyright]].flatMap(([tag, text]) => (text ? [{ tag: tag as number, bytes: utf8.encode(`${text}\0`) }] : []));
  const turned = orientation !== undefined && orientation !== 1;
  const count = texts.length + (turned ? 1 : 0);
  if (!count) return null;
  let at = 8 + 2 + count * 12 + 4;
  const out = new Uint8Array(at + texts.reduce((n, { bytes }) => n + (bytes.length > 4 ? bytes.length + (bytes.length & 1) : 0), 0));
  const v = viewOf(out);
  out.set([0x4d, 0x4d, 0, 42, 0, 0, 0, 8]);
  v.setUint16(8, count);
  let e = 10;
  if (turned) {
    v.setUint16(e, EXIF_ORIENTATION);
    v.setUint16(e + 2, 3);
    v.setUint32(e + 4, 1);
    v.setUint16(e + 8, orientation!);
    e += 12;
  }
  for (const { tag, bytes } of texts) {
    v.setUint16(e, tag);
    v.setUint16(e + 2, 2);
    v.setUint32(e + 4, bytes.length);
    if (bytes.length <= 4) out.set(bytes, e + 8);
    else {
      v.setUint32(e + 8, at);
      out.set(bytes, at);
      at += bytes.length + (bytes.length & 1);
    }
    e += 12;
  }
  return out;
}

const ENTITIES: Readonly<Record<string, string>> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const unescapeXml = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(lt|gt|quot|apos|amp));/gi, (_, hex?: string, dec?: string, name?: string) => {
    if (name) return ENTITIES[name.toLowerCase()]!;
    const code = hex ? Number.parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : '\uFFFD';
  });

/** 要素の中身（始まりと終わりのタグの間、入れ子の同じ名前はない） */
function elementOf(xml: string, name: string, from = 0): Readonly<{ body: string; end: number }> | null {
  for (let at = xml.indexOf(`<${name}`, from); at >= 0; at = xml.indexOf(`<${name}`, at + 1)) {
    const next = xml[at + name.length + 1];
    if (next === undefined || !/[\s>]/.test(next)) continue;
    const open = xml.indexOf('>', at);
    const close = open < 0 ? -1 : xml.indexOf(`</${name}>`, open);
    return close < 0 ? null : { body: xml.slice(open + 1, close), end: close };
  }
  return null;
}

/** XMP の dc:creator（並びをつなぐ）と dc:rights（先頭の1つ） */
function readXmp(bytes: Uint8Array): Kept {
  if (bytes.length > READ_MAX) return {};
  const xml = new TextDecoder().decode(bytes);
  const items = (name: string): string[] => {
    const body = elementOf(xml, name)?.body ?? '';
    const list: string[] = [];
    for (let li = elementOf(body, 'rdf:li'); li && list.length < READS_MAX; li = elementOf(body, 'rdf:li', li.end)) list.push(li.body);
    return (list.length ? list : [body]).filter((x) => !x.includes('<')).flatMap((x) => cleanText(unescapeXml(x)) ?? []);
  };
  const [creator, copyright] = [cleanText(items('dc:creator').join('; ')), items('dc:rights')[0]];
  return { ...(creator && { creator }), ...(copyright && { copyright }) };
}

/** Photoshop の資源の中の IPTC の作成者（2:80）と著作権（2:116） */
function readIptc(b: Uint8Array): Kept {
  const v = viewOf(b);
  const found: Kept = {};
  let i = 0;
  while (i + 12 <= b.length && startsWith(b, i, '8BIM')) {
    const id = v.getUint16(i + 4);
    const at = i + 6 + ((b[i + 6]! + 2) & ~1);
    if (at + 4 > b.length) break;
    const end = at + 4 + v.getUint32(at);
    if (end > b.length) break;
    if (id === 0x0404) {
      let p = at + 4;
      while (p + 5 <= end && b[p] === 0x1c) {
        const n = v.getUint16(p + 3);
        if (n & 0x8000 || p + 5 + n > end) break;
        if (b[p + 1] === 2 && (b[p + 2] === 80 || b[p + 2] === 116)) {
          const text = textOf(b.subarray(p + 5, p + 5 + n));
          const key = b[p + 2] === 80 ? 'creator' : 'copyright';
          if (text && !found[key]) found[key] = text;
        }
        p += 5 + n;
      }
    }
    i = end + ((end - at) & 1);
  }
  return found;
}

/** 読み取りの元の優先（小さいほど先） */
const [FROM_EXIF, FROM_XMP, FROM_OTHER] = [0, 1, 2];

/** 組み立て中の画像（写した範囲と、読んだメタ情報） */
class Build {
  readonly parts: Uint8Array[] = [];
  private readonly found: Readonly<{ rank: number; kept: Kept }>[] = [];
  private structures = 0;
  private last: { start: number; end: number; at: number } | null = null;
  private readonly source: Uint8Array;
  constructor(source: Uint8Array) {
    this.source = source;
  }
  /** 構造を1つ数える（上限を超えたら読めない画像） */
  count(): void {
    if (++this.structures > STRUCTURES_MAX) refuse();
  }
  /** 元の範囲を写す（続く範囲は1つの部分参照に） */
  copy(start: number, end: number): void {
    if (end > this.source.length) refuse();
    if (this.last && this.last.end === start && this.last.at === this.parts.length - 1) {
      this.last.end = end;
      this.parts[this.last.at] = this.source.subarray(this.last.start, end);
    } else {
      this.last = { start, end, at: this.parts.length };
      this.parts.push(this.source.subarray(start, end));
    }
  }
  add(...bytes: Uint8Array[]): void {
    this.parts.push(...bytes);
  }
  /** メタ情報を読む（数の上限の内だけ。読めない値は残さない） */
  async read(rank: number, reader: () => Kept | Promise<Kept>): Promise<void> {
    if (this.found.length >= READS_MAX) return;
    let kept: Kept = {};
    try {
      kept = await reader();
    } catch {
      // 読めないメタ情報は配らない
    }
    this.found.push({ rank, kept });
  }
  kept(): Kept {
    return this.found.toSorted((a, b) => a.rank - b.rank).reduce<Kept>((all, { kept }) => ({ ...kept, ...all }), {});
  }
  masked(): MaskedImage {
    return { parts: this.parts, size: this.parts.reduce((n, p) => n + p.length, 0) };
  }
}

const XMP_HEAD = 'http://ns.adobe.com/xap/1.0/\0';
const PHOTOSHOP_HEAD = 'Photoshop 3.0\0';
const JPEG_TABLES: readonly number[] = [0xdb, 0xc4, 0xcc, 0xdd, 0xdc];

async function jpeg(b: Uint8Array): Promise<MaskedImage> {
  const build = new Build(b);
  const body = new Build(b);
  let jfif: Uint8Array | null = null;
  let i = 2;
  let frame = false;
  let scan = false;
  for (;;) {
    body.count();
    if (i >= b.length && scan) break;
    if (b[i] !== 0xff) refuse();
    while (b[i + 1] === 0xff) i++;
    const marker = b[i + 1];
    if (marker === 0xd9 && scan) break;
    if (i + 4 > b.length) {
      if (scan) break;
      refuse();
    }
    const n = (b[i + 2]! << 8) | b[i + 3]!;
    const end = i + 2 + n;
    const at = i + 4;
    if (n < 2 || end > b.length || marker === undefined) refuse();
    const m = marker!;
    if (m === 0xda) {
      if (!frame) refuse();
      scan = true;
      let p = end;
      // 符号の列: 次のマーカーまで（FF00 と再開のマーカーは列の中）
      for (;;) {
        while (p < b.length && b[p] !== 0xff) p++;
        if (p + 1 >= b.length) {
          p = b.length;
          break;
        }
        const x = b[p + 1]!;
        if (x === 0 || (x >= 0xd0 && x <= 0xd7)) p += 2;
        else if (x === 0xff) p++;
        else break;
      }
      body.copy(i, p);
      i = p;
      continue;
    }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      if (frame) refuse();
      frame = true;
      body.copy(i, end);
    } else if (JPEG_TABLES.includes(m)) body.copy(i, end);
    else if (m === 0xe0 && n >= 16 && startsWith(b, at, 'JFIF\0')) jfif = Uint8Array.from([0xff, 0xe0, 0, 16, ...b.subarray(at, at + 12), 0, 0]);
    else if (m === 0xee && n >= 14 && startsWith(b, at, 'Adobe')) body.add(Uint8Array.from([0xff, 0xee, 0, 14, ...b.subarray(at, at + 12)]));
    else if (m === 0xe2 && startsWith(b, at, 'ICC_PROFILE\0')) body.copy(i, end);
    else if (m === 0xe1 && startsWith(b, at, 'Exif\0\0')) await build.read(FROM_EXIF, () => readExif(b.subarray(at + 6, end)));
    else if (m === 0xe1 && startsWith(b, at, XMP_HEAD)) await build.read(FROM_XMP, () => readXmp(b.subarray(at + XMP_HEAD.length, end)));
    else if (m === 0xed && startsWith(b, at, PHOTOSHOP_HEAD)) await build.read(FROM_OTHER, () => readIptc(b.subarray(at + PHOTOSHOP_HEAD.length, end)));
    else if (!((m >= 0xe0 && m <= 0xef) || m === 0xfe)) refuse();
    i = end;
  }
  build.copy(0, 2);
  if (jfif) build.add(jfif);
  const exif = exifOf(build.kept());
  if (exif) build.add(Uint8Array.from([0xff, 0xe1, (exif.length + 8) >> 8, (exif.length + 8) & 0xff, 0x45, 0x78, 0x69, 0x66, 0, 0]), exif);
  for (const part of body.parts) build.add(part);
  build.add(Uint8Array.from([0xff, 0xd9]));
  return build.masked();
}

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_KEPT: ReadonlySet<string> = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'cICP', 'mDCV', 'cLLI', 'bKGD', 'hIST', 'pHYs', 'acTL', 'fcTL', 'fdAT']);
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => Array.from({ length: 8 }).reduce<number>((c) => (c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1), n));

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12);
  const v = viewOf(out);
  v.setUint32(0, data.length);
  out.set(utf8.encode(type), 4);
  out.set(data, 8);
  const crc = out.subarray(4, 8 + data.length).reduce((c, x) => CRC_TABLE[(c ^ x) & 0xff]! ^ (c >>> 8), 0xffffffff);
  v.setUint32(8 + data.length, (crc ^ 0xffffffff) >>> 0);
  return out;
}

/** zlib の展開（READ_MAX を超えたら例外） */
async function inflated(data: Uint8Array): Promise<Uint8Array> {
  const reader = new Response(data.slice()).body!.pipeThrough(new DecompressionStream('deflate')).getReader();
  const out = new Uint8Array(READ_MAX);
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out.subarray(0, size);
    if (size + value.length > READ_MAX) {
      await reader.cancel();
      return refuse();
    }
    out.set(value, size);
    size += value.length;
  }
}

/** PNG の文字のチャンクの著作権・作成者と XMP */
async function readPngText(type: string, d: Uint8Array): Promise<Readonly<{ rank: number; kept: Kept }>> {
  const none = { rank: FROM_OTHER, kept: {} };
  const z = d.indexOf(0);
  if (z < 0 || z > 79 || d.length > READ_MAX) return none;
  const keyword = ascii(d, 0, z);
  const key = keyword === 'Author' ? 'creator' : keyword === 'Copyright' ? 'copyright' : null;
  const xmp = type === 'iTXt' && keyword === 'XML:com.adobe.xmp';
  if (!key && !xmp) return none;
  let body: Uint8Array;
  if (type === 'iTXt') {
    const language = d.indexOf(0, z + 3);
    const translated = language < 0 ? -1 : d.indexOf(0, language + 1);
    if (translated < 0) return none;
    body = d.subarray(translated + 1);
    if (d[z + 1]) body = await inflated(body);
  } else body = type === 'zTXt' ? await inflated(d.subarray(z + 2)) : d.subarray(z + 1);
  if (xmp) return { rank: FROM_XMP, kept: readXmp(body) };
  const text = textOf(body);
  return { rank: FROM_OTHER, kept: text ? { [key!]: text } : {} };
}

async function png(b: Uint8Array): Promise<MaskedImage> {
  const v = viewOf(b);
  const build = new Build(b);
  const body = new Build(b);
  let i = PNG_HEAD.length;
  let pixels = false;
  let ended = false;
  while (!ended) {
    body.count();
    if (i + 12 > b.length) refuse();
    const n = v.getUint32(i);
    const end = i + 12 + n;
    if (end > b.length) refuse();
    const type = ascii(b, i + 4, 4);
    const d = b.subarray(i + 8, i + 8 + n);
    if (i === PNG_HEAD.length) {
      if (type !== 'IHDR' || n !== 13) refuse();
      build.copy(0, end);
    } else if (PNG_KEPT.has(type)) {
      if (type === 'IHDR') refuse();
      if (type === 'IDAT') pixels = true;
      ended = type === 'IEND';
      if (ended && n !== 0) refuse();
      body.copy(i, end);
    } else if (!(b[i + 4]! & 0x20)) refuse();
    else if (type === 'eXIf') await build.read(FROM_EXIF, () => readExif(d));
    else if (type === 'iTXt' || type === 'tEXt' || type === 'zTXt') {
      const read = await readPngText(type, d).catch(() => null);
      if (read && Object.keys(read.kept).length) await build.read(read.rank, () => read.kept);
    }
    i = end;
  }
  if (!pixels) refuse();
  const exif = exifOf(build.kept());
  if (exif) build.add(pngChunk('eXIf', exif));
  for (const part of body.parts) build.add(part);
  return build.masked();
}

const le32 = (n: number) => Uint8Array.from([n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24]);
const WEBP_PIXELS: readonly string[] = ['ALPH', 'VP8 ', 'VP8L'];

async function webp(b: Uint8Array): Promise<MaskedImage> {
  const v = viewOf(b);
  const limit = 8 + v.getUint32(4, true);
  if (limit > b.length) refuse();
  const body = new Build(b);
  let extended: Uint8Array | null = null;
  let pixels = false;
  let i = 12;
  while (i + 8 <= limit) {
    body.count();
    const type = ascii(b, i, 4);
    const n = v.getUint32(i + 4, true);
    const end = i + 8 + n + (n & 1);
    if (i + 8 + n > limit) refuse();
    const copy = (from: number, size: number) => {
      body.copy(from, from + 8 + size);
      if (size & 1) body.add(new Uint8Array(1));
    };
    if (type === 'VP8X') {
      if (n !== 10 || extended || i !== 12) refuse();
      extended = b.slice(i, end);
      extended.set([0, 0, 0], 9);
      body.add(extended);
    } else if (type === 'ICCP' || type === 'ANIM' || WEBP_PIXELS.includes(type)) {
      pixels ||= type === 'VP8 ' || type === 'VP8L';
      copy(i, n);
    } else if (type === 'ANMF') {
      if (n < 16) refuse();
      const from = body.parts.length;
      let p = i + 8 + 16;
      let length = 16;
      const subs: [number, number][] = [];
      while (p + 8 <= i + 8 + n) {
        body.count();
        const size = v.getUint32(p + 4, true);
        if (p + 8 + size > i + 8 + n) refuse();
        if (WEBP_PIXELS.includes(ascii(b, p, 4))) {
          subs.push([p, size]);
          length += 8 + size + (size & 1);
        }
        p += 8 + size + (size & 1);
      }
      if (!subs.length || from < 0) refuse();
      pixels = true;
      body.add(utf8.encode('ANMF'), le32(length));
      body.copy(i + 8, i + 24);
      for (const [at, size] of subs) copy(at, size);
    } else if (type === 'EXIF') await body.read(FROM_EXIF, () => readExif(b.subarray(i + 8 + (startsWith(b, i + 8, 'Exif\0\0') ? 6 : 0), i + 8 + n)));
    else if (type === 'XMP ') await body.read(FROM_XMP, () => readXmp(b.subarray(i + 8, i + 8 + n)));
    i = end;
  }
  if (!pixels) refuse();
  // メタ情報を持てるのは拡張の形（VP8X）だけ
  if (extended) {
    const exif = exifOf(body.kept());
    // 残す旗は色のプロファイル・透過・動き
    extended[8] = (extended[8]! & 0x32) | (exif ? 0x08 : 0);
    if (exif) body.add(utf8.encode('EXIF'), le32(exif.length), exif);
  }
  const { parts, size } = body.masked();
  return { parts: [utf8.encode('RIFF'), le32(4 + size), utf8.encode('WEBP'), ...parts], size: size + 12 };
}

const escapeXml = (text: string) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/** 残す値だけの XMP の拡張のブロック（GIF、残す値がなければ null） */
function gifXmp({ creator, copyright }: Kept): Uint8Array[] | null {
  if (!creator && !copyright) return null;
  const items = [creator && `<dc:creator><rdf:Seq><rdf:li>${escapeXml(creator)}</rdf:li></rdf:Seq></dc:creator>`, copyright && `<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(copyright)}</rdf:li></rdf:Alt></dc:rights>`];
  const xml = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">${items.filter(Boolean).join('')}</rdf:Description></rdf:RDF></x:xmpmeta>`;
  // 終わりの決まった並び（どこから読んでも、ブロックの終わりに着く）
  const trailer = Uint8Array.from({ length: 258 }, (_, k) => (k === 0 ? 1 : k === 257 ? 0 : 256 - k));
  return [Uint8Array.from([0x21, 0xff, 11]), utf8.encode('XMP DataXMP'), utf8.encode(xml), trailer];
}

async function gif(b: Uint8Array): Promise<MaskedImage> {
  const build = new Build(b);
  const tableOf = (flags: number) => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0);
  const blocksEnd = (from: number): number => {
    let p = from;
    for (;;) {
      const n = b[p];
      if (n === undefined) return refuse();
      p += 1 + n;
      if (n === 0) return p;
    }
  };
  let i = 13 + tableOf(b[10]!);
  build.copy(0, i);
  let pixels = false;
  while (b[i] !== 0x3b) {
    build.count();
    if (i >= b.length && pixels) break;
    if (b[i] === 0x2c) {
      const end = blocksEnd(i + 10 + tableOf(b[i + 9] ?? 0) + 1);
      build.copy(i, end);
      pixels = true;
      i = end;
    } else if (b[i] === 0x21) {
      const end = blocksEnd(i + 2);
      const start = i;
      const app = b[i + 1] === 0xff && b[i + 2] === 11 ? ascii(b, i + 3, 11) : null;
      const loop = (app === 'NETSCAPE2.0' || app === 'ANIMEXTS1.0') && end - i === 19;
      if ((b[i + 1] === 0xf9 && end - i === 8) || app === 'ICCRGBG1012' || loop) build.copy(i, end);
      else if (app === 'XMP DataXMP') await build.read(FROM_XMP, () => readXmp(b.subarray(start + 14, end)));
      i = end;
    } else refuse();
  }
  if (!pixels) refuse();
  const xmp = gifXmp(build.kept());
  if (xmp) build.add(...xmp);
  build.add(Uint8Array.from([0x3b]));
  return build.masked();
}

const FORMATS: Readonly<Record<string, readonly [(b: Uint8Array) => boolean, (b: Uint8Array) => Promise<MaskedImage>]>> = {
  'image/jpeg': [(b) => b[0] === 0xff && b[1] === 0xd8, jpeg],
  'image/png': [(b) => PNG_HEAD.every((x, i) => b[i] === x), png],
  'image/webp': [(b) => startsWith(b, 0, 'RIFF') && startsWith(b, 8, 'WEBP'), webp],
  'image/gif': [(b) => startsWith(b, 0, 'GIF87a') || startsWith(b, 0, 'GIF89a'), gif],
};

/** メタ情報をマスクした画像（形式と中身が違う・読めない・上限を超える画像は null。マスクなしで返さない） */
export async function maskedImage(bytes: Uint8Array, mimeType: string): Promise<MaskedImage | null> {
  const format = FORMATS[mimeType];
  if (!format || bytes.length < 14 || !format[0](bytes)) return null;
  try {
    return await format[1](bytes);
  } catch (error) {
    // 範囲の外の読み取りも、読めない画像
    if (error instanceof Unreadable || error instanceof RangeError) return null;
    throw error;
  }
}
