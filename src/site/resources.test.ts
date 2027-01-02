import { describe, expect, it } from 'vitest';
import type { CodeOperations } from '../app/code.ts';
import { provideOperations } from './operations.ts';
import { signFile, staticFile, verifyScreenToken } from './resources.ts';

/** 開いた操作の名前と入力を返す操作 */
const opened: CodeOperations = {
  call: async () => null,
  open: async (name, input) => Response.json({ name, input }),
  fetch: async () => new Response(null),
  log: async () => {},
};

describe('ファイルの読み取りのクライアント', () => {
  it('静的ファイルはパスで files.static を開く', async () => {
    await provideOperations(opened, async () => {
      expect(await (await staticFile('/fonts/a.woff2')).json()).toEqual({ name: 'files.static', input: { path: '/fonts/a.woff2' } });
    });
  });
});

describe('画面のトークンの検証のクライアント', () => {
  it('トークンを screen_token.verify に渡し、クレームか null を返す', async () => {
    const seen: unknown[] = [];
    const claims = { iss: 'tunasand', aud: 'i', sub: 'u', env: 'e', slot: 's', collection: null, records: [], iat: 1, exp: 2 };
    const verifying: CodeOperations = { ...opened, call: async (name, input) => (seen.push([name, input]), { claims: (input as { token: string }).token === 'good' ? claims : null }) };
    await provideOperations(verifying, async () => {
      expect(await verifyScreenToken('good')).toEqual(claims);
      expect(await verifyScreenToken('bad')).toBeNull();
    });
    expect(seen).toEqual([['screen_token.verify', { token: 'good' }], ['screen_token.verify', { token: 'bad' }]]);
  });
});

describe('ファイルの署名のクライアント', () => {
  it('対象と指定を files.sign に渡し、URL か null を返す', async () => {
    const seen: unknown[] = [];
    const signing: CodeOperations = { ...opened, call: async (name, input) => (seen.push([name, input]), { url: (input as { file: string }).file === 'f1' ? 'https://media.example.test/f1?sig=x' : null }) };
    await provideOperations(signing, async () => {
      expect(await signFile({ collection: 'lesson', record: 'r1', field: 'video', file: 'f1', end_user: 'eu1' }, { expiresInSec: 600 })).toBe('https://media.example.test/f1?sig=x');
      expect(await signFile({ collection: 'lesson', record: 'r1', field: 'video', file: 'f2' })).toBeNull();
    });
    expect(seen[0]).toEqual(['files.sign', { collection: 'lesson', record: 'r1', field: 'video', file: 'f1', end_user: 'eu1', expires_in_sec: 600 }]);
  });
});
