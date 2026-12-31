import { abortFile, completeFile, createFile, getFile, signFileParts, uploadFiles } from '../gen/workspace/sdk.gen.ts';
import type { File as ApiFile, UploadFilesData } from '../gen/workspace/types.gen.ts';
import { type ApiClient, DataApiError } from '../internal/apiClient.ts';
import { instantOf } from '../internal/temporal.ts';
import { createApiClient } from './client.ts';
import { FILE_SIZE_MAX } from './values.ts';
import { API_BASE } from '../internal/apiBase.ts';
import { keyedHeaders } from '../internal/idempotency.ts';

/* 大きなファイルの送信 uploadFile（POST /v0/files:upload の上。ワークスペースとアプリの入力が同じものを使う）
   - FILE_SIZE_MAX までのライブラリーのファイルは createFile の1回の要求。それより大きいか、用途が import なら分割の送信
   - 分割の送信: :upload で開き、部分を UPLOAD_CONCURRENCY 並列で送り、:complete で結合し、ライブラリーのファイルになるまで読む
   - 部分の送り先は、署名つき URL なら直（XMLHttpRequest。送信の進みを出す）、API の中継なら ApiClient で送る
   - 失敗した部分だけを指数の待ちで送り直す（送り先の期限切れは :sign で作り直す）
   - 再開: 呼ぶ側の resume が（名前、大きさ、lastModified）のキーとアップロードの ID を持つ。同じファイルなら届いた部分（received）の続きから送る
   - signal で取り消す（:abort で届いた部分を消し、resume の対応を消す）。ほかの失敗は resume の対応を残す */

/** 部分を同時に送る数 */
export const UPLOAD_CONCURRENCY = 3;

const RETRY_ATTEMPTS = 5;
const RETRY_BASE_MS = 500;
const RETRY_CAP_MS = 8000;
const POLL_MS = 500;
const POLL_CAP_MS = 3000;
const PROCESSING_TIMEOUT_MS = 10 * 60 * 1000;
const TARGET_MARGIN_MS = 60 * 1000;

/** 進み（バイト数と部分の数。届いた部分を含む） */
export type UploadProgress = Readonly<{ bytes: number; bytesTotal: number; parts: number; partsTotal: number }>;

/** 再開の対応の置き場（呼ぶ側が持つ。キーは uploadKeyOf、値はアップロードの ID） */
export type UploadResumeStore = Readonly<{
  get(key: string): string | null | undefined | Promise<string | null | undefined>;
  set(key: string, id: string): void | Promise<void>;
  delete(key: string): void | Promise<void>;
}>;

export type UploadFileOptions = Readonly<{
  /** library はライブラリーのファイル（既定）、import はインポートの元の一時のファイル */
  purpose?: UploadFilesData['body']['purpose'];
  /** ライブラリーのファイルの公開の範囲（既定 public） */
  audience?: UploadFilesData['body']['audience'];
  /** ファイルの出どころ（記録だけ。既定 api） */
  via?: UploadFilesData['body']['via'];
  signal?: AbortSignal;
  onProgress?: (progress: UploadProgress) => void;
  resume?: UploadResumeStore;
  /** 部分の送り直し（attempts は初回を含む回数、baseMs は待ちの初め。以降は2倍で8秒まで） */
  retry?: Readonly<{ attempts?: number; baseMs?: number }>;
  /** 完了の後の処理の確認の間隔（ミリ秒。以降は1.5倍で3秒まで） */
  pollMs?: number;
}>;

/** 送信の失敗（part_failed は直の送り先の部分の失敗、upload_failed はサーバー側の処理の失敗、processing_timeout は完了の後の処理が終わらない） */
export class UploadError extends Error {
  readonly code: 'part_failed' | 'upload_failed' | 'processing_timeout';
  readonly status: number | undefined;
  readonly part: number | undefined;
  constructor(code: UploadError['code'], detail: Readonly<{ status?: number; part?: number; cause?: unknown }> = {}) {
    super(`Tunasand upload ${code}${detail.part === undefined ? '' : ` part ${detail.part}`}${detail.status === undefined ? '' : ` ${detail.status}`}`, { cause: detail.cause });
    this.name = 'UploadError';
    this.code = code;
    this.status = detail.status;
    this.part = detail.part;
  }
}

