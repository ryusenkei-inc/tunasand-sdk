import { describe, expect, it } from 'vitest';
import { tarEnd, tarHeader, tarPadding } from './tar.ts';
import { DataApiError } from '../../internal/apiClient.ts';
import { createDataClient } from './data.ts';
import { IMPORT_ROWS_PER_APPEND } from './wire.ts';
import { API_BASE } from '../../internal/apiBase.ts';

/* 一括のインポートとエクスポートのクライアント: 経路、認証情報、行の分け方、再送の Idempotency-Key、受け取り */

const BASE = `https://p1--api.example${API_BASE}`;

const resource = (id: string, state = 'open') => ({ id, target: 'records', source: 's', dry_run: false, state, rows: 0, counts: {}, created_at: '', appended_at: '', completed_at: null, expires_at: null });

/** 受けた要求を記録し、応答を順に返す運び手 */
function fakeFetch(respond: (request: Request, body: unknown) => Response | Promise<Response>) {
  const calls: { method: string; url: string; headers: Headers; body: unknown }[] = [];
  const send = async (request: Request) => {
    const text = request.method === 'GET' ? '' : await request.text();
    const body: unknown = text ? JSON.parse(text) : undefined;
    calls.push({ method: request.method, url: request.url, headers: request.headers, body });
    return respond(request, body);
  };
  return { calls, send };
}

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

describe('createDataClient', () => {
  it('アカウントの資格のトークンを付けて基点からの相対の経路を呼ぶ', async () => {
    const { calls, send } = fakeFetch(() => json(resource('i1')));
    const client = createDataClient({ base: `${BASE}/`, token: 't1', fetch: send });
    await client.imports.create({ target: 'records', source: 's' });
    await client.imports.listItems('i1', { status: 'skipped' });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`POST ${BASE}/imports`, `GET ${BASE}/imports/i1/items?filter%5Bstatus%5D%5Beq%5D=skipped`]);
    expect(calls[0]!.headers.get('authorization')).toBe('Bearer t1');
  });

  it('トークンがなければ作らない', () => {
    expect(() => createDataClient({ base: BASE, token: '' })).toThrow('missing_account_token');
  });

  it('importRows は行を上限ずつ追加して完了する', async () => {
    const { calls, send } = fakeFetch((request, body) => {
      if (request.url.endsWith(':append')) return json({ ...resource('i1'), items: (body as { rows: unknown[] }).rows.map((_, i) => ({ row: i + 1, status: 'created', collection: 'post', id: null, issues: [] })) });
      return json(resource('i1', request.url.endsWith(':complete') ? 'completed' : 'open'), request.method === 'POST' && request.url.endsWith('/imports') ? 201 : 200);
    });
    const client = createDataClient({ base: BASE, token: 't', fetch: send });
    const rows = Array.from({ length: IMPORT_ROWS_PER_APPEND * 2 + 1 }, (_, i) => ({ collection: 'post', origin_id: String(i) }));
    const result = await client.importRows({ target: 'records', source: 's' }, rows.map((r) => JSON.stringify(r)).join('\n'));
    const appends = calls.filter((c) => c.url.endsWith(':append'));
    expect(appends.map((c) => (c.body as { rows: unknown[] }).rows.length)).toEqual([IMPORT_ROWS_PER_APPEND, IMPORT_ROWS_PER_APPEND, 1]);
    expect(result.items).toHaveLength(rows.length);
    expect(result.import.state).toBe('completed');
  });

  it('失敗した追加は同じ Idempotency-Key で再送し、入力の誤りは再送しない', async () => {
    let failures = 1;
    const { calls, send } = fakeFetch(() => (failures-- > 0 ? new Response('', { status: 503 }) : json({ ...resource('i1'), items: [] })));
    const client = createDataClient({ base: BASE, token: 't', fetch: send });
    await client.imports.append('i1', [{}], 'k1');
    expect(calls.map((c) => c.headers.get('idempotency-key'))).toEqual(['k1', 'k1']);

    const refused = fakeFetch(() => json({ code: 'invalid_input', request_id: 'r1' }, 400));
    const error = await createDataClient({ base: BASE, token: 't', fetch: refused.send }).imports.append('i1', [{}]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DataApiError);
    expect(error).toMatchObject({ status: 400, code: 'invalid_input', requestId: 'r1' });
    expect(refused.calls).toHaveLength(1);
  });

  it('受け取りは読み直した署名つきの URL を資格なしで呼ぶ', async () => {
    const { calls, send } = fakeFetch((request) => {
      if (request.url.includes('/artifact')) return new Response('{"format":"tunasand-export"}\n');
      return json({ id: 'e1', target: 'records', state: 'succeeded', rows: 0, created_at: '', completed_at: '', expires_at: '', download: { url: `${API_BASE}/exports/e1/artifact?expires=1&signature=s`, expires_at: '' } });
    });
    const client = createDataClient({ base: BASE, token: 't', fetch: send });
    expect(await (await client.exports.download('e1')).text()).toContain('tunasand-export');
    expect(calls[1]!.url).toBe(`https://p1--api.example${API_BASE}/exports/e1/artifact?expires=1&signature=s`);
    expect(calls[1]!.headers.get('authorization')).toBeNull();
  });
});

