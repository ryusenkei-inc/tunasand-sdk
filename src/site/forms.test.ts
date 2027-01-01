import { describe, expect, it } from 'vitest';
import type { Delivery } from '../delivery/client.ts';
import { BOT_CHALLENGE_WIDGETS, botTokenOf, createFormsClient, formDestination, formSubmissionHandler } from './forms.ts';

/** 送ったリクエストを記録し、決めた応答を返す接続 */
const recording = (respond: (path: string, init?: RequestInit) => Response) => {
  const sent: { path: string; method: string; body: unknown }[] = [];
  const delivery: Delivery = async (path, init) => {
    sent.push({ path, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : null });
    return respond(path, init);
  };
  return { delivery, sent };
};

const problem = (status: number, code: string, extra: object = {}) => new Response(JSON.stringify({ code, request_id: 'req-1', ...extra }), { status, headers: { 'content-type': 'application/problem+json' } });

describe('フォームの受付の呼び出し', () => {
  it('送信: 値に bot_token と id_token を足し、受け付けは作ったレコードの id', async () => {
    const { delivery, sent } = recording(() => Response.json({ ok: true, request_id: 'req-1', id: 'rec-1' }, { status: 201 }));
    const call = await createFormsClient(delivery).submit('inquiry', { kind: 'other', topics: ['a', 'b'] }, { bot_token: 'tok', version: 'v1' });
    expect(call).toEqual({ ok: true, value: { id: 'rec-1' } });
    expect(sent).toEqual([{ path: '/forms/inquiry?version=v1', method: 'POST', body: { kind: 'other', topics: ['a', 'b'], bot_token: 'tok' } }]);
  });

  it('送信: 4xx は線の上のコードと issues を値で返し、5xx は DeliveryError', async () => {
    const failed = await createFormsClient(recording(() => problem(403, 'bot_challenge_failed')).delivery).submit('inquiry', {});
    expect(failed).toEqual({ ok: false, error: 'bot_challenge_failed', status: 403, request_id: 'req-1' });
    const invalid = await createFormsClient(recording(() => problem(400, 'invalid_input', { issues: [{ path: 'email', message: 'x' }] })).delivery).submit('inquiry', {});
    expect(invalid).toMatchObject({ ok: false, error: 'invalid_input', issues: [{ path: 'email' }] });
    await expect(createFormsClient(recording(() => problem(503, 'not_configured')).delivery).submit('inquiry', {})).rejects.toMatchObject({ name: 'DeliveryError', code: 'not_configured' });
  });

  it('定義: bot_challenge を含む本文を返し、失敗は DeliveryError', async () => {
    const document = { form: 'inquiry', label: 'お問い合わせ', fields: {}, labels: {}, choices: {}, bot_challenge: { provider: 'turnstile', site_key: 'key', token_field: 'bot_token' } };
    expect(await createFormsClient(recording(() => Response.json(document)).delivery).definition('inquiry')).toEqual(document);
    await expect(createFormsClient(recording(() => problem(404, 'not_found')).delivery).definition('none')).rejects.toMatchObject({ status: 404 });
    expect(BOT_CHALLENGE_WIDGETS.turnstile.csp['frame-src']).toEqual(['https://challenges.cloudflare.com']);
  });

  it('botTokenOf: JSON とフォームの bot_token、なければ Turnstile の既定の項目。元の本文は読まない', async () => {
    const json = new Request('https://site.example/api/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bot_token: 'a' }) });
    expect(await botTokenOf(json)).toBe('a');
    expect(await json.json()).toEqual({ bot_token: 'a' });
    const form = new FormData();
    form.set('cf-turnstile-response', 'b');
    expect(await botTokenOf(new Request('https://site.example/api/contact', { method: 'POST', body: form }))).toBe('b');
    expect(await botTokenOf(new Request('https://site.example/api/contact', { method: 'POST', body: new URLSearchParams({ bot_token: '' }) }))).toBeUndefined();
    expect(await botTokenOf(new Request('https://site.example/api/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' }))).toBeUndefined();
  });

  it('formDestination: 値とトークンを送り、成功は id、失敗は Tunasand のコード', async () => {
    const { delivery, sent } = recording((_path, init) => (JSON.parse(String(init!.body)).bot_token === 'ok' ? Response.json({ ok: true, id: 'rec-2' }, { status: 201 }) : problem(403, 'bot_challenge_failed')));
    const client = createFormsClient(delivery);
    const submission = { form: 'contact', values: { email: 'a@example.jp', url: undefined }, order: ['email', 'url'], receivedAt: '2026-12-08T00:00:00Z' };
    expect(await formDestination('inquiry', { client, bot_token: 'ok' }).deliver(submission, { requestId: 'r' })).toEqual({ ok: true, value: 'rec-2' });
    expect(await formDestination('inquiry', { client, bot_token: 'ng' }).deliver(submission, { requestId: 'r' })).toEqual({ ok: false, error: 'bot_challenge_failed' });
    expect(sent[0]!.body).toEqual({ email: 'a@example.jp', bot_token: 'ok' });
    expect(formDestination('inquiry', { client }).name).toBe('tunasand');
  });
});

describe('formSubmissionHandler: Tunasand に中継する受け取りの処理', () => {
  const forms = { contact: { fields: { email: { kind: 'email', required: true } } } } as const;
  const post = (body: object) => new Request('https://site.example/api/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const tunasand = (respond: (body: { bot_token?: string }) => Response) => recording((_path, init) => respond(JSON.parse(String(init!.body)) as { bot_token?: string }));

  it('受け付け: 本文のトークンを送り、応答の id は作ったレコードの id', async () => {
    const { delivery, sent } = tunasand(() => Response.json({ ok: true, id: 'rec-3' }, { status: 201 }));
    const res = await formSubmissionHandler('inquiry', { forms, client: createFormsClient(delivery) })(post({ email: 'a@example.jp', bot_token: 'ok' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, id: 'rec-3' });
    expect(sent[0]).toMatchObject({ path: '/forms/inquiry', body: { email: 'a@example.jp', bot_token: 'ok' } });
  });

  it('ボット対策の失敗: Tunasand と同じ 403 の bot_challenge_failed（502 の unavailable にしない）', async () => {
    const { delivery } = tunasand(() => problem(403, 'bot_challenge_failed'));
    const res = await formSubmissionHandler('inquiry', { forms, client: createFormsClient(delivery) })(post({ email: 'a@example.jp', bot_token: 'ng' }));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ ok: false, error: 'bot_challenge_failed', requestId: expect.any(String) });
  });

  it('Tunasand の障害（5xx）は submissionHandler のまま 502 の unavailable、ほかの届け先が成功すれば受け付け', async () => {
    const { delivery } = tunasand(() => problem(503, 'not_configured'));
    const down = await formSubmissionHandler('inquiry', { forms, client: createFormsClient(delivery) })(post({ email: 'a@example.jp' }));
    expect(down.status).toBe(502);
    expect(await down.json()).toMatchObject({ error: 'unavailable' });
    const rejected = tunasand(() => problem(403, 'bot_challenge_failed'));
    const mail = { name: 'mail', deliver: async () => ({ ok: true as const, value: null }) };
    const accepted = await formSubmissionHandler('inquiry', { forms, client: createFormsClient(rejected.delivery), destinations: [mail] })(post({ email: 'a@example.jp' }));
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toMatchObject({ ok: true, id: null });
  });
});