/** 送り終えたファイル（小さなファイルの createFile の応答は ID と既存かだけで、分割の送信の応答は全項目） */
export type UploadedFile = Pick<ApiFile, 'id'> & Partial<Omit<ApiFile, 'id'>>;

/** 再開のキー（名前、大きさ、lastModified） */
export const uploadKeyOf = (file: Readonly<{ name: string; size: number; lastModified: number }>): string => JSON.stringify([file.name, file.size, file.lastModified]);

type Run = Readonly<{ api: ApiClient; client: ReturnType<typeof createApiClient>; file: File; purpose: NonNullable<UploadFilesData['body']['purpose']>; options: UploadFileOptions; used: { id?: string } }>;

const abortedOf = (signal: AbortSignal | undefined): unknown => signal?.reason ?? new DOMException('aborted', 'AbortError');

function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortedOf(signal));
    const done = () => (clearTimeout(timer), signal?.removeEventListener('abort', stop));
    const stop = () => (done(), reject(abortedOf(signal)));
    const timer = setTimeout(() => (done(), resolve()), ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/** XMLHttpRequest の使う部分（globalThis から引く） */
type Xhr = {
  upload: { onprogress: ((event: { loaded: number }) => void) | null };
  status: number;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  ontimeout: (() => void) | null;
  onabort: (() => void) | null;
  open(method: string, url: string): void;
  send(body: Blob): void;
  abort(): void;
};

/** 署名つき URL へ部分を送る（ブラウザーは XMLHttpRequest で送信の進みを出し、ほかは fetch で終わりだけ） */
function putDirect(url: string, body: Blob, part: number, signal: AbortSignal, onProgress: (sent: number) => void): Promise<void> {
  const XhrConstructor = (globalThis as { XMLHttpRequest?: new () => Xhr }).XMLHttpRequest;
  if (!XhrConstructor) {
    return fetch(url, { method: 'PUT', body, signal }).then((res) => {
      if (!res.ok) throw new UploadError('part_failed', { status: res.status, part });
      onProgress(body.size);
    });
  }
  return new Promise((resolve, reject) => {
    const xhr = new XhrConstructor();
    const stop = () => xhr.abort();
    const end = () => signal.removeEventListener('abort', stop);
    xhr.open('PUT', url);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => (end(), xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new UploadError('part_failed', { status: xhr.status, part })));
    xhr.onerror = xhr.ontimeout = () => (end(), reject(new UploadError('part_failed', { status: 0, part })));
    xhr.onabort = () => (end(), reject(abortedOf(signal)));
    signal.addEventListener('abort', stop, { once: true });
    xhr.send(body);
  });
}

/** API の中継へ部分を送る */
async function putRelay(api: ApiClient, id: string, number: number, body: Blob, signal: AbortSignal, onProgress: (sent: number) => void): Promise<void> {
  const path = `${API_BASE}/files/${id}/parts/${number}` as const;
  const init: RequestInit = { method: 'PUT', headers: keyedHeaders('PUT', { 'content-type': 'application/octet-stream' }), body, signal };
  const res = await (api.fetchUpload ? api.fetchUpload(path, init, onProgress) : api.fetch(path, init));
  if (!res.ok) throw new DataApiError('PUT', res.status, await res.text());
  onProgress(body.size);
}

const expiresSoon = (expiresAt: string): boolean => {
  const at = instantOf(expiresAt);
  return at === null || at.epochMilliseconds - Date.now() < TARGET_MARGIN_MS;
};

const isRelay = (url: string, id: string, number: number): boolean => new URL(url).pathname.endsWith(`/${id}/parts/${number}`);

function retryable(error: unknown): boolean {
  if (error instanceof UploadError) return error.status === 0 || error.status === 403 || error.status === 408 || error.status === 429 || (error.status ?? 0) >= 500;
  if (error instanceof DataApiError) return error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500;
  return error instanceof TypeError;
}

