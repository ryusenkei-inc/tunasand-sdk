/* tar のアーカイブ（POSIX ustar）の書き出しと読み取り（全データのエクスポートのファイルのバンドル）
   - 名前は ASCII の100バイトまで（prefix を使わない）。種類は通常のファイルだけ */

/** ブロックのバイト数 */
const BLOCK = 512;

const enc = new TextEncoder();
const dec = new TextDecoder();

/** 数値を8進数の固定長の欄に（末尾は NUL） */
function octal(out: Uint8Array, offset: number, length: number, value: number): void {
  out.set(enc.encode(`${value.toString(8).padStart(length - 1, '0')}\0`), offset);
}

/** エントリの頭（name は ASCII の100バイトまで、size は本体のバイト数。誤りは例外 tar_name_invalid） */
export function tarHeader(name: string, size: number): Uint8Array<ArrayBuffer> {
  const bytes = enc.encode(name);
  if (bytes.length === 0 || bytes.length > 100 || [...bytes].some((b) => b < 0x20 || b > 0x7e)) throw new Error('tar_name_invalid');
  const out = new Uint8Array(BLOCK);
  out.set(bytes, 0);
  octal(out, 100, 8, 0o644);
  octal(out, 108, 8, 0);
  octal(out, 116, 8, 0);
  octal(out, 124, 12, size);
  octal(out, 136, 12, 0);
  out.fill(0x20, 148, 156);
  out[156] = 0x30;
  out.set(enc.encode('ustar\0'), 257);
  out.set(enc.encode('00'), 263);
  const sum = out.reduce((a, b) => a + b, 0);
  out.set(enc.encode(`${sum.toString(8).padStart(6, '0')}\0 `), 148);
  return out;
}

/** 本体の後ろの埋め（ブロックの境界まで） */
export const tarPadding = (size: number): Uint8Array<ArrayBuffer> => new Uint8Array((BLOCK - (size % BLOCK)) % BLOCK);

/** アーカイブの終わり（空のブロック2つ） */
export const tarEnd = (): Uint8Array<ArrayBuffer> => new Uint8Array(BLOCK * 2);

/** 読み取ったエントリ（name は名前、bytes は本体） */
export type TarEntry = Readonly<{ name: string; bytes: Uint8Array<ArrayBuffer> }>;

const fieldText = (head: Uint8Array, offset: number, length: number): string => {
  const raw = head.subarray(offset, offset + length);
  const end = raw.indexOf(0);
  return dec.decode(end === -1 ? raw : raw.subarray(0, end));
};

/**
 * アーカイブのエントリを順に読む（通常のファイルのほかの種類は飛ばす）
 * - 頭のチェックサムの誤りと、途中で切れたアーカイブは例外 tar_invalid
 */
export async function* tarEntries(body: ReadableStream<Uint8Array>): AsyncGenerator<TarEntry> {
  const reader = body.getReader();
  let buffer = new Uint8Array(0);
  let done = false;
  const fill = async (n: number): Promise<boolean> => {
    while (buffer.length < n && !done) {
      const next = await reader.read();
      if (next.done) done = true;
      else {
        const joined = new Uint8Array(buffer.length + next.value.length);
        joined.set(buffer);
        joined.set(next.value, buffer.length);
        buffer = joined;
      }
    }
    return buffer.length >= n;
  };
  const take = (n: number): Uint8Array<ArrayBuffer> => {
    const out = buffer.slice(0, n);
    buffer = buffer.slice(n);
    return out;
  };
  for (;;) {
    if (!(await fill(BLOCK))) throw new Error('tar_invalid');
    const head = take(BLOCK);
    if (head.every((b) => b === 0)) return;
    const stored = Number.parseInt(fieldText(head, 148, 8).trim(), 8);
    const check = head.slice();
    check.fill(0x20, 148, 156);
    if (stored !== check.reduce((a, b) => a + b, 0)) throw new Error('tar_invalid');
    const size = Number.parseInt(fieldText(head, 124, 12).trim() || '0', 8);
    const padded = size + ((BLOCK - (size % BLOCK)) % BLOCK);
    if (!Number.isSafeInteger(size) || !(await fill(padded))) throw new Error('tar_invalid');
    const bytes = take(padded).slice(0, size);
    const type = head[156];
    if (type === 0x30 || type === 0) yield { name: fieldText(head, 0, 100), bytes };
  }
}
