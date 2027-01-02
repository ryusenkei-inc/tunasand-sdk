import { describe, expect, it } from 'vitest';
import { type Delivery, DeliveryError } from '../delivery/client.ts';
import { createSelfClient, createEndUsersClient, graceAccess, graceDeadline, isEndUserEvent, isTransientFailure, endUserAccess, type EndUserApiResult, type EndUserSnapshot, visibleItem } from './end-users.ts';

const result = (status: EndUserApiResult['end_user']['status'], entitlements: EndUserApiResult['entitlements'] = []): EndUserApiResult => ({ end_user: { id: 'm1', status }, entitlements, today: '2026-11-17' });
const course = (starts_on: string, ends_on: string | null, id = 'basic') => ({ collection: { id: '01900000-0000-7000-8000-000000000028', slug: 'course' }, record: { id, slug: id }, starts_on, ends_on });

describe('endUserAccess', () => {
  it('出し分けのないコレクションは誰でも、空の requires は有効な権利を1つでも持つ人（権利のない承認の前の人は通さない）', () => {
    expect(endUserAccess(null, undefined)).toEqual({ ok: true });
    expect(endUserAccess(null, [])).toEqual({ ok: false, reason: 'signed_out' });
    expect(endUserAccess(result('active'), [])).toEqual({ ok: false, reason: 'no_entitlement' });
    expect(endUserAccess(result('active', [course('2026-01-01', null, 'other')]), [])).toEqual({ ok: true });
    expect(endUserAccess(result('active', [course('2026-01-01', '2026-11-16')]), [])).toEqual({ ok: false, reason: 'expired', endsOn: '2026-11-16' });
    expect(endUserAccess(result('suspended', [course('2026-01-01', null)]), ['basic'])).toEqual({ ok: false, reason: 'suspended' });
  });

  it('権利の境目: 開始日と終了日を含み、終わりと開始前は日付つきの理由', () => {
    expect(endUserAccess(result('active', [course('2026-11-17', '2026-11-17')]), ['basic'])).toEqual({ ok: true });
    expect(endUserAccess(result('active', [course('2026-01-01', '2026-11-16'), course('2025-01-01', '2025-03-31')]), ['basic'])).toEqual({ ok: false, reason: 'expired', endsOn: '2026-11-16' });
    expect(endUserAccess(result('active', [course('2026-11-18', null)]), ['basic'])).toEqual({ ok: false, reason: 'upcoming', startsOn: '2026-11-18' });
    expect(endUserAccess(result('active', [course('2026-01-01', null, 'other')]), ['basic'])).toEqual({ ok: false, reason: 'no_entitlement' });
    expect(endUserAccess(result('active', [course('2026-01-01', '2026-11-16')]), ['basic'], '2026-11-10')).toEqual({ ok: true });
  });

  it('visibleItem: 見せてよくなければエンドユーザーだけの項目を除く', () => {
    const item = { id: 'l1', title: '1回目', video: 'v1' };
    expect(visibleItem(item, { ok: true }, ['video'])).toBe(item);
    expect(visibleItem(item, { ok: false, reason: 'signed_out' }, ['video'])).toEqual({ id: 'l1', title: '1回目' });
  });
});

describe('createEndUsersClient', () => {
  it('業務の失敗はコードで返し、ほかは DeliveryError', async () => {
    const calls: { path: string; body: unknown }[] = [];
    const delivery: Delivery = async (path, init) => {
      calls.push({ path, body: JSON.parse(String(init?.body)) });
      if (path.endsWith(':verify')) return Response.json({ code: 'end_user_not_linked', detail: '', request_id: 'r1' }, { status: 404 });
      if (path.endsWith(':lookup')) return Response.json(result('active'));
      return Response.json({ code: 'internal_error' }, { status: 500 });
    };
    const endUsers = createEndUsersClient(delivery);
    expect(await endUsers.verify('t')).toEqual({ ok: false, error: 'end_user_not_linked', request_id: 'r1' });
    expect(await endUsers.lookup('m1')).toEqual({ ok: true, value: result('active') });
    await expect(endUsers.link({ id_token: 't', invite_code: 'c1' })).rejects.toMatchObject({ name: 'DeliveryError', status: 500, code: 'internal_error' });
    expect(calls.map((c) => c.path)).toEqual(['/end-users:verify', '/end-users:lookup', '/end-users:link']);
    expect(calls.map((c) => c.body)).toEqual([{ id_token: 't' }, { end_user_id: 'm1' }, { id_token: 't', invite_code: 'c1' }]);
  });

  it('verify の ensure: 本文に ensure: true を足し、指定がなければ id_token だけを送る', async () => {
    const bodies: unknown[] = [];
    const endUsers = createEndUsersClient(async (_path, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json(result('active'), { status: 201 });
    });
    expect(await endUsers.verify('t', { ensure: true })).toEqual({ ok: true, value: result('active') });
    await endUsers.verify('t', { ensure: false });
    expect(bodies).toEqual([{ id_token: 't', ensure: true }, { id_token: 't' }]);
  });

  it('prepare は本文なしで準備の経路を呼び、応答の失敗も接続の失敗も投げないこと', async () => {
    const calls: { path: string; method?: string; body?: unknown }[] = [];
    const responses: (() => Promise<Response>)[] = [async () => new Response(null, { status: 204 }), async () => Response.json({ code: 'internal_error' }, { status: 500 }), () => Promise.reject(new Error('closed'))];
    const endUsers = createEndUsersClient(async (path, init) => {
      calls.push({ path, method: init?.method, body: init?.body });
      return responses[calls.length - 1]!();
    });
    for (let i = 0; i < responses.length; i++) await expect(endUsers.prepare()).resolves.toBeUndefined();
    expect(calls).toEqual(Array(3).fill({ path: '/end-users:prepare', method: 'POST', body: undefined }));
  });

  it('isEndUserEvent', () => {
    expect(isEndUserEvent({ type: 'end_user.deleted', timestamp: '', data: { end_user_id: 'm1', from: 'active', to: null } })).toBe(true);
    expect(isEndUserEvent({ version: 1, id: 'e', event: 'end_user.deleted', data: { end_user_id: 'm1' }, at: '' })).toBe(false);
    expect(isEndUserEvent({ event: 'published', data: {} })).toBe(false);
  });
});

