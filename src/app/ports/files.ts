import type { CodeFetchInit, CodeSendPart } from '../code.ts';

/* ポートの操作のファイルの参照（Tunasand が要求の本体に埋め込まずに渡すファイル。中身はコードに渡らない）
   - 提供者は参照を formRequestOf の部分に置いて外へ送る。Tunasand の送信の関門が本体を組む
   - 参照はその実行の中だけで引ける。結果に参照を返せない */

/** 参照で渡されたファイル（type は形式、size はバイト数） */
export class PortFileReference {
  readonly ref: string;
  readonly type: string;
  readonly size: number;
  constructor(ref: string, type: string, size: number) {
    this.ref = ref;
    this.type = type;
    this.size = size;
  }
}

/**
 * 署名つき URL で渡されたファイル（提供の limits の source_url を宣言した提供者だけが受ける。本体は Tunasand を通らず、url から取る）
 * - url は短い期限の読み取りの URL（秘密として扱い、ログに残さない）。type は形式、size はバイト数
 * - 署名できない構成と暗号化したファイルは URL でなく Blob か PortFileReference で渡るので、提供者は3つとも受ける
 */
export class PortFileUrl {
  readonly url: string;
  readonly type: string;
  readonly size: number;
  constructor(url: string, type: string, size: number) {
    this.url = url;
    this.type = type;
    this.size = size;
  }
}

/** multipart/form-data の部分（file はファイルか参照。filename のないファイルは File の名前、type のないファイルはファイルの形式） */
export type FormPart = Readonly<{ name: string; value: string } | { name: string; file: Blob | PortFileReference; filename?: string; type?: string }>;

const filenameOf = (file: Blob | PortFileReference, filename: string | undefined): string | null => filename ?? (file instanceof File ? file.name : null);

/** 参照のない部分の FormData（参照があれば null） */
function formOf(parts: readonly FormPart[]): FormData | null {
  const form = new FormData();
  for (const part of parts) {
    if ('value' in part) {
      form.append(part.name, part.value);
      continue;
    }
    const { file } = part;
    if (file instanceof PortFileReference) return null;
    const filename = filenameOf(file, part.filename);
    const typed = part.type === undefined ? file : new Blob([file], { type: part.type });
    if (filename === null) form.append(part.name, typed);
    else form.append(part.name, typed, filename);
  }
  return form;
}

/**
 * 部分を外へ送る指定（参照がなければ FormData の body、あれば Tunasand が本体を組む parts）
 * 送信の指定に広げて使う: egress(url, { method: 'POST', ...(await formRequestOf(parts)) })
 */
export async function formRequestOf(parts: readonly FormPart[]): Promise<CodeFetchInit> {
  const form = formOf(parts);
  if (form) return { body: form };
  const sent = await Promise.all(
    parts.map(async (part): Promise<CodeSendPart> => {
      if ('value' in part) return { name: part.name, value: part.value };
      const { file } = part;
      const filename = filenameOf(file, part.filename);
      const type = part.type ?? file.type;
      return file instanceof PortFileReference ? { name: part.name, filename, type, ref: file.ref } : { name: part.name, filename, type, bytes: new Uint8Array(await file.arrayBuffer()) };
    }),
  );
  return { parts: sent };
}
