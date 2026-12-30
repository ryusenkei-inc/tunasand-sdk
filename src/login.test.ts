import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LoginError, loginProjectTokens } from './login.ts';
import { API_BASE } from './internal/apiBase.ts';

const CONSOLE = 'https://console.example';
const PROJECT = { id: 'p1', host: 'p1--trial.example.jp' };

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** 設定のディレクトリ（credential があればログイン済み） */
function configEnv(credential?: unknown) {
  const dir = mkdtempSync(join(tmpdir(), 'tunasand-login-'));
  dirs.push(dir);
  if (credential) writeFileSync(join(dir, 'credentials.json'), JSON.stringify(credential));
  return { TUNASAND_CONFIG_DIR: dir, TUNASAND_CREDENTIAL_STORE: 'file' };
}

const signedIn = () => ({ console: CONSOLE, refreshToken: 'r', access: { token: 'tns_cat_x', expiresAt: Math.floor(Date.now() / 1000) + 3600 } });

describe('loginProjectTokens', () => {
  it('設定のディレクトリの資格で引き継ぎを交換し、同じプロジェクトには交換したトークンを使い回すこと', async () => {
    const calls: string[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push(`${init.method} ${url}`);
      if (url === `${CONSOLE}/api/cli/handoff`) return Response.json({ action: 'https://p1--trial.example.jp/auth/cli/token', token: 'h' });
      return Response.json({ access_token: 'tns_pat_1', api_base: `https://p1--trial.example.jp${API_BASE}`, expires_in: 3600 });
    }) as typeof fetch;
    const tokens = loginProjectTokens(configEnv(signedIn()), fetcher);
    expect(await tokens(PROJECT)).toEqual({ token: 'tns_pat_1', apiBase: `https://p1--trial.example.jp${API_BASE}` });
    expect(await tokens(PROJECT)).toEqual({ token: 'tns_pat_1', apiBase: `https://p1--trial.example.jp${API_BASE}` });
    expect(calls).toEqual([`POST ${CONSOLE}/api/cli/handoff`, 'POST https://p1--trial.example.jp/auth/cli/token']);
  });

  it('ログインしていない設定のディレクトリでは送らずに login_required で失敗すること', async () => {
    const tokens = loginProjectTokens(configEnv(), (() => Promise.reject(new Error('unexpected'))) as typeof fetch);
    await expect(tokens(PROJECT)).rejects.toSatisfy((e) => e instanceof LoginError && e.code === 'login_required');
  });
});
