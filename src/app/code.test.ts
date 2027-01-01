import { describe, expect, test } from 'vitest';
import { type CodeHandlers, type CodeOperations, codeErrorOf, defineCode } from './code.ts';

const operations = {} as CodeOperations;
const CALLS = {
  request: { trigger: 'request', request: new Request('https://site.example/') },
  event: { trigger: 'event', name: 'n', id: 'i', occurred_at: 't', data: 1 },
  check: { trigger: 'check', name: 'n', input: 1 },
  schedule: { trigger: 'schedule', name: 'n', scheduled_at: 't' },
} as const;
const TRIGGERS = ['request', 'event', 'check', 'schedule'] as const;
const NONE: CodeHandlers = { request: null, event: null, check: null, schedule: null };

describe('コードの入口', () => {
  test.each(TRIGGERS)('%s の呼び出しを、その種類の処理だけに渡す', async (trigger) => {
    const got: unknown[] = [];
    const handlers = Object.fromEntries(TRIGGERS.map((t) => [t, (...args: unknown[]) => { got.push([t, ...args]); return t; }]));
    expect(await defineCode(handlers as never)(CALLS[trigger], operations)).toBe(trigger);
    expect(got).toEqual([[trigger, CALLS[trigger], operations]]);
  });

  test.each(TRIGGERS)('登録のない %s は失敗する', async (trigger) => {
    await expect(defineCode(NONE)(CALLS[trigger], operations)).rejects.toThrow('code_trigger_unregistered');
    await expect(defineCode({} as never)(CALLS[trigger], operations)).rejects.toThrow('code_trigger_unregistered');
  });

  test.each(['other', 'toString', 'constructor', '', undefined])('知らない種類 %s を拒む', async (trigger) => {
    const all = { ...NONE, request: () => new Response('x'), other: () => new Response('x') };
    await expect(defineCode(all)({ trigger } as never, operations)).rejects.toThrow('code_trigger_unknown');
  });

  test('種類の書き忘れと、種類に合わない答えは型の誤りになる', () => {
    // @ts-expect-error schedule がない
    defineCode({ request: null, event: null, check: null });
    // @ts-expect-error 成否を返していない
    defineCode({ ...NONE, event: () => {} });
    // @ts-expect-error 検査の答えでない
    defineCode({ ...NONE, check: () => ({ ok: true }) });
    // @ts-expect-error 応答でない
    defineCode({ ...NONE, request: () => ({ ok: true }) });
  });
});

test('操作の失敗は、識別子だけを読む', () => {
  const errorOf = (name: string, code: unknown) => Object.assign(new Error('x'), { name, code });
  expect(codeErrorOf(errorOf('OperationError', 'limit'))).toBe('limit');
  for (const other of [errorOf('Error', 'limit'), errorOf('OperationError', 'other'), errorOf('OperationError', undefined), 'limit', null]) {
    expect(codeErrorOf(other)).toBeNull();
  }
});
