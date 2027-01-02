import { describe, expect, expectTypeOf, it } from 'vitest';
import { codeErrorOf, type CodeHandlers, type CodeOperations, defineCode } from '../app/code.ts';
import { operations, provideOperations, scopedValue, type SiteOperations, withOperations } from './operations.ts';

/** 受けた呼び出しを記録し、site.values.get の形で呼び出しの主を返す操作 */
const received: unknown[] = [];
const KEY = { key: 'k' };
const named = (who: string): CodeOperations => ({
  call: async (name, input) => (received.push([who, name, input]), { value: who }),
  open: async (name) => new Response(`${who}:${name}`),
  fetch: async (input) => new Response(`${who}:${String(input)}`),
  log: async () => {},
});
const tick = (ms = 1) => new Promise((r) => setTimeout(r, ms));
const request = (path = '/') => ({ trigger: 'request', request: new Request(`https://site.example${path}`) }) as const;
const NONE: CodeHandlers = { request: null, event: null, check: null, schedule: null };
const closedOf = (work: () => unknown) => Promise.resolve().then(work).then(() => null, codeErrorOf);

describe('操作の入口', () => {
  it('処理の外では使えない', () => expect(() => operations()).toThrow('operations_outside_call'));

  it('4つの操作が、渡された操作に届く', async () => {
    await provideOperations(named('a'), async () => {
      const o = operations();
      expect(Object.isFrozen(o)).toBe(true);
      expect(await o.call('site.values.get', KEY)).toEqual({ value: 'a' });
      expect(received.at(-1)).toEqual(['a', 'site.values.get', KEY]);
      expect(await (await o.open('f')).text()).toBe('a:f');
      expect(await (await o.fetch('https://x.example/')).text()).toBe('a:https://x.example/');
      expect(await o.log('info', 'm')).toBeUndefined();
    });
  });

  it('同時の要求で混ざらない（await、並列、本文の途中）', async () => {
    const handler = defineCode(withOperations({ ...NONE, request: async ({ request: r }) => {
      const wait = Number(new URL(r.url).pathname.slice(1));
      const seen: unknown[] = [];
      const note = async () => { seen.push((await operations().call('site.values.get', KEY)).value); };
      await note();
      await tick(wait);
      await Promise.all([note(), tick(wait).then(note)]);
      let n = 0;
      return new Response(new ReadableStream({
        async pull(controller) {
          await tick(wait);
          await note();
          if (++n < 2) return controller.enqueue(new TextEncoder().encode('.'));
          controller.enqueue(new TextEncoder().encode(seen.join('')));
          controller.close();
        },
      }));
    } }));
    const answers = await Promise.all([['a', 9], ['b', 1], ['c', 5]].map(async ([who, wait]) =>
      ((await handler(request(`/${wait}`), named(who as string))) as Response).text()));
    expect(answers).toEqual(['.aaaaa', '.bbbbb', '.ccccc']);
  });

  it('本文の終わりの後は、先に取り出した操作も使えない', async () => {
    let kept!: SiteOperations;
    let later!: Promise<unknown>;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const response = (await defineCode(withOperations({ ...NONE, request: () => {
      kept = operations();
      later = closedOf(async () => { await gate; operations(); });
      return new Response('body', { status: 201, headers: { 'x-a': '1' } });
    } }))(request(), named('a'))) as Response;
    expect([response.status, response.headers.get('x-a')]).toEqual([201, '1']);
    expect(await kept.call('site.values.get', KEY)).toEqual({ value: 'a' });
    expect(await response.text()).toBe('body');
    release();
    expect(await later).toBe('closed');
    for (const use of [() => kept.call('site.values.get', KEY), () => kept.open('x'), () => kept.fetch('https://x.example/'), () => kept.log('info', 'x')]) {
      expect(await closedOf(use)).toBe('closed');
    }
  });

  it.each([
    ['打ち切り', async (r: Response) => { await r.body!.cancel(); }, new ReadableStream()],
    ['本文の失敗', async (r: Response) => { await r.text().catch(() => {}); }, new ReadableStream({ pull: () => { throw new Error('x'); } })],
    ['本文なし', async () => {}, null],
  ])('%s でも閉じる', async (_, finish, body) => {
    let kept!: SiteOperations;
    const response = await provideOperations(named('a'), () => { kept = operations(); return new Response(body); });
    await finish(response);
    expect(await closedOf(() => kept.call('site.values.get', KEY))).toBe('closed');
  });

  it('本文の失敗を、普通の終わりにしない', async () => {
    const failing = new ReadableStream({ pull: () => { throw new Error('broken'); } });
    await expect((await provideOperations(named('a'), () => new Response(failing))).text()).rejects.toThrow('broken');
  });

  it('打ち切りを元の本文に伝える', async () => {
    let reason: unknown;
    const response = await provideOperations(named('a'), () => new Response(new ReadableStream({ cancel: (r) => { reason = r; } })));
    await response.body!.cancel('stop');
    expect(reason).toBe('stop');
  });

  it('例外と、要求のほかの種類の終わりで閉じる', async () => {
    let kept!: SiteOperations;
    const keep = () => { kept = operations(); };
    await expect(provideOperations(named('a'), () => { keep(); throw new Error('x'); })).rejects.toThrow('x');
    expect(await closedOf(() => kept.call('site.values.get', KEY))).toBe('closed');
    const seen: (() => Promise<unknown>)[] = [];
    const handler = defineCode(withOperations({
      request: null,
      event: async ({ name }, o) => { seen.push(() => o.call('x')); return { ok: name === 'n' && Boolean(await operations().call('site.values.get', KEY)) }; },
      check: () => { const o = operations(); seen.push(() => o.call('site.values.get', KEY)); return { issues: [], values: { a: 1 } }; },
      schedule: () => { const o = operations(); seen.push(() => o.call('site.values.get', KEY)); return { ok: false }; },
    }));
    expect(await handler({ trigger: 'event', name: 'n', id: 'i', occurred_at: 't', data: 1 }, named('a'))).toEqual({ ok: true });
    expect(await handler({ trigger: 'check', name: 'n', input: 1 }, named('a'))).toEqual({ issues: [], values: { a: 1 } });
    expect(await handler({ trigger: 'schedule', name: 'n', scheduled_at: 't' }, named('a'))).toEqual({ ok: false });
    for (const use of seen) expect(await closedOf(use)).toBe('closed');
    expect(seen).toHaveLength(3);
  });

  it('call は操作の名前から文書の SiteOperationCall の入力と SiteOperationResult の結果の型を返し、結果が文書の形でなければ例外にすること', async () => {
    const previewing: CodeOperations = { ...named('a'), call: async () => ({ end_user: 'e1' }) };
    await provideOperations(previewing, async () => {
      const got = await operations().call('site.preview.end_user', {});
      expectTypeOf(got).toEqualTypeOf<Readonly<{ end_user: string | null }>>();
      expect(got).toEqual({ end_user: 'e1' });
      await expect(operations().call('site.values.get', KEY)).rejects.toThrow('operation_result_unexpected');
    });
  });

  it('受けない種類は、受けないまま', async () => {
    expect(withOperations(NONE)).toEqual(NONE);
    await expect(defineCode(withOperations(NONE))(request(), named('a'))).rejects.toThrow('code_trigger_unregistered');
  });
});

