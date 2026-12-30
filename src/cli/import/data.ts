import { queryOf } from '../../api/client.ts';
import { newUuidV7 } from '../../app/server/values.ts';
import { createClient } from '../../gen/workspace/client/index.ts';
import { appendImport, appendImportFile, completeImport, createExport, createImport, getExport, getImport, listExports, listImportItems, listImports } from '../../gen/workspace/sdk.gen.ts';
import type { AppendImportResponse, CreateExportData, CreateImportData, GetExportResponse, GetImportResponse, ListImportItemsResponse } from '../../gen/workspace/types.gen.ts';
import { API_BASE } from '../../internal/apiBase.ts';
import { DataApiError } from '../../internal/apiClient.ts';
import { keyedHeaders } from '../../internal/idempotency.ts';
import { tarEntries } from './tar.ts';
import { EXPORT_BUNDLE, EXPORT_FORMAT, EXPORT_WAIT_MS, type ExportManifest, type ImportFileRow, IMPORT_ROWS_PER_APPEND, type ImportTarget, READ_RETRY } from './wire.ts';

/* tunasand import の一括のインポートとエクスポート
   （公開の API /v0/imports、/v0/exports）
   - 資源ごとの関数: インポートを開く、行を追加する、完了する、状態と行ごとの結果を読む、エクスポートを開始して受け取る（文書 workspace.json の生成の関数）
   - 補助 importRows: 行を IMPORT_LIMITS.rowsPerAppend 行ずつに分けて追加し、失敗した追加を同じ Idempotency-Key で再送する
   - 補助 importBundle: 全データのエクスポートのアーカイブ（tar）を部分の順にインポートする
   - 接続: base は公開の API の基点（https://<プロジェクトの ID>--api.tunasand.app/v0）
   - 認証情報: アカウントの資格のトークン（省略は環境変数 TUNASAND_ACCOUNT_TOKEN）
   - 失敗: DataApiError（応答の code、params、issues、request_id） */


/** インポート（状態と、結果ごとの行の数） */
type ImportResource = GetImportResponse;

/** 行ごとの結果 */
export type ImportItemResult = ListImportItemsResponse['data'][number];

/** エクスポート（状態と、成功したときの受け取りの URL） */
type ExportResource = GetExportResponse;

/** インポートを開く入力（dry_run の省略は false） */
type ImportOpenInput = CreateImportData['body'];

/** エクスポートを開始する入力（drafts の省略は false、format の省略は tunasand-export、header の省略は label） */
type ExportStartInput = CreateExportData['body'];

/** 一覧の1ページの指定 */
type PageInput = Readonly<{ cursor?: string; limit?: number }>;

/** 再送してよい応答の状態（時間切れ、回数の制限、サーバーの一時的な失敗） */
const RETRYABLE_STATUS: readonly number[] = [408, 429, 500, 502, 503, 504];

/** 接続の設定（base は公開の API の基点で /v0 まで、fetch は運び手。省略は実行環境の fetch） */
export type DataClientOptions = Readonly<{ base: string; token?: string; fetch?: (request: Request) => Promise<Response> }>;

/** 環境変数（Node のない実行環境は空） */
const envOf = (name: string): string | undefined => (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[name];

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** JSON Lines の文字列を行の値に分ける（空の行は除く） */
export function jsonLines(text: string): unknown[] {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as unknown);
}

/** インポートの結果（最後の状態と、追加で受けた行ごとの結果） */
export type ImportOutcome = Readonly<{ import: ImportResource; items: readonly ImportItemResult[] }>;

/** アーカイブの部分ごとのインポートの結果（target は部分の対象。files は対象 records のインポート） */
export type BundlePartOutcome = ImportOutcome & Readonly<{ target: ImportTarget | 'files' }>;