describe('importBundle', () => {
  const enc = new TextEncoder();
  const body = enc.encode('本体');
  const shaOf = async (bytes: Uint8Array<ArrayBuffer>) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

  /** アーカイブ（manifest の上書きと、本体の差し替えを受ける） */
  const archiveOf = async ({ version = 1, content = body }: Readonly<{ version?: number; content?: Uint8Array<ArrayBuffer> }> = {}) => {
    const sha256 = await shaOf(body);
    const file = { origin_id: 'f1', sha256, size: body.length, mime_type: 'application/pdf', kind: 'other', name: null, alt: '', audience: 'public', width: 0, height: 0 };
    const lines = [{ format: 'tunasand-export', version, target: 'all', exported_at: '', parts: [{ target: 'settings', rows: 0 }, { target: 'files', rows: 2 }, { target: 'records', rows: 1 }] }, file, { ...file, origin_id: 'f2' }, { collection: 'c', origin_id: 'r1', fields: { doc: { $file: 'f1' } } }];
    const jsonl = enc.encode(lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
    const parts = [tarHeader('export.jsonl', jsonl.length), jsonl, tarPadding(jsonl.length), tarHeader(`files/${sha256}`, content.length), content, tarPadding(content.length), tarEnd()];
    return new Blob(parts).stream();
  };

  const recorder = () => {
    const calls: string[] = [];
    const files: string[] = [];
    const send = async (request: Request) => {
      const path = new URL(request.url).pathname.replace(API_BASE, '');
      calls.push(`${request.method} ${path}`);
      if (path.endsWith(':append-file')) {
        const form = await request.formData();
        files.push(`${(JSON.parse(String(form.get('row'))) as { origin_id: string }).origin_id}:${await (form.get('content') as Blob).text()}`);
        return json({ ...resource('i1'), items: [{ row: 1, status: 'created', collection: 'files', id: 'x', issues: [] }] });
      }
      if (path.endsWith(':append')) return json({ ...resource('i1'), items: [{ row: 1, status: 'created', collection: 'c', id: 'r', issues: [] }] });
      return json(resource('i1', path.endsWith(':complete') ? 'completed' : 'open'), path === '/imports' ? 201 : 200);
    };
    return { calls, files, send };
  };

  it('部分の順にインポートし、部分 files は対象 records のインポートに本体と1件ずつ追加する（同じ本体の行は同じ内容）', async () => {
    const { calls, files, send } = recorder();
    const outcomes = await createDataClient({ base: BASE, token: 't', fetch: send }).importBundle(await archiveOf(), { source: 'old' });
    expect(outcomes.map((o) => [o.target, o.items.length])).toEqual([
      ['files', 2],
      ['records', 1],
    ]);
    expect(files).toEqual(['f1:本体', 'f2:本体']);
    expect(calls).toEqual(['POST /imports', 'POST /imports/i1:append-file', 'POST /imports/i1:append-file', 'POST /imports/i1:complete', 'POST /imports', 'POST /imports/i1:append', 'POST /imports/i1:complete']);
  });

  it('知らない形式のバージョンは何も送らずに拒み、名前の SHA-256 に合わない本体は追加しない', async () => {
    const unknown = recorder();
    await expect(createDataClient({ base: BASE, token: 't', fetch: unknown.send }).importBundle(await archiveOf({ version: 2 }), { source: 'old' })).rejects.toThrow('export_format_unsupported');
    expect(unknown.calls).toEqual([]);
    const changed = recorder();
    await expect(createDataClient({ base: BASE, token: 't', fetch: changed.send }).importBundle(await archiveOf({ content: enc.encode('別の本体') }), { source: 'old' })).rejects.toThrow('bundle_hash_mismatch');
    expect(changed.files).toEqual([]);
  });
});