describe('サイトの値', () => {
  it('同時の処理で混ざらず、入れ物の間でも、処理の外でも混ざらない', async () => {
    const [one, two] = [scopedValue<string>(), scopedValue<string>()];
    const seen = (value: string, ms: number) => one.run(value, async () => {
      await tick(ms);
      return [one.get(), two.get()];
    });
    expect(await Promise.all([seen('a', 5), seen('b', 1)])).toEqual([['a', undefined], ['b', undefined]]);
    expect(one.run('a', () => one.run('b', () => one.get()) + one.get()!)).toBe('ba');
    expect(one.get()).toBeUndefined();
  });
});

describe('標準の fetch のハンドラー', () => {
  /** 経路の道具（Hono の app.fetch など）の形: Request を受けて Response を返す */
  const app = { fetch: async (r: Request): Promise<Response> => {
    const { pathname } = new URL(r.url);
    if (pathname === '/api/hello') return Response.json(await operations().call('site.values.get', { key: await r.text() }));
    return new Response('not found', { status: 404 });
  } };
  const code = defineCode(withOperations({ ...NONE, request: ({ request: r }) => app.fetch(r) }));

  it('経路と本文と操作が、そのまま動く', async () => {
    const post = new Request('https://site.example/api/hello', { method: 'POST', body: 'hi' });
    const response = (await code({ trigger: 'request', request: post }, named('a'))) as Response;
    expect(await response.json()).toEqual({ value: 'a' });
    expect(received.at(-1)).toEqual(['a', 'site.values.get', { key: 'hi' }]);
    expect(((await code(request('/none'), named('a'))) as Response).status).toBe(404);
  });
});