const sha256Hex = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** 一括のインポートとエクスポートのクライアント */
export function createDataClient(options: DataClientOptions) {
  // 生成の関数のパスは /v0 からの全体のパスなので、基点のオリジンに足す
  const base = options.base.replace(/\/+$/, '').replace(new RegExp(`${API_BASE}$`), '');
  const token = options.token ?? envOf('TUNASAND_ACCOUNT_TOKEN');
  if (!token) throw new TypeError('missing_account_token');
  const send = options.fetch ?? ((request: Request) => fetch(request));

  /** 生成の関数に渡すクライアント（資格を付ける。失敗は DataApiError） */
  const client = createClient({
    baseUrl: base,
    throwOnError: true,
    querySerializer: queryOf,
    fetch: async (input, init) => {
      const given = new Request(input, init);
      const headers = keyedHeaders(given.method, given.headers);
      headers.set('authorization', `Bearer ${token}`);
      const request = new Request(given, { headers });
      const res = await send(request);
      if (!res.ok) throw new DataApiError(`${request.method} ${new URL(request.url).pathname}`, res.status, await res.text());
      return res;
    },
  });

  /** 再送してよい失敗を RETRY の回数まで再送する */
  async function retried<T>(attemptOnce: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await attemptOnce();
      } catch (e) {
        const retryable = !(e instanceof DataApiError) || RETRYABLE_STATUS.includes(e.status);
        if (!retryable || attempt >= READ_RETRY.attempts) throw e;
        await wait(READ_RETRY.delayMs * 2 ** (attempt - 1));
      }
    }
  }

  /** 行を追加する（失敗した追加は同じ Idempotency-Key で再送し、届いた追加の結果を返す） */
  const append = (id: string, rows: readonly unknown[], idempotencyKey: string = newUuidV7()): Promise<AppendImportResponse> =>
    retried(() => appendImport({ client, path: { import: id }, body: { rows: [...rows] }, headers: { 'Idempotency-Key': idempotencyKey } }));

  /** ファイルの行と本体を1件追加する（対象 records のインポート。失敗した追加は同じ Idempotency-Key で再送する） */
  const appendFile = (id: string, row: ImportFileRow, content: Uint8Array<ArrayBuffer>, idempotencyKey: string = newUuidV7()): Promise<AppendImportResponse> =>
    retried(() => appendImportFile({ client, path: { import: id }, body: { row: JSON.stringify(row), content: new Blob([content], { type: 'application/octet-stream' }) }, headers: { 'Idempotency-Key': idempotencyKey } }));

  const imports = {
    /** インポートを開く（対象と、インポート元の名前。行は append で足し、complete で完了する） */
    create: (input: ImportOpenInput): Promise<ImportResource> => createImport({ client, body: input }),
    /** 行を追加する（1回に IMPORT_ROWS_PER_APPEND 行まで。結果は行ごと） */
    append,
    /** ファイルの行と本体を1件追加する（対象 records のインポート。本体の SHA-256 とバイト数は行と一致させる） */
    appendFile,
    /** 完了する（フェーズ2を待つ行があれば失敗） */
    complete: (id: string): Promise<ImportResource> => completeImport({ client, path: { import: id } }),
    /** 状態と、結果ごとの行の数 */
    get: (id: string): Promise<ImportResource> => getImport({ client, path: { import: id } }),
    /** 呼んだ人が開いたインポートの1ページ（新しい順） */
    list: (page: PageInput = {}) => listImports({ client, query: page }),
    /** 行ごとの結果の1ページ（行の順。status で絞り込む） */
    listItems: (id: string, { status, ...page }: PageInput & Readonly<{ status?: ImportItemResult['status'] }> = {}) =>
      listImportItems({ client, path: { import: id }, query: { ...page, ...(status && { 'filter[status][eq]': status }) } }),
  };

  const exports = {
    /** エクスポートを開始する（長い処理で、完了は get の state で知る） */
    create: (input: ExportStartInput) => createExport({ client, body: input }),
    /** 状態と、成功したときの受け取りの URL（期限が短いので、受け取りの直前に読む） */
    get: (id: string): Promise<ExportResource> => getExport({ client, path: { export: id } }),
    /** 呼んだ人が開始したエクスポートの1ページ（新しい順） */
    list: (page: PageInput = {}) => listExports({ client, query: page }),
    /** 成功したエクスポートの成果物（tunasand-export の JSON Lines）を受け取る。受け取りの URL は get で読み直す */
    download: async (id: string): Promise<Response> => {
      const current = await exports.get(id);
      if (current.state !== 'succeeded' || !current.download) throw new DataApiError(`GET /exports/${id}`, 409, JSON.stringify({ code: 'export_not_ready', params: { state: current.state } }));
      const url = new URL(current.download.url, `${base}/`);
      const res = await send(new Request(url));
      if (!res.ok) throw new DataApiError(`GET ${url.pathname}`, res.status, await res.text());
      return res;
    },
  };

  /**
   * 行をまとめてインポートする補助（開く、IMPORT_ROWS_PER_APPEND 行ずつ追加する、完了する）
   * - rows: 行の値か、JSON Lines の文字列
   * - complete: false なら開いたまま返す（後から追加するとき）
   * - 戻り値: 最後の状態と、追加で受けた行ごとの結果（入力の順）
   */
  const importRows = async (input: ImportOpenInput, rows: Iterable<unknown> | AsyncIterable<unknown> | string, { complete = true }: Readonly<{ complete?: boolean }> = {}): Promise<ImportOutcome> => {
    const opened = await imports.create(input);
    const items: ImportItemResult[] = [];
    let chunk: unknown[] = [];
    const flush = async () => {
      if (!chunk.length) return;
      const appended = await append(opened.id, chunk);
      items.push(...appended.items);
      chunk = [];
    };
    for await (const row of typeof rows === 'string' ? jsonLines(rows) : rows) {
      chunk.push(row);
      if (chunk.length === IMPORT_ROWS_PER_APPEND) await flush();
    }
    await flush();
    const last = complete ? await imports.complete(opened.id) : await imports.get(opened.id);
    return { import: last, items };
  };

  /**
   * 全データのエクスポートのアーカイブ（tar）を、部分の順にインポートする補助
   * - マニフェストの format と version が EXPORT_FORMAT でなければ例外 export_format_unsupported（何もインポートしない）
   * - 部分 files は対象 records のインポートに1件ずつ追加する
   * - 本体の名前（files/<SHA-256>）と内容の SHA-256 が合わなければ例外 bundle_hash_mismatch
   * - 形の誤り（最初のエントリが export.jsonl でない、行の数がマニフェストと違う、本体が足りない）は例外 bundle_invalid
   * - 行のない部分は飛ばす。戻り値は部分ごとの最後の状態と行ごとの結果
   */
  const importBundle = async (archive: ReadableStream<Uint8Array>, input: Readonly<{ source: string; dry_run?: boolean }>): Promise<readonly BundlePartOutcome[]> => {
    const entries = tarEntries(archive);
    const first = await entries.next();
    if (first.done || first.value.name !== EXPORT_BUNDLE.jsonl) throw new Error('bundle_invalid');
    const [head, ...lines] = jsonLines(new TextDecoder().decode(first.value.bytes));
    const manifest = head as Partial<ExportManifest> | undefined;
    if (manifest?.format !== EXPORT_FORMAT.name || manifest.version !== EXPORT_FORMAT.version || !Array.isArray(manifest.parts)) throw new Error('export_format_unsupported');
    let at = 0;
    const parts = manifest.parts.map((p) => ({ target: p.target, rows: lines.slice(at, (at += p.rows)) }));
    if (at !== lines.length) throw new Error('bundle_invalid');
    // 同じ本体を指す後ろの行のために、使い終わるまで本体を持つ
    const uses = new Map<string, number>();
    for (const part of parts) if (part.target === 'files') for (const row of part.rows as ImportFileRow[]) uses.set(row.sha256, (uses.get(row.sha256) ?? 0) + 1);
    const held = new Map<string, Uint8Array<ArrayBuffer>>();
    const bodyOf = async (sha256: string): Promise<Uint8Array<ArrayBuffer>> => {
      while (!held.has(sha256)) {
        const next = await entries.next();
        if (next.done) throw new Error('bundle_invalid');
        const named = next.value.name.startsWith(EXPORT_BUNDLE.filesDir) ? next.value.name.slice(EXPORT_BUNDLE.filesDir.length) : null;
        if (named === null || (await sha256Hex(next.value.bytes)) !== named) throw new Error('bundle_hash_mismatch');
        held.set(named, next.value.bytes);
      }
      const body = held.get(sha256)!;
      const left = (uses.get(sha256) ?? 1) - 1;
      uses.set(sha256, left);
      if (left <= 0) held.delete(sha256);
      return body;
    };
    const dryRun = input.dry_run ?? false;
    const outcomes: BundlePartOutcome[] = [];
    for (const part of parts) {
      if (!part.rows.length) continue;
      if (part.target !== 'files') {
        outcomes.push({ target: part.target, ...(await importRows({ target: part.target, source: input.source, dry_run: dryRun }, part.rows)) });
        continue;
      }
      const opened = await imports.create({ target: 'records', source: input.source, dry_run: dryRun });
      const items: ImportItemResult[] = [];
      for (const row of part.rows as ImportFileRow[]) items.push(...(await appendFile(opened.id, row, await bodyOf(row.sha256))).items);
      outcomes.push({ target: 'files', import: await imports.complete(opened.id), items });
    }
    return outcomes;
  };

  return {
    imports,
    exports,
    importRows,
    importBundle,
    /** エクスポートの終わりを待つ（intervalMs ごとに状態を読む。timeoutMs を過ぎたら export_timeout の例外） */
    waitForExport: async (id: string, { intervalMs = 2000, timeoutMs = EXPORT_WAIT_MS }: Readonly<{ intervalMs?: number; timeoutMs?: number }> = {}): Promise<ExportResource> => {
      const until = Date.now() + timeoutMs;
      for (;;) {
        const current = await exports.get(id);
        if (current.state !== 'running') return current;
        if (Date.now() >= until) throw new Error('export_timeout');
        await wait(intervalMs);
      }
    },
  };
}

/** 一括のインポートとエクスポートのクライアントの型 */
type DataClient = ReturnType<typeof createDataClient>;

