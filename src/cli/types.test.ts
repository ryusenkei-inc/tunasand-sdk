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

const TYPES = [{ id: '01900000-0000-7000-8000-000000000074', slug: 'tag', label: 'タグ', fields: [{ key: 'name', label: '名前', type: 'text', max_length: 20 }] }];

describe('tunasand types', () => {
  const quiet = () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    return vi.spyOn(console, 'error').mockImplementation(() => undefined);
  };
  const fetcher = (collections: unknown = TYPES) => {
    const calls: [string, RequestInit | undefined][] = [];
    const f = (async (url: string, init?: RequestInit) => (calls.push([url, init]), Response.json({ data: collections, next_cursor: null }))) as unknown as typeof fetch;
    return { f, calls };
  };
  const env = { TUNASAND_API_KEY: 'k', TUNASAND_DELIVERY_URL: `https://demo--api.example${API_BASE}/` };

  it('配信 API の /collections を鍵で取得して書き込み、--check は同じなら ok・違えば drift', async () => {
    const error = quiet();
    const made = mkdtempSync(join(tmpdir(), 'tunasand-types-'));
    dirs.push(made);
    const out = join(made, 'content-types.ts');
    const { f, calls } = fetcher();
    expect(await runTypesCli(['--out', out], env, f)).toBe(0);
    expect(calls[0]![0]).toBe(`https://demo--api.example${API_BASE}/collections`);
    expect(new Headers(calls[0]![1]!.headers).get('authorization')).toBe('Bearer k');
    expect(readFileSync(out, 'utf8')).toContain('export type Tag = ItemSystemValues & Readonly<{');
    expect(await runTypesCli(['--out', out, '--check'], env, f)).toBe(0);
    // 表示名・上限の変更はずれにしない、項目の追加はずれ
    expect(await runTypesCli(['--out', out, '--check'], env, fetcher([{ ...TYPES[0], label: '話題', fields: [{ ...TYPES[0]!.fields[0], label: '名', max_length: 40 }] }]).f)).toBe(0);
    expect(await runTypesCli(['--out', out, '--check'], env, fetcher([{ ...TYPES[0], fields: [...TYPES[0]!.fields, { key: 'slug', label: 'スラッグ', type: 'text' }] }]).f)).toBe(TYPES_EXIT_CODES.drift);
    expect(String(error.mock.calls.at(-1)![0])).toMatch(/^schema_drift:/);
    // 改行が CRLF に変わったファイル（Windows の checkout）もずれにしない
    writeFileSync(out, readFileSync(out, 'utf8').replace(/\n/g, '\r\n'));
    expect(await runTypesCli(['--out', out, '--check'], env, f)).toBe(0);
  });

  it('引数と鍵の不足とワークスペースの拒否は failed、ワークスペースに届かないときは unreachable（ずれと区別）', async () => {
    const error = quiet();
    const { f } = fetcher();
    expect(await runTypesCli([], env, f)).toBe(TYPES_EXIT_CODES.failed);
    expect(await runTypesCli(['--out', 'x.ts'], { TUNASAND_API_KEY: 'k' }, f)).toBe(TYPES_EXIT_CODES.failed);
    expect(await runTypesCli(['--out', 'x.ts'], { TUNASAND_DELIVERY_URL: 'https://workspace.example' }, f)).toBe(TYPES_EXIT_CODES.failed);
    expect(error.mock.calls.map((c) => String(c[0]).split(':')[0])).toEqual(['usage', 'missing_url', 'missing_api_key']);
    const status = (code: number) => (async () => new Response('{"code":"x"}', { status: code })) as unknown as typeof fetch;
    expect(await runTypesCli(['--out', 'x.ts', '--check'], env, status(401))).toBe(TYPES_EXIT_CODES.failed);
    expect(String(error.mock.calls.at(-1)![0])).toMatch(/^fetch_failed: 401/);
    expect(await runTypesCli(['--out', 'x.ts', '--check'], env, status(503))).toBe(TYPES_EXIT_CODES.unreachable);
    const offline = (async () => {
      throw new TypeError('fetch failed', { cause: new Error('ECONNRESET') });
    }) as unknown as typeof fetch;
    expect(await runTypesCli(['--out', 'x.ts', '--check'], env, offline)).toBe(TYPES_EXIT_CODES.unreachable);
    expect(String(error.mock.calls.at(-1)![0])).toBe(`workspace_unreachable: https://demo--api.example${API_BASE}/ fetch failed（ECONNRESET）`);
    expect(await runTypesCli(['--out', 'x.ts', '--check'], env, fetcher(null).f)).toBe(TYPES_EXIT_CODES.failed);
    expect(String(error.mock.calls.at(-1)![0])).toMatch(/^invalid_response:/);
  });

  it('SDK が知らない項目の型は、項目の道と型を示す unknown_field_type の failed（例外で止まらない）', async () => {
    const error = quiet();
    const future = [{ ...TYPES[0], fields: [{ key: 'place', label: '場所', type: 'location' }] }];
    expect(await runTypesCli(['--out', 'x.ts', '--check'], env, fetcher(future).f)).toBe(TYPES_EXIT_CODES.failed);
    expect(String(error.mock.calls.at(-1)![0])).toMatch(/^unknown_field_type: tag\.place の型 location /);
  });
});