/** 部分を送り終える（届いていない部分を並列で送り、失敗した部分だけを送り直す） */
async function sendParts(run: Run, opened: ApiFile, upload: NonNullable<ApiFile['upload']>): Promise<void> {
  const { file, options } = run;
  const { signal } = options;
  const sending = { id: opened.id, partBytes: upload.part_bytes, parts: upload.parts };
  const received = new Set(upload.received.map((p) => p.number));
  const queue = Array.from({ length: sending.parts }, (_, i) => i + 1).filter((n) => !received.has(n));
  const targets = new Map(upload.targets.map((t) => [t.number, t]));
  const bounds = (n: number): [number, number] => [(n - 1) * sending.partBytes, Math.min(n * sending.partBytes, file.size)];
  const inFlight = new Map<number, number>();
  let finished = received.size;
  let finishedBytes = upload.received.reduce((sum, p) => sum + p.bytes, 0);
  const emit = () => options.onProgress?.({ bytes: Math.min(file.size, finishedBytes + [...inFlight.values()].reduce((a, b) => a + b, 0)), bytesTotal: file.size, parts: finished, partsTotal: sending.parts });
  emit();

  const refresh = async (numbers: readonly number[]) => {
    const signed = await signFileParts({ client: run.client, path: { file: sending.id }, body: { parts: [...numbers] }, signal });
    for (const t of signed.upload?.targets ?? []) targets.set(t.number, t);
  };
  const missing = queue.filter((n) => !targets.has(n));
  if (missing.length > 0) await refresh(missing);

  const stop = new AbortController();
  const link = () => stop.abort(signal?.reason);
  signal?.addEventListener('abort', link, { once: true });
  const attempts = options.retry?.attempts ?? RETRY_ATTEMPTS;
  const baseMs = options.retry?.baseMs ?? RETRY_BASE_MS;

  const sendPart = async (number: number) => {
    const [from, to] = bounds(number);
    for (let attempt = 0; ; attempt++) {
      stop.signal.throwIfAborted();
      try {
        let target = targets.get(number);
        if (!target || expiresSoon(target.expires_at)) {
          await refresh([number]);
          target = targets.get(number);
        }
        if (!target) throw new UploadError('part_failed', { part: number });
        const onProgress = (sent: number) => (inFlight.set(number, Math.min(sent, to - from)), emit());
        const body = file.slice(from, to);
        await (isRelay(target.url, sending.id, number) ? putRelay(run.api, sending.id, number, body, stop.signal, onProgress) : putDirect(target.url, body, number, stop.signal, onProgress));
        inFlight.delete(number);
        finished++;
        finishedBytes += to - from;
        emit();
        return;
      } catch (error) {
        inFlight.delete(number);
        emit();
        if (stop.signal.aborted || !retryable(error) || attempt + 1 >= attempts) throw error;
        targets.delete(number);
        await sleep(Math.min(baseMs * 2 ** attempt, RETRY_CAP_MS) * (0.5 + Math.random() / 2), stop.signal);
      }
    }
  };

  let failure: { error: unknown } | undefined;
  const worker = async () => {
    for (let number = queue.shift(); number !== undefined && !stop.signal.aborted; number = queue.shift()) await sendPart(number);
  };
  await Promise.all(
    Array.from({ length: Math.min(UPLOAD_CONCURRENCY, queue.length) }, () =>
      worker().catch((error: unknown) => {
        failure ??= { error };
        stop.abort(error);
      }),
    ),
  );
  signal?.removeEventListener('abort', link);
  if (signal?.aborted) throw abortedOf(signal);
  if (failure) throw failure.error;
}

/** ライブラリーのファイルになる（import は読み取りの準備ができる）まで読む */
async function settled(run: Run, first: ApiFile): Promise<ApiFile> {
  const { signal } = run.options;
  const deadline = Date.now() + PROCESSING_TIMEOUT_MS;
  let wait = run.options.pollMs ?? POLL_MS;
  for (let current = first; ; ) {
    const { upload } = current;
    if (!upload || (upload.state === 'ready' && run.purpose === 'import')) return current;
    if (upload.state === 'failed' || upload.state === 'expired') throw new UploadError('upload_failed');
    if (Date.now() > deadline) throw new UploadError('processing_timeout');
    await sleep(wait, signal);
    wait = Math.min(wait * 1.5, POLL_CAP_MS);
    current = await getFile({ client: run.client, path: { file: current.id }, signal }).catch((error: unknown) => {
      throw error instanceof DataApiError && error.status === 404 ? new UploadError('upload_failed', { status: 404, cause: error }) : error;
    });
  }
}

