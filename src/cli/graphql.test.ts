import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GRAPHQL_EXIT_CODES, runGraphqlCli } from './graphql.ts';
import { persistedDocumentsOf } from './graphql/documents.ts';
import { API_BASE } from '../internal/apiBase.ts';

/* tunasand graphql: SDL の取得 */

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** GraphQL Code Generator のバージョン7の client preset（hashAlgorithm: 'sha256'）の出力の1件 */
const GENERATED = { 'sha256:5998303a834401fa90092e9cabee056147d10de2e2baebdfd448ec1941b86633': 'fragment PostFields on Post { id title } query Post($id: ID!) { post(id: $id) { ...PostFields } }' };
const GENERATED_ID = Object.keys(GENERATED)[0]!;

const quiet = () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  return vi.spyOn(console, 'error').mockImplementation(() => undefined);
};
const dir = () => {
  const made = mkdtempSync(join(tmpdir(), 'tunasand-graphql-'));
  dirs.push(made);
  return made;
};

type Call = Readonly<{ method: string; url: string; authorization: string | null; body: string }>;
/** 呼び出しを記録する運び手（handle は URL ごとの応答） */
const recorder = (handle: (call: Call) => Response) => {
  const calls: Call[] = [];
  const f = (async (input: string | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const call = { method: request.method, url: request.url, authorization: request.headers.get('authorization'), body: await request.text() };
    calls.push(call);
    return handle(call);
  }) as unknown as typeof fetch;
  return { f, calls };
};

describe('永続化クエリの読み取り', () => {
  it('client preset の出力のキーはドキュメントの SHA-256 と一致し、16進数だけのキーも受け、違うキーは拒む', () => {
    expect(persistedDocumentsOf(GENERATED)).toEqual([{ id: GENERATED_ID, document: GENERATED[GENERATED_ID as keyof typeof GENERATED] }]);
    expect(persistedDocumentsOf({ [GENERATED_ID.slice('sha256:'.length)]: GENERATED[GENERATED_ID as keyof typeof GENERATED] })[0]!.id).toBe(GENERATED_ID);
    expect(() => persistedDocumentsOf({ [GENERATED_ID]: '{ other }' })).toThrow('document_id_mismatch');
    expect(() => persistedDocumentsOf([])).toThrow('invalid_documents');
  });
});

describe('tunasand graphql schema', () => {
  it('SDL を API キーで取得して書き、--check は同じなら ok、違えば drift', async () => {
    quiet();
    const out = join(dir(), 'schema.graphql');
    const { f, calls } = recorder(() => Response.json({ sdl: 'type Query { a: String }' }));
    const env = { TUNASAND_API_KEY: 'k', TUNASAND_DELIVERY_URL: `https://demo--api.example${API_BASE}/` };
    expect(await runGraphqlCli(['schema', '--out', out], env, f)).toBe(GRAPHQL_EXIT_CODES.ok);
    expect([calls[0]!.url, calls[0]!.authorization, readFileSync(out, 'utf8')]).toEqual([`https://demo--api.example${API_BASE}/graphql/schema`, 'Bearer k', 'type Query { a: String }\n']);
    expect(await runGraphqlCli(['schema', '--out', out, '--check'], env, f)).toBe(GRAPHQL_EXIT_CODES.ok);
    writeFileSync(out, 'type Query { b: String }\n');
    expect(await runGraphqlCli(['schema', '--out', out, '--check'], env, f)).toBe(GRAPHQL_EXIT_CODES.drift);
    expect(await runGraphqlCli(['schema', '--out', out], { TUNASAND_DELIVERY_URL: 'https://x' }, f)).toBe(GRAPHQL_EXIT_CODES.failed);
  });
});

describe('tunasand graphql', () => {
  it('schema のほかのサブコマンドは使い方を出して failed', async () => {
    const error = quiet();
    for (const command of ['push', 'prune', 'register']) expect(await runGraphqlCli([command, '--documents', 'persisted-documents.json'], {}, recorder(() => Response.json({})).f)).toBe(GRAPHQL_EXIT_CODES.failed);
    expect(String(error.mock.calls.at(-1)?.[0])).toContain('usage: tunasand graphql schema');
  });
});