describe('createEndUsersClient の本人の特定と回答済み', () => {
  it('経路と本文', async () => {
    const calls: { path: string; body: unknown }[] = [];
    const delivery: Delivery = async (path, init) => {
      calls.push({ path, body: JSON.parse(String(init?.body)) });
      return path.includes(':check') ? Response.json({ submitted: true }) : Response.json({ id: 'm1', status: 'active' }, { status: 201 });
    };
    const endUsers = createEndUsersClient(delivery);
    expect(await endUsers.ensure({ issuer: 'https://idp.example.com', audience: 'a', subject: 'U1' })).toEqual({ ok: true, value: { end_user: { id: 'm1', status: 'active' }, created: true } });
    expect(await endUsers.checkSubmission('answer', 't', 'v1')).toEqual({ ok: true, value: { submitted: true } });
    expect(calls).toEqual([
      { path: '/end-users:ensure', body: { issuer: 'https://idp.example.com', audience: 'a', subject: 'U1' } },
      { path: '/forms/answer/submissions:check?version=v1', body: { id_token: 't' } },
    ]);
  });
});

describe('DeliveryError', () => {
  it('エラーの本文の code・params・issues・request_id を持ち、JSON でない本文は undefined', () => {
    const e = new DeliveryError('/post', 403, JSON.stringify({ code: 'forbidden', detail: 'x', params: { target: 'post', required: { operation: 'read' } }, request_id: 'r1' }));
    expect(e).toMatchObject({ call: '/post', status: 403, code: 'forbidden', params: { target: 'post', required: { operation: 'read' } }, requestId: 'r1' });
    expect(new DeliveryError('/post', 504, '5000ms で時間切れ')).toMatchObject({ status: 504, code: undefined, requestId: undefined });
  });
});

