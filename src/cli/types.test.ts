/// <reference types="node" />
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runTypesCli, TYPES_EXIT_CODES } from './types.ts';
import { API_BASE } from '../internal/apiBase.ts';

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const TAG = '01900000-0000-7000-8000-000000000074';
const NOTE = '01900000-0000-7000-8000-000000000075';
const tagValues = (properties: Record<string, unknown> = {}) => ({ type: 'object', properties: { _id: { type: 'string' }, _slug: { type: 'string' }, name: { type: ['string', 'null'] }, ...properties }, required: ['_id', '_slug'], additionalProperties: false });
const schemaOf = (values: unknown = tagValues()) => ({
  schema: { collections: [{ id: TAG, slug: 'tag', fields: [] }, { id: NOTE, slug: 'note', fields: [] }] },
  revision: 1,
  resolved_collections: { [TAG]: { delivered_values_schema: values }, [NOTE]: { delivered_values_schema: null } },
});

describe('tunasand types', () => {
  const quiet = () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    return vi.spyOn(console, 'error').mockImplementation(() => undefined);
  };
  const fetcher = (body: unknown = schemaOf()) => {
    const calls: Request[] = [];
    const f = (async (request: Request) => (calls.push(request), Response.json(body))) as unknown as typeof fetch;
    return { f, calls };
  };
  const env = { TUNASAND_ACCOUNT_TOKEN: 't', TUNASAND_WORKSPACE_URL: 'https://demo--api.example' };

  it('get_schema の配信の値の JSON Schema から型を書き込み、--check は同じなら ok で違えば drift であること', async () => {
    const error = quiet();
    const made = mkdtempSync(join(tmpdir(), 'tunasand-types-'));
    dirs.push(made);
    const out = join(made, 'content-types.ts');
    const { f, calls } = fetcher();
    expect(await runTypesCli(['--out', out], env, f)).toBe(0);
    expect(calls[0]!.url).toBe(`https://demo--api.example${API_BASE}/schema`);
    expect(calls[0]!.headers.get('authorization')).toBe('Bearer t');
    const source = readFileSync(out, 'utf8');
    expect(source).toContain('export interface Tag {');
    expect(source).toContain('tag: Tag');
    expect(source).not.toContain('Note');
    expect(source).toContain('export const COLLECTION_SLUGS = ["tag"] as const;');
    expect(await runTypesCli(['--out', out, '--check'], env, f)).toBe(0);
    expect(await runTypesCli(['--out', out, '--check'], env, fetcher(schemaOf(tagValues({ slug: { type: 'string' } }))).f)).toBe(TYPES_EXIT_CODES.drift);
    expect(String(error.mock.calls.at(-1)![0])).toMatch(/^schema_drift:/);
    // 改行が CRLF に変わったファイル（Windows の checkout）もずれにしない
    writeFileSync(out, readFileSync(out, 'utf8').replace(/\n/g, '\r\n'));
    expect(await runTypesCli(['--out', out, '--check'], env, f)).toBe(0);
  });

  it('コレクションの $defs をまとめ、同じ名前の違う部品は conflicting_definition の failed であること', async () => {
    const error = quiet();
    const made = mkdtempSync(join(tmpdir(), 'tunasand-types-'));
    dirs.push(made);
    const out = join(made, 'content-types.ts');
    const file = { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false };
    const withFile = (def: unknown) => ({ ...tagValues({ image: { anyOf: [{ $ref: '#/$defs/DeliveredFile' }, { type: 'null' }] } }), $defs: { DeliveredFile: def } });
    const two = (a: unknown, b: unknown) => ({ ...schemaOf(withFile(a)), resolved_collections: { [TAG]: { delivered_values_schema: withFile(a) }, [NOTE]: { delivered_values_schema: withFile(b) } } });
    expect(await runTypesCli(['--out', out], env, fetcher(two(file, file)).f)).toBe(0);
    expect(readFileSync(out, 'utf8').match(/export interface DeliveredFile \{/g)).toHaveLength(1);
    expect(await runTypesCli(['--out', out], env, fetcher(two(file, { ...file, required: [] })).f)).toBe(TYPES_EXIT_CODES.failed);
    expect(String(error.mock.calls.at(-1)![0])).toMatch(/^conflicting_definition: .*DeliveredFile/);
  });

  it('引数と資格の不足とワークスペースの拒否は failed、ワークスペースに届かないときは unreachable であること', async () => {
    const error = quiet();
    const { f } = fetcher();
    expect(await runTypesCli([], env, f)).toBe(TYPES_EXIT_CODES.failed);
    expect(await runTypesCli(['--out', 'x.ts'], { TUNASAND_ACCOUNT_TOKEN: 't' }, f)).toBe(TYPES_EXIT_CODES.failed);
    expect(error.mock.calls.map((c) => String(c[0]).split(':')[0])).toEqual(['usage', 'missing_env']);
    const status = (code: number) => (async () => new Response('{"code":"x"}', { status: code })) as unknown as typeof fetch;
    expect(await runTypesCli(['--out', 'x.ts', '--check'], env, status(401))).toBe(TYPES_EXIT_CODES.failed);
    expect(String(error.mock.calls.at(-1)![0])).toMatch(/^fetch_failed: 401/);
    expect(await runTypesCli(['--out', 'x.ts', '--check'], env, status(503))).toBe(TYPES_EXIT_CODES.unreachable);
    const offline = (async () => {
      throw new TypeError('fetch failed', { cause: new Error('ECONNRESET') });
    }) as unknown as typeof fetch;
    expect(await runTypesCli(['--out', 'x.ts', '--check'], env, offline)).toBe(TYPES_EXIT_CODES.unreachable);
    expect(String(error.mock.calls.at(-1)![0])).toBe('workspace_unreachable: fetch failed（ECONNRESET）');
    expect(await runTypesCli(['--out', 'x.ts', '--check'], env, fetcher({ schema: null }).f)).toBe(TYPES_EXIT_CODES.failed);
    expect(String(error.mock.calls.at(-1)![0])).toMatch(/^invalid_response:/);
  });

  it('知らない引数、値のない選択肢、繰り返し、ほかの形の選択肢は送らずに invalid_argument の failed であること', async () => {
    const error = quiet();
    const { f, calls } = fetcher();
    const invalid = async (argv: string[]) => {
      expect(await runTypesCli(argv, env, f)).toBe(TYPES_EXIT_CODES.failed);
      return String(error.mock.calls.at(-2)![0]);
    };
    expect(await invalid(['--out', 'x.ts', '--projet', 'p1'])).toBe('invalid_argument: --projet');
    expect(await invalid(['--out', 'x.ts', 'extra'])).toBe('invalid_argument: extra');
    expect(await invalid(['--out', 'x.ts', '--project'])).toBe('invalid_argument: --project');
    expect(await invalid(['--out', '--check'])).toBe('invalid_argument: --out');
    expect(await invalid(['--out', 'x.ts', '--check', '--check'])).toBe('invalid_argument: --check');
    expect(await invalid(['--out', 'x.ts', '--dir', 'app'])).toBe('invalid_argument: --dir');
    expect(await invalid(['--app', '--project', 'p1'])).toBe('invalid_argument: --project');
    expect(String(error.mock.calls.at(-1)![0])).toMatch(/^usage:/);
    expect(calls).toEqual([]);
  });

  it('--project は環境変数の資格と併せると送らずに project_with_env の failed であること', async () => {
    const error = quiet();
    const { f, calls } = fetcher();
    expect(await runTypesCli(['--out', 'x.ts', '--project', 'p1'], env, f)).toBe(TYPES_EXIT_CODES.failed);
    expect(String(error.mock.calls.at(-1)![0])).toMatch(/^project_with_env:/);
    expect(calls).toEqual([]);
  });

  it('--project のプロジェクトが所属になければ project_not_found の failed であること', async () => {
    const error = quiet();
    const dir = mkdtempSync(join(tmpdir(), 'tunasand-types-'));
    dirs.push(dir);
    writeFileSync(join(dir, 'credentials.json'), JSON.stringify({ console: 'https://console.example', refreshToken: 'r', access: { token: 'tns_cat_x', expiresAt: Math.floor(Date.now() / 1000) + 3600 } }));
    const listed = (async () => Response.json({ data: [], next_cursor: null })) as unknown as typeof fetch;
    expect(await runTypesCli(['--out', 'x.ts', '--project', 'p1'], { TUNASAND_CONFIG_DIR: dir, TUNASAND_CREDENTIAL_STORE: 'file' }, listed)).toBe(TYPES_EXIT_CODES.failed);
    expect(String(error.mock.calls.at(-1)![0])).toMatch(/^project_not_found: p1/);
  });
});