/** 前に開いたアップロードがまだ使えれば、その今の状態（使えなければ対応を消して null） */
async function resumed(run: Run, key: string): Promise<ApiFile | null> {
  const { resume, signal } = run.options;
  const id = await resume?.get(key);
  if (!id) return null;
  const found = await getFile({ client: run.client, path: { file: id }, signal }).catch((error: unknown) => {
    if (error instanceof DataApiError && error.status === 404) return null;
    throw error;
  });
  run.used.id = id;
  const usable = found && found.deleted_at === null && found.size === run.file.size && (!found.upload || (found.upload.purpose === run.purpose && ['uploading', 'processing', 'ready'].includes(found.upload.state)));
  if (usable) return found;
  run.used.id = undefined;
  await resume?.delete(key);
  return null;
}

async function open(run: Run, key: string): Promise<ApiFile> {
  const { file, purpose, options } = run;
  const { signal } = options;
  const opened = await uploadFiles({ client: run.client, body: { name: file.name, size: file.size, purpose, ...(file.type && { mime_type: file.type }), ...(options.audience && { audience: options.audience }), ...(options.via && { via: options.via }) }, signal });
  run.used.id = opened.id;
  await options.resume?.set(key, opened.id);
  return opened;
}

async function transfer(run: Run, key: string): Promise<ApiFile> {
  const { signal } = run.options;
  const existing = await resumed(run, key);
  const opened = existing ?? (await open(run, key));
  const { upload } = opened;
  if (upload?.state === 'uploading') {
    await sendParts(run, opened, upload);
    return settled(run, await completeFile({ client: run.client, path: { file: opened.id }, signal }));
  }
  return settled(run, opened);
}

/**
 * ファイルを送り、ライブラリーのファイルを返す（purpose が import ならアップロードの状態 upload を持つファイル。FILE_SIZE_MAX までのライブラリーのファイルは createFile の応答）
 * - 取り消し（signal）は signal の理由（既定は AbortError）で失敗する。届いた部分は消し、resume の対応も消す
 * - 取り消し以外の失敗は resume の対応を残す。同じファイルでもう一度呼ぶと続きから送る（サーバーが対応を消した失敗は残さない）
 * - 部分の送り直しの上限を超えた直の送り先の失敗は UploadError、API の失敗は DataApiError
 */
export function uploadFile(api: ApiClient, file: File, options: UploadFileOptions & Readonly<{ purpose: 'import' }>): Promise<ApiFile>;
export function uploadFile(api: ApiClient, file: File, options?: UploadFileOptions): Promise<UploadedFile>;
export async function uploadFile(api: ApiClient, file: File, options: UploadFileOptions = {}): Promise<UploadedFile> {
  const { signal } = options;
  signal?.throwIfAborted();
  const purpose = options.purpose ?? 'library';
  const run: Run = { api, client: createApiClient(api), file, purpose, options, used: {} };
  if (purpose === 'library' && file.size <= FILE_SIZE_MAX) {
    options.onProgress?.({ bytes: 0, bytesTotal: file.size, parts: 0, partsTotal: 1 });
    const created = await createFile({ client: run.client, body: { file, ...(options.audience && { audience: options.audience }) }, signal });
    options.onProgress?.({ bytes: file.size, bytesTotal: file.size, parts: 1, partsTotal: 1 });
    return created;
  }
  const key = uploadKeyOf(file);
  try {
    const done = await transfer(run, key);
    await options.resume?.delete(key);
    return done;
  } catch (error) {
    if (signal?.aborted) {
      if (run.used.id) await abortFile({ client: run.client, path: { file: run.used.id } }).catch(() => undefined);
      await options.resume?.delete(key);
    } else if (error instanceof DataApiError && [404, 409, 410].includes(error.status)) {
      await options.resume?.delete(key);
    } else if (error instanceof UploadError && error.code === 'upload_failed') {
      await options.resume?.delete(key);
    }
    throw error;
  }
}
