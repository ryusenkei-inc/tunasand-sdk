import { PortFileReference, PortFileUrl } from '../ports/files.ts';
import { CALENDAR_PORT, IMAGE_GENERATION_PORT, MAIL_TRANSPORT_PORT, MESSAGE_PORT, PAYMENT_PORT, SEARCH_PORT, SPEECH_TO_TEXT_PORT, TEXT_TO_SPEECH_PORT } from './values.ts';

/* ポートの操作（コアの契約の portOperations.ts と同じ定義と本体の形）
   - コアは種類 request の provide でポートの操作を呼ぶ。入力は args の key の値の JSON のオブジェクト
   - 提供の関数は scope の後に args の順で受ける。結果の processing は 202 と { ticket, check_at, progress? }（progress は { done, total, unit }。status の結果も同じ）。例外は実行の失敗で、コアは一時的な失敗にする
   - 入力の参照 { $ref, type, bytes } は PortFileReference、署名つき URL { $url, type, bytes } は PortFileUrl にする。結果は参照と URL を持てない */

type PortOperation = Readonly<{ args: readonly string[]; mode: 'sync' | 'job' }>;

const sync = (...args: string[]): PortOperation => ({ args, mode: 'sync' });
const job = (...args: string[]): PortOperation => ({ args, mode: 'job' });

/** 提供者を呼ぶポートの操作（ポート → 操作の名前 → 定義） */
export const PORT_OPERATIONS = {
  [MESSAGE_PORT]: { send: sync('request', 'channel'), fetchContent: job('request', 'channel'), markRead: sync('readMark', 'channel') },
  [PAYMENT_PORT]: { checkout: sync('request', 'channel'), portal: sync('request', 'channel'), confirm: sync('request', 'channel'), changeSubscription: sync('request', 'channel') },
  [CALENDAR_PORT]: { readBusy: sync('channels', 'range'), upsertEvent: sync('channel', 'key', 'event'), deleteEvent: sync('channel', 'key'), listEvents: sync('channel', 'range') },
  [SEARCH_PORT]: { readPerformance: job('channel', 'query'), inspectUrl: job('channel', 'url'), properties: sync('connectionId') },
  [SPEECH_TO_TEXT_PORT]: { transcribe: job('request'), status: job('ticket') },
  [IMAGE_GENERATION_PORT]: { generate: job('request') },
  [TEXT_TO_SPEECH_PORT]: { synthesize: job('request'), voices: sync() },
  [MAIL_TRANSPORT_PORT]: { send: sync('mail') },
} as const satisfies Readonly<Record<string, Readonly<Record<string, PortOperation>>>>;

/** ポートの操作の入力の key（定義のない組は null） */
export function portArgsOf(port: string, method: string): readonly string[] | null {
  const methods: Readonly<Record<string, PortOperation>> | undefined = Object.hasOwn(PORT_OPERATIONS, port) ? PORT_OPERATIONS[port as keyof typeof PORT_OPERATIONS] : undefined;
  return methods && Object.hasOwn(methods, method) ? methods[method]!.args : null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

type Files = Map<string, Blob>;

/** 値の中のファイルを部分の参照にした JSON の値（Blob は $file、Uint8Array は $bytes） */
function withoutFiles(value: unknown, files: Files): unknown {
  if (value instanceof PortFileReference || value instanceof PortFileUrl) throw new Error('port_body_invalid');
  if (value instanceof Blob) {
    const name = `f${files.size}`;
    files.set(name, value);
    return { $file: name, type: value.type };
  }
  if (value instanceof Uint8Array) {
    const name = `f${files.size}`;
    files.set(name, new Blob([value as Uint8Array<ArrayBuffer>]));
    return { $bytes: name };
  }
  if (Array.isArray(value)) return value.map((v) => withoutFiles(v, files));
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withoutFiles(v, files)]));
  return value;
}

/** 部分の参照をファイルに戻した値 */
async function withFiles(value: unknown, form: FormData | null): Promise<unknown> {
  if (Array.isArray(value)) return Promise.all(value.map((v) => withFiles(v, form)));
  if (!isRecord(value)) return value;
  if (typeof value.$url === 'string') return new PortFileUrl(value.$url, typeof value.type === 'string' ? value.type : '', typeof value.bytes === 'number' ? value.bytes : 0);
  if (typeof value.$ref === 'string') return new PortFileReference(value.$ref, typeof value.type === 'string' ? value.type : '', typeof value.bytes === 'number' ? value.bytes : 0);
  const named = typeof value.$file === 'string' ? value.$file : typeof value.$bytes === 'string' ? value.$bytes : null;
  if (named !== null) {
    const part = form?.get(named);
    if (!(part instanceof Blob)) throw new Error('port_body_invalid');
    return typeof value.$file === 'string' ? new Blob([part], { type: typeof value.type === 'string' ? value.type : '' }) : new Uint8Array(await part.arrayBuffer());
  }
  return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await withFiles(v, form)] as const)));
}

/** 要求の入力（JSON か、部分 input とファイルの multipart/form-data） */
export async function portInputOf(request: Request): Promise<Readonly<Record<string, unknown>>> {
  const type = request.headers.get('content-type') ?? '';
  const form = type.startsWith('multipart/form-data') ? await request.formData() : null;
  const json = form ? form.get('input') : await request.text();
  if (typeof json !== 'string') throw new Error('port_body_invalid');
  const input = await withFiles(JSON.parse(json) as unknown, form);
  if (!isRecord(input)) throw new Error('port_body_invalid');
  return input;
}

/** 提供の関数の結果の応答（processing は 202、ファイルのある結果は部分 output とファイルの multipart/form-data） */
export function portResultResponse(result: unknown): Response {
  if (isRecord(result) && result.status === 'processing' && typeof result.ticket === 'string' && typeof result.checkAt === 'string')
    return Response.json({ ticket: result.ticket, check_at: result.checkAt, ...(isRecord(result.progress) && { progress: result.progress }) }, { status: 202 });
  const files: Files = new Map();
  const json = JSON.stringify(withoutFiles(result, files) ?? null);
  if (!files.size) return new Response(json, { headers: { 'content-type': 'application/json' } });
  const form = new FormData();
  form.set('output', json);
  for (const [name, file] of files) form.set(name, file);
  return new Response(form);
}