describe('graceAccess', () => {
  const checkedAt = Date.parse('2026-11-17T00:00:00Z');
  const snapshot = (graceSec: number | undefined, entitlements: EndUserApiResult['entitlements'] = [course('2026-01-01', null)]): EndUserSnapshot => ({
    result: { ...result('active', entitlements), ...(graceSec !== undefined && { grace_sec: graceSec }) },
    checkedAt,
  });
  const outage = new DeliveryError('/end-users/state', 503, '');

  it('猶予が効くのは届かないか 5xx だけ', () => {
    expect(isTransientFailure(outage)).toBe(true);
    expect(isTransientFailure(new TypeError('fetch failed'))).toBe(true);
    expect(isTransientFailure(new DOMException('timeout', 'TimeoutError'))).toBe(true);
    expect(isTransientFailure(new DeliveryError('/end-users/state', 401, ''))).toBe(false);
    expect(isTransientFailure(new DeliveryError('/end-users/state', 404, ''))).toBe(false);
    expect(isTransientFailure({ ok: false, error: 'not_found' })).toBe(false);
    expect(isTransientFailure(new Error('x'))).toBe(false);
  });

  it('猶予の間は最後の結果で判定し、4xx と明示の拒否は即座に閉じる', () => {
    const now = checkedAt + 60_000;
    expect(graceAccess(snapshot(3600), outage, ['basic'], now)).toEqual({ ok: true });
    expect(graceAccess(snapshot(3600), new DeliveryError('/end-users/state', 403, ''), ['basic'], now)).toEqual({ ok: false, reason: 'unavailable' });
    expect(graceAccess(snapshot(3600), { ok: false, error: 'not_found' }, ['basic'], now)).toEqual({ ok: false, reason: 'unavailable' });
    expect(graceAccess(snapshot(3600), new DeliveryError('/end-users/state', 403, ''), undefined, now)).toEqual({ ok: true });
  });

  it('既定は猶予なしで、期限は最後に成功した照合の時刻に固定し、上限は86400秒', () => {
    expect(graceAccess(snapshot(undefined), outage, ['basic'], checkedAt)).toEqual({ ok: false, reason: 'unavailable' });
    expect(graceAccess(snapshot(0), outage, ['basic'], checkedAt + 1)).toEqual({ ok: false, reason: 'unavailable' });
    expect(graceAccess(snapshot(3600), outage, ['basic'], checkedAt + 3600_000)).toEqual({ ok: false, reason: 'unavailable' });
    expect(graceDeadline(snapshot(999_999))).toBe(checkedAt + 86_400_000);
    expect(graceDeadline(snapshot(-5))).toBe(checkedAt);
  });

  it('権利の失効の時刻は猶予の間も手元で効かせ、停止したエンドユーザーは通さない', () => {
    const ending = [{ ...course('2026-01-01', '2026-11-17'), expires_at: '2026-11-17T15:00:00.000Z' }];
    expect(graceAccess(snapshot(86_400, ending), outage, ['basic'], Date.parse('2026-11-17T14:59:59Z'))).toEqual({ ok: true });
    expect(graceAccess(snapshot(86_400, ending), outage, ['basic'], Date.parse('2026-11-17T15:00:00Z'))).toEqual({ ok: false, reason: 'expired', endsOn: '2026-11-17' });
    const suspended: EndUserSnapshot = { result: { ...result('suspended'), grace_sec: 3600 }, checkedAt };
    expect(graceAccess(suspended, outage, ['basic'], checkedAt + 1)).toEqual({ ok: false, reason: 'suspended' });
  });
});

describe('createSelfClient（#712）', () => {
  it('経路と本文、業務の失敗は線の上のコードのまま値で返し、ほかは DeliveryError', async () => {
    const calls: { method: string | undefined; path: string; endUser: string | null; body: unknown }[] = [];
    const delivery: Delivery = async (path, init) => {
      calls.push({ method: init?.method, path, endUser: new Headers(init?.headers).get('tunasand-end-user'), body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) });
      if (init?.method === 'GET') return Response.json({ data: [{ _id: 'r1', lesson: 'l1', _created_at: 'a', _updated_at: 'b', _version: 1 }], next_cursor: null });
      if (init?.method === 'PATCH') return Response.json({ code: 'invalid_state', params: { reason: 'end_user_inactive' } }, { status: 409 });
      if (init?.method === 'DELETE') return Response.json({ code: 'internal_error' }, { status: 500 });
      return Response.json({ code: 'invalid_input', issues: [{ path: 'memo', message: 'x' }] }, { status: 400 });
    };
    const own = createSelfClient(delivery);
    expect(await own.list('progress', 'p1', { 'filter[lesson]': 'l1' })).toEqual({ ok: true, value: { data: [{ _id: 'r1', lesson: 'l1', _created_at: 'a', _updated_at: 'b', _version: 1 }], next_cursor: null } });
    expect(await own.create('progress', 'p1', { memo: 'x' })).toEqual({ ok: false, error: 'invalid_input', issues: [{ path: 'memo', message: 'x' }] });
    expect(await own.update('progress', 'r1', 'p1', 1, { done_at: null })).toEqual({ ok: false, error: 'invalid_state', params: { reason: 'end_user_inactive' } });
    await expect(own.delete('progress', 'r1', 'p1')).rejects.toMatchObject({ name: 'DeliveryError', status: 500 });
    expect(calls).toEqual([
      { method: 'GET', path: '/collections/progress/records?filter%5Blesson%5D=l1', endUser: 'p1', body: undefined },
      { method: 'POST', path: '/collections/progress/records', endUser: 'p1', body: { memo: 'x' } },
      { method: 'PATCH', path: '/collections/progress/records/r1', endUser: 'p1', body: { done_at: null, _version: 1 } },
      { method: 'DELETE', path: '/collections/progress/records/r1', endUser: 'p1', body: undefined },
    ]);
  });

  it('画面のトークンの交換は、本文のインストールを installation_id で送ること', async () => {
    const calls: { path: string; endUser: string | null; body: unknown }[] = [];
    const delivery: Delivery = async (path, init) => {
      calls.push({ path, endUser: new Headers(init?.headers).get('tunasand-end-user'), body: JSON.parse(String(init?.body)) });
      return Response.json({ code: 'internal_error' }, { status: 500 });
    };
    await expect(createSelfClient(delivery).screenToken('i1', 'p1')).rejects.toMatchObject({ name: 'DeliveryError', status: 500 });
    expect(calls).toEqual([{ path: '/end-users:issue-screen-token', endUser: 'p1', body: { installation_id: 'i1' } }]);
  });
});
