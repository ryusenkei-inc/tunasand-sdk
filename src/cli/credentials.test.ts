import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sealTo } from '../internal/sealedValue.ts';
import { CREDENTIALS_EXIT_CODES, envFileValue, runCredentialsCli, withEnvFileValue } from './credentials.ts';
import { API_BASE } from '../internal/apiBase.ts';

const KEY = 'tns_sk_live_value_0000000000000000000000000000';
const ENV = { TUNASAND_WORKSPACE_URL: 'https://workspace.example.jp', TUNASAND_ACCOUNT_TOKEN: 'tns_ut_x' };
const ISSUED = { id: 'k1', label: '試験', permissions: { '*': { access: 'read' } }, tail: '••••0000', delivered_to: 'sealed' };

describe('.env の読み書き', () => {
  it('キーの値を読み（引用符を外す）、置き換えるか末尾に足す。改行の形は元のまま', () => {
    expect(envFileValue('A=1\nexport B="two"\n', 'B')).toBe('two');
    expect(envFileValue('A=1\n', 'B')).toBeNull();
    expect(withEnvFileValue('A=1\r\nB=old\r\n', 'B', 'new')).toBe('A=1\r\nB=new\r\n');
    expect(withEnvFileValue('A=1\n', 'B', 'v')).toBe('A=1\nB=v\n');
    expect(withEnvFileValue('', 'B', 'v')).toBe('B=v\n');
  });
});

describe('tunasand api-key と secret', () => {
  let dir: string;
  let out: string[];
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tunasand-cli-'));
    out = [];
    vi.spyOn(console, 'log').mockImplementation((line: string) => void out.push(line));
    vi.spyOn(console, 'error').mockImplementation((line: string) => void out.push(line));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  /** 要求を記録し、手元への発行には公開鍵で封じた値を返す試験の送り先 */
  const server = (requests: { method: string; path: string; body: unknown }[]) =>
    (async (input: RequestInfo | URL) => {
      const request = input as Request;
      const body = request.method === 'GET' || request.method === 'DELETE' ? null : await request.json();
      const path = new URL(request.url).pathname;
      requests.push({ method: request.method, path, body });
      if (path === `${API_BASE}/api-keys:create-sealed`) return Response.json({ ...ISSUED, sealed: await sealTo((body as { public_key: JsonWebKey }).public_key, KEY) }, { status: 201 });
      if (path === `${API_BASE}/api-keys`) return Response.json({ data: [ISSUED] });
      if (request.method === 'DELETE') return new Response(null, { status: 204 });
      return Response.json({ ...ISSUED, delivered_to: 'channel:c1/channel_access_token' });
    }) as typeof fetch;

  it('create: 封じた値を受けて .env のキーに書き、値は出力に出さない。同じキーがあれば発行しない', async () => {
    const requests: { method: string; path: string; body: unknown }[] = [];
    const file = join(dir, '.env');
    writeFileSync(file, 'OTHER=1\n');
    expect(await runCredentialsCli('api-key', ['create', '--label', '試験', '--env-file', file, '--env-key', 'TUNASAND_API_KEY', '--expires-in-days', '30'], ENV, server(requests))).toBe(CREDENTIALS_EXIT_CODES.ok);
    expect(readFileSync(file, 'utf8')).toBe(`OTHER=1\nTUNASAND_API_KEY=${KEY}\n`);
    expect(requests[0]).toMatchObject({ method: 'POST', path: `${API_BASE}/api-keys:create-sealed`, body: { label: '試験', expires_in_days: 30, public_key: { kty: 'EC', crv: 'P-256' } } });
    expect(JSON.stringify(requests)).not.toContain(KEY);
    expect(out.join('\n')).not.toContain(KEY);
    expect(await runCredentialsCli('api-key', ['create', '--label', '試験', '--env-file', file, '--env-key', 'TUNASAND_API_KEY'], ENV, server(requests))).toBe(CREDENTIALS_EXIT_CODES.rejected);
    expect(requests).toHaveLength(1);
  });

  it('create の秘密値の届け先と rotate: 届け先は Tunasand の中、手元の鍵の再発行は新しく発行して古い鍵を削除する', async () => {
    const requests: { method: string; path: string; body: unknown }[] = [];
    expect(await runCredentialsCli('api-key', ['create', '--label', '試験', '--channel', 'c1', '--key', 'channel_access_token'], ENV, server(requests))).toBe(0);
    expect(requests[0]).toMatchObject({ path: `${API_BASE}/api-keys:deliver`, body: { to: { owner: 'channel', id: 'c1', key: 'channel_access_token' } } });
    const file = join(dir, '.env');
    expect(await runCredentialsCli('api-key', ['rotate', '--id', 'k1', '--env-file', file, '--env-key', 'K'], ENV, server(requests))).toBe(0);
    expect(requests.slice(1).map((r) => `${r.method} ${r.path}`)).toEqual([`GET ${API_BASE}/api-keys`, `POST ${API_BASE}/api-keys:create-sealed`, `DELETE ${API_BASE}/api-keys/k1`]);
    expect(envFileValue(readFileSync(file, 'utf8'), 'K')).toBe(KEY);
  });

  it('secret set: .env のキーの値を書き込みだけの経路へ送り、値は出力に出さない。値がなければ送らない', async () => {
    const requests: { method: string; path: string; body: unknown }[] = [];
    const file = join(dir, '.env');
    writeFileSync(file, 'LINE_SECRET=line-secret-value\n');
    expect(await runCredentialsCli('secret', ['set', '--channel', 'c1', '--key', 'channel_secret', '--from-env', 'LINE_SECRET', '--env-file', file], ENV, server(requests))).toBe(0);
    expect(requests).toEqual([{ method: 'PATCH', path: `${API_BASE}/channels/c1/secrets/channel_secret`, body: { value: 'line-secret-value' } }]);
    expect(out.join('\n')).not.toContain('line-secret-value');
    expect(await runCredentialsCli('secret', ['set', '--channel', 'c1', '--key', 'channel_secret', '--from-env', 'NONE', '--env-file', file], ENV, server(requests))).toBe(CREDENTIALS_EXIT_CODES.failed);
    expect(await runCredentialsCli('secret', ['nope'], ENV, server(requests))).toBe(CREDENTIALS_EXIT_CODES.failed);
    expect(requests).toHaveLength(1);
  });
});
