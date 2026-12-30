import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_EXIT_CODES, runApiCli } from './api.ts';
import { API_BASE } from '../internal/apiBase.ts';

const ENV = { TUNASAND_WORKSPACE_URL: 'https://workspace.example.jp', TUNASAND_ACCOUNT_TOKEN: 'tns_ut_x' };

describe('tunasand api', () => {
  const dirs: string[] = [];
  afterEach(() => {
    vi.restoreAllMocks();
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('公開の API を資格つきで1回呼び、本文のファイルを JSON で送って応答を表示する', async () => {
    const out = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const dir = mkdtempSync(join(tmpdir(), 'api-cli-'));
    dirs.push(dir);
    writeFileSync(join(dir, 'body.json'), '{"image":{"id":"f1"}}');
    const seen: Request[] = [];
    const code = await runApiCli(['patch', `${API_BASE}/collections/article/records/r1`, join(dir, 'body.json')], ENV, async (input) => (seen.push(input as Request), Response.json({ id: 'r1' })));
    expect(code).toBe(API_EXIT_CODES.ok);
    expect([seen[0]!.method, seen[0]!.url, seen[0]!.headers.get('authorization'), await seen[0]!.text()]).toEqual(['PATCH', `https://workspace.example.jp${API_BASE}/collections/article/records/r1`, 'Bearer tns_ut_x', '{"image":{"id":"f1"}}']);
    expect(out).toHaveBeenCalledWith('{"id":"r1"}');
  });

  it('4xx は応答を表示して rejected、/v0 の外のパスと本文を取らないメソッドの本文は使い方の誤り', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await runApiCli(['get', `${API_BASE}/me`], ENV, async () => Response.json({ code: 'forbidden' }, { status: 403 }))).toBe(API_EXIT_CODES.rejected);
    expect(await runApiCli(['get', '/api/me'], ENV, async () => new Response())).toBe(API_EXIT_CODES.failed);
    expect(await runApiCli(['get', `${API_BASE}/me`, 'body.json'], ENV, async () => new Response())).toBe(API_EXIT_CODES.failed);
  });
});
