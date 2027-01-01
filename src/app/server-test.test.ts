import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { z } from 'zod';
import { APP_RECORD_QUERY_LIMITS, type AppHeldEvent, type AppPortResult, type AppRecord, type AppRecordPage, type AppRecordsPort, type AppScope, type AppServer, type AppServerContext, type AppServerParts, appFailure, conditionOf, defineApp, NO_SETTINGS, PERSON, portValue, TEXT_TO_SPEECH_PORT } from './server.ts';
import { memoryEvents, memoryFiles, memoryNotify, memoryRecords, type MemoryRecordsOptions, memoryState, type ServerTestApiRequest, serverTestCode, serverTestContext, serverTestDeliveryRoutes, type ServerTestPorts, serverTestRoutes, testScope } from './server-test.ts';

/* tunasand types --app の AppCollections と同じ形（_id などのシステムの値を持つ interface） */
interface Staff { _id: string; _created_at?: string; _updated_at?: string; _version?: number; _transition_id?: string | null; title?: string | null; rank?: number; tags?: string[] }
interface Shift { _id: string; _version?: number; staff: string; start: string; end: string }
interface Collections { staff: Staff; shift: Shift }

const scope = testScope();
const app = defineApp<Collections>()({ key: 'k', name: 'k', settings: NO_SETTINGS, manifest: { manifest_version: 1, runtime: 'hosted', label: 'k' } });
const staff = (rows: readonly Staff[] = [], options: MemoryRecordsOptions = {}) => memoryRecords<Collections>({ staff: rows }, options);
const titles = (page: AppPortResult<AppRecordPage<Staff>>) => portValue(page).records.map((r) => r.title);
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describe('メモリの records の口', () => {
  it('生成の型の表から、as なしで本物の口の型の値を作り、C にある名前は C[K]、ほかの名前は AppRecord で返すこと', async () => {
    const records: AppRecordsPort<Collections> = memoryRecords<Collections>({ staff: [{ _id: 's1', title: 'a' }], shift: [{ _id: 'h1', staff: 's1', start: 'a', end: 'b' }] }, { unique: { staff: [['title']] } });
    const named = portValue(await records.get(scope, 'staff', 's1'));
    const other = portValue(await records.get(scope, 'unknown', 'x'));
    expectTypeOf(named).toEqualTypeOf<Staff | null>();
    expectTypeOf(other).toEqualTypeOf<AppRecord | null>();
    expectTypeOf(await records.list(scope, 'shift')).toEqualTypeOf<AppPortResult<AppRecordPage<Shift>>>();
    expectTypeOf(await records.find(scope, 'staff', { title: 'a' })).toEqualTypeOf<AppPortResult<Staff | null>>();
    expectTypeOf(await records.getMany(scope, 'staff', ['s1'])).toEqualTypeOf<AppPortResult<readonly Staff[]>>();
    expect(named).toEqual({ _id: 's1', title: 'a' });
    expect(other).toBeNull();
  });

  it('型の付かない口でも作れ、読み取りが AppRecord を返すこと', async () => {
    const records = memoryRecords({ rows: [{ _id: 'r1' }] });
    expectTypeOf(records).toExtend<AppRecordsPort>();
    expect(portValue(await records.get(scope, 'rows', 'r1'))).toEqual({ _id: 'r1' });
  });

  it('保存の初期値を、渡した値と別のコピーで持つこと', async () => {
    const row: Staff = { _id: 's1', title: 'a' };
    const records = staff([row]);
    await records.update(scope, 'staff', 's1', { title: 'b' });
    expect(row.title).toBe('a');
    const got = portValue(await records.get(scope, 'staff', 's1'));
    expect(got?.title).toBe('b');
    expect(got).not.toBe(portValue(await records.get(scope, 'staff', 's1')));
  });

  it('作成は id と _version と _transition_id を付け、更新は送った項目だけを置き換えて版を進め、削除で消すこと', async () => {
    const records = staff();
    const { id } = portValue(await records.create(scope, 'staff', { title: 'a', rank: 1 }));
    expect(portValue(await records.get(scope, 'staff', id))).toEqual({ _id: id, _created_at: expect.any(String), _updated_at: expect.any(String), _version: 1, _transition_id: null, title: 'a', rank: 1 });
    expect(await records.update(scope, 'staff', id, { title: 'b' })).toEqual({ ok: true, value: undefined });
    expect(portValue(await records.get(scope, 'staff', id))).toMatchObject({ title: 'b', rank: 1, _version: 2 });
    expect(await records.delete(scope, 'staff', id)).toEqual({ ok: true, value: undefined });
    expect(portValue(await records.get(scope, 'staff', id))).toBeNull();
    expect(await records.update(scope, 'staff', id, {})).toEqual({ ok: false, error: 'not_found' });
    expect(await records.delete(scope, 'staff', id)).toEqual({ ok: false, error: 'not_found' });
  });

  it('create と createLinked の id は UUID v7 で、同じミリ秒の作成も id の順と一覧の新しい順が作成の順に合い、作成と更新の日時は ISO 8601 の UTC であること', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-31T00:00:00.000Z'));
    try {
      const records = memoryRecords<Collections>();
      const ids = [];
      for (const title of ['a', 'b', 'c']) ids.push(portValue(await records.create(scope, 'staff', { title })).id);
      const { id, linked } = portValue(await records.createLinked(scope, 'staff', { title: 'd' }, [{ collection: 'shift', field: 'staff', values: { start: 'a', end: 'b' } }]));
      ids.push(id, ...linked);
      for (const one of ids) expect(one).toMatch(UUID_V7);
      expect([...ids].sort()).toEqual(ids);
      expect(titles(await records.list(scope, 'staff'))).toEqual(['d', 'c', 'b', 'a']);
      const first = portValue(await records.get(scope, 'staff', ids[0]!));
      expect(first).toMatchObject({ _created_at: '2026-12-31T00:00:00.000Z', _updated_at: '2026-12-31T00:00:00.000Z' });
      expect(portValue(await records.get(scope, 'staff', id))?._created_at).toMatch(ISO_UTC);
    } finally {
      now.mockRestore();
    }
  });

  it('seed の _id と日時をそのまま持ち、update は _updated_at を改め、options.created_at は今の作成の日時より前のときだけ改めること', async () => {
    const records = staff([{ _id: 'keep-1', title: 'a', _created_at: '2026-06-01T00:00:00.000Z' }]);
    expect(portValue(await records.get(scope, 'staff', 'keep-1'))).toEqual({ _id: 'keep-1', title: 'a', _created_at: '2026-06-01T00:00:00.000Z' });
    await records.update(scope, 'staff', 'keep-1', { title: 'b' }, undefined, { created_at: '2026-07-01T00:00:00.000Z' });
    const later = portValue(await records.get(scope, 'staff', 'keep-1'));
    expect(later).toMatchObject({ _created_at: '2026-06-01T00:00:00.000Z', _version: 1 });
    expect(later?._updated_at).toMatch(ISO_UTC);
    await records.update(scope, 'staff', 'keep-1', {}, undefined, { created_at: '2026-05-01T00:00:00.000Z' });
    expect(portValue(await records.get(scope, 'staff', 'keep-1'))?._created_at).toBe('2026-05-01T00:00:00.000Z');
  });

  it('create、createLinked、update は unique の組の値が同じ行を duplicate_id で断り、組の項目が空の行は重ならず、createLinked は何も作らないこと', async () => {
    const records = memoryRecords<Collections>({ staff: [{ _id: 's1', title: 'a', rank: 1 }], shift: [{ _id: 'h1', staff: 's1', start: 'x', end: 'y' }] }, { unique: { staff: [['title']], shift: [['staff', 'start']] } });
    expect(await records.create(scope, 'staff', { title: 'a', rank: 2 })).toEqual({ ok: false, error: 'duplicate_id' });
    expect(await records.create(scope, 'staff', { rank: 2 })).toMatchObject({ ok: true });
    expect(await records.create(scope, 'staff', { rank: 3 })).toMatchObject({ ok: true });
    const { id } = portValue(await records.create(scope, 'staff', { title: 'b' }));
    expect(await records.update(scope, 'staff', id, { title: 'a' })).toEqual({ ok: false, error: 'duplicate_id' });
    expect(await records.update(scope, 'staff', id, { title: 'b', rank: 5 })).toEqual({ ok: true, value: undefined });
    const twice = [{ collection: 'shift', field: 'staff', values: { start: 'z', end: 'y' } }, { collection: 'shift', field: 'staff', values: { start: 'z', end: 'w' } }];
    expect(await records.createLinked(scope, 'staff', { title: 'c' }, twice)).toEqual({ ok: false, error: 'duplicate_id' });
    expect(await records.createLinked(scope, 'staff', { title: 'a' }, [])).toEqual({ ok: false, error: 'duplicate_id' });
    expect(titles(await records.list(scope, 'staff'))).toEqual(['b', undefined, undefined, 'a']);
    expect(portValue(await records.list(scope, 'shift')).records).toHaveLength(1);
  });

  it('読んだレコードを conditionOf で書き込みの条件にでき、版が違えば condition_unmet で書かないこと', async () => {
    const records = staff([{ _id: 's1', _version: 3, _transition_id: null, title: 'a' }]);
    const read = portValue(await records.get(scope, 'staff', 's1'));
    const when = conditionOf('staff', read!);
    expect(await records.update(scope, 'staff', 's1', { title: 'b' }, when)).toEqual({ ok: true, value: undefined });
    expect(await records.update(scope, 'staff', 's1', { title: 'c' }, when)).toEqual({ ok: false, error: 'invalid_state', params: { reason: 'condition_unmet' } });
    expect(titles(await records.list(scope, 'staff'))).toEqual(['b']);
  });

  it('重なりの不在の条件で、区間が重なる作成を拒み、終わりと始まりが同じ時刻なら通すこと', async () => {
    const records = memoryRecords<Collections>({ shift: [{ _id: 'h1', staff: 'u1', start: '2026-01-01T09:00', end: '2026-01-01T10:00' }] });
    const absent = (from: string, to: string) => [{ absent: 'shift', where: { staff: 'u1' }, overlaps: { start: 'start', end: 'end', from, to } }];
    const create = (from: string, to: string) => records.create(scope, 'shift', { staff: 'u1', start: from, end: to }, absent(from, to));
    expect(await create('2026-01-01T09:30', '2026-01-01T10:30')).toEqual({ ok: false, error: 'invalid_state', params: { reason: 'condition_unmet' } });
    expect(await create('2026-01-01T10:00', '2026-01-01T11:00')).toMatchObject({ ok: true });
  });

  it('一覧と query は作成の新しい順で、作成の日時があればそれで、ないものは保存の後ろを新しいとすること', async () => {
    const records = staff([{ _id: 's1', title: 'a' }, { _id: 's2', title: 'b' }, { _id: 's3', title: 'c', _created_at: '2026-01-01' }, { _id: 's4', title: 'd', _created_at: '2026-02-01' }]);
    expect(titles(await records.list(scope, 'staff'))).toEqual(['d', 'c', 'b', 'a']);
    await records.create(scope, 'staff', { title: 'e' });
    expect(titles(await records.query(scope, 'staff', {}))).toEqual(['e', 'd', 'c', 'b', 'a']);
    await records.create(scope, 'staff', { title: 'f' }, undefined, { created_at: '2026-01-15' });
    expect(titles(await records.list(scope, 'staff'))).toEqual(['e', 'd', 'f', 'c', 'b', 'a']);
  });

  it('一覧は limit と cursor で分け、limit の既定は50で1から100の整数だけ、続きがなければ next が null であること', async () => {
    const records = staff(['a', 'b', 'c'].map((title, i) => ({ _id: `s${i}`, title })));
    const first = portValue(await records.list(scope, 'staff', { limit: 2 }));
    expect(first.records.map((r) => r.title)).toEqual(['c', 'b']);
    expect(first.next).toBe('2');
    const last = portValue(await records.list(scope, 'staff', { limit: 2, cursor: first.next! }));
    expect(last).toEqual({ records: [{ _id: 's0', title: 'a' }], next: null });
    expect(await records.list(scope, 'staff', { cursor: 'x' })).toEqual({ ok: false, error: 'invalid_input', params: { target: 'cursor' } });
    for (const limit of [0, 101, 1.5]) expect(await records.list(scope, 'staff', { limit })).toEqual({ ok: false, error: 'invalid_input', params: { target: 'limit' } });
    const many = staff(Array.from({ length: 120 }, (_, i) => ({ _id: `s${i}`, title: String(i) })));
    const page = portValue(await many.list(scope, 'staff'));
    expect([page.records.length, page.next]).toEqual([50, '50']);
    expect(portValue(await many.query(scope, 'staff', { limit: 100 })).records).toHaveLength(100);
  });

  it('query は where の一致、値の一覧、範囲、null と、q の検索で絞り、値の一覧の件数の上限を invalid_input にし、range は server_test_unsupported の例外にすること', async () => {
    const records = staff(
      [
        { _id: 's1', title: 'Alpha', rank: 1, tags: ['x'] },
        { _id: 's2', title: 'beta', rank: 2, tags: ['y', 'z'] },
        { _id: 's3', title: 'ｶﾞﾝﾏ', rank: 3 },
      ],
      { search: { staff: ['title'] } },
    );
    const query = async (q: Parameters<typeof records.query<'staff'>>[2]) => titles(await records.query(scope, 'staff', q));
    expect(await query({ where: { title: 'beta' } })).toEqual(['beta']);
    expect(await query({ where: { _id: ['s1', 's3'] } })).toEqual(['ｶﾞﾝﾏ', 'Alpha']);
    expect(await query({ where: { rank: { gte: 2 } } })).toEqual(['ｶﾞﾝﾏ', 'beta']);
    expect(await query({ where: { rank: { gte: 1, lt: 3 } } })).toEqual(['beta', 'Alpha']);
    expect(await query({ where: { tags: 'z' } })).toEqual(['beta']);
    expect(await query({ where: { tags: null } })).toEqual(['ｶﾞﾝﾏ']);
    expect(await query({ where: { _id: [] } })).toEqual([]);
    expect(await query({ q: 'ALP' })).toEqual(['Alpha']);
    expect(await query({ q: 'がんま' })).toEqual(['ｶﾞﾝﾏ']);
    expect(await query({ q: 'x' })).toEqual([]);
    expect(await query({ where: { rank: { gte: 2 } }, limit: 1 })).toEqual(['ｶﾞﾝﾏ']);
    expect(await records.query(scope, 'staff', { where: { _id: Array.from({ length: APP_RECORD_QUERY_LIMITS.valuesMax + 1 }, (_, i) => String(i)) } })).toEqual({ ok: false, error: 'invalid_input', params: { target: 'where' } });
    await expect(records.query(scope, 'staff', { range: { from: 'a' } })).rejects.toThrow('server_test_unsupported');
  });

  it('q は search を渡したコレクションだけで使え、ないと server_test_search_unset の例外にすること', async () => {
    await expect(staff([{ _id: 's1', title: 'a' }]).query(scope, 'staff', { q: 'a' })).rejects.toThrow('server_test_search_unset');
  });

  it('getMany は ids の順でないものと重なりを除き、find は unique の組の値が全部合う新しい方の1件か null で、組に合わない key は invalid_input にすること', async () => {
    const records = staff([{ _id: 's1', title: 'a', rank: 1 }, { _id: 's2', title: 'a', rank: 2 }], { unique: { staff: [['title', 'rank'], ['rank']] } });
    expect(portValue(await records.getMany(scope, 'staff', ['s2', 'gone', 's1', 's2'])).map((r) => r._id)).toEqual(['s2', 's1']);
    expect(portValue(await records.find(scope, 'staff', { title: 'a', rank: 2 }))?._id).toBe('s2');
    expect(portValue(await records.find(scope, 'staff', { rank: 1 }))?._id).toBe('s1');
    expect(portValue(await records.find(scope, 'staff', { title: 'z', rank: 9 }))).toBeNull();
    expect(await records.find(scope, 'staff', { title: 'a' })).toEqual({ ok: false, error: 'invalid_input', params: { target: 'values' } });
  });

  it('find は unique を渡したコレクションだけで使え、ないと server_test_unique_unset の例外にすること', async () => {
    await expect(staff().find(scope, 'staff', { title: 'a' })).rejects.toThrow('server_test_unique_unset');
  });

  it('createLinked はレコードと参照するレコードを作り、参照の項目に作ったレコードの id を入れること', async () => {
    const records = memoryRecords<Collections>();
    const { id, linked } = portValue(await records.createLinked(scope, 'staff', { title: 'a' }, [{ collection: 'shift', field: 'staff', values: { start: 'a', end: 'b' } }]));
    expect(portValue(await records.get(scope, 'shift', linked[0]!))).toMatchObject({ staff: id, start: 'a' });
  });

  it('コレクションの id で名前と同じコレクションを引き、collectionId と bound を設定で決めること', async () => {
    const records = memoryRecords<Collections>({ staff: [{ _id: 's1', title: 'a' }] }, { collectionIds: { staff: 'c-staff' }, unbound: ['shift'] });
    expect(portValue(await records.get(scope, 'c-staff', 's1'))).toEqual({ _id: 's1', title: 'a' });
    expect(await records.collectionId(scope, 'staff')).toBe('c-staff');
    expect(await records.collectionId(scope, 'shift')).toBe('shift');
    expect([await records.bound(scope, 'staff'), await records.bound(scope, 'shift')]).toEqual([true, false]);
  });

  it('intake は設定の関数の答えか null で、rebuild は呼び出しを rebuilds に残して行の数を返し、rollup は例外にすること', async () => {
    const records = memoryRecords<Collections>({}, { intake: (collection, id) => (id === 's1' ? { title: collection, name: null, email: null, answer: null } : null) });
    expect(portValue(await records.intake(scope, 'staff', 's1'))).toEqual({ title: 'staff', name: null, email: null, answer: null });
    expect(portValue(await records.intake(scope, 'staff', 'gone'))).toBeNull();
    expect(await records.rebuild(scope, 'daily', { from: 'a', to: 'b' }, [{ n: 1 }, { n: 2 }])).toEqual({ ok: true, value: 2 });
    expect(records.rebuilds).toEqual([{ collection: 'daily', range: { from: 'a', to: 'b' }, rows: [{ n: 1 }, { n: 2 }] }]);
    expect(() => records.rollup(scope, 'daily', { by: ['day'] })).toThrow('server_test_unsupported');
  });
});

describe('メモリの口', () => {
  it('state は値を JSON のコピーで持ち、ないキーは null で、占有はほかの client に取られないこと', async () => {
    const state = memoryState({ a: { n: 1 } });
    const value = { n: 2 };
    await state.set(scope, 'b', value);
    value.n = 3;
    expect(await state.getMany(scope, ['a', 'b', 'c'])).toEqual({ ok: true, value: { a: { n: 1 }, b: { n: 2 }, c: null } });
    await state.delete(scope, 'a');
    expect(await state.get(scope, 'a')).toEqual({ ok: true, value: null });
    const target = { collection: 'c', record: 'r', client: 'x' };
    expect(await state.hold(scope, target)).toEqual({ ok: true, value: { held: true, holder: null } });
    expect(await state.hold(scope, { ...target, client: 'y' })).toEqual({ ok: true, value: { held: false, holder: 'x' } });
    await state.release(scope, target);
    expect(await state.hold(scope, { ...target, client: 'y' })).toEqual({ ok: true, value: { held: true, holder: null } });
  });

  it('notify は要求を足し、アカウントの宛先を queued で、@members を空で返すこと', async () => {
    const sent: Parameters<ReturnType<typeof memoryNotify>>[1][] = [];
    const notify = memoryNotify(sent);
    const request = { kind: 'task', key: 'k', standing: true, target: { collection: 'c', record: 'r' } } as const;
    expect(await notify(scope, { ...request, accounts: ['u1', 'u2'] })).toEqual({ ok: true, value: [{ account: 'u1', result: 'queued' }, { account: 'u2', result: 'queued' }] });
    expect(await notify(scope, { ...request, accounts: '@members' })).toEqual({ ok: true, value: [] });
    expect(sent.map((r) => r.accounts)).toEqual([['u1', 'u2'], '@members']);
  });

  it('events は渡した判定で holds を決め、files は渡した実体を読んで URL に署名すること', async () => {
    const event: AppHeldEvent = { type: 'end_user.created', subject: { kind: 'end_user', id: 'e1' }, end_user: { id: 'e1' }, data: {} };
    expect(await memoryEvents().holds(scope, event)).toBe(true);
    expect(await memoryEvents(() => false).holds(scope, event)).toBe(false);
    expect(await memoryEvents().times(scope, event)).toBeNull();
    const blob = new Blob(['x']);
    const files = memoryFiles({ 'c/r/f': blob });
    expect(await files.read(scope, { collection: 'c', record: 'r', field: 'f' })).toEqual({ ok: true, value: blob });
    expect(await files.read(scope, { collection: 'c', record: 'r', field: 'g' })).toEqual({ ok: true, value: null });
    expect(await files.sign(scope, { collection: 'c', record: 'r', field: 'f', file: 'a1' })).toEqual({ ok: true, value: 'https://files.example/c/r/f/a1' });
  });
});

describe('サーバーの試験の文脈', () => {
  it('AppServerContext<typeof app> と同じ型で、渡さない records はメモリの口で、渡した口を先にすること', async () => {
    const ctx = serverTestContext(app, { site: { id: 'i', name: 'n', time_zone: 'UTC', week_start: 0 } });
    expectTypeOf(ctx).toEqualTypeOf<AppServerContext<typeof app>>();
    expectTypeOf(ctx.records).toEqualTypeOf<AppRecordsPort<Collections>>();
    await ctx.records.create(scope, 'staff', { title: 'a' });
    expect(titles(await ctx.records.list(scope, 'staff'))).toEqual(['a']);
    expect(ctx.site.time_zone).toBe('UTC');
    const seeded = serverTestContext(app, { records: staff([{ _id: 's1', title: 'seed' }]) });
    expect(titles(await seeded.records.list(scope, 'staff'))).toEqual(['seed']);
  });

  it('settings は定義の解釈に空の入力を通した値か渡した値で、settingsOf も同じ値を返すこと', async () => {
    const parsing = defineApp({ key: 'k', name: 'k', settings: { parse: (input) => ({ limit: typeof input.limit === 'number' ? input.limit : 5 }) }, manifest: { manifest_version: 1, runtime: 'hosted', label: 'k' } });
    expect(serverTestContext(parsing).settings).toEqual({ limit: 5 });
    const given = serverTestContext(parsing, { settings: { limit: 9 } });
    expect(given.settings).toEqual({ limit: 9 });
    expect(await given.settingsOf(scope)).toEqual({ limit: 9 });
  });

  it('渡さない口を読むと、server_test_port_unset の例外で口の名前を示すこと', () => {
    const ctx = serverTestContext(app);
    expect(() => ctx.endUsers).toThrow(expect.objectContaining({ message: 'server_test_port_unset', port: 'endUsers' }));
    expect(serverTestContext(app, { schedule: { wakeAt: async () => ({ ok: true, value: undefined }) } }).schedule).toBeDefined();
  });

  it('口はメソッドの一部（入れ子の口も一部）を渡せ、渡さないメソッドを読むと server_test_port_unset の例外で口とメソッドの道を示すこと', async () => {
    const domain = { domain: 'example.jp', status: 'verified', checked_at: '2026-12-31T00:00:00.000Z' } as const;
    const ports: ServerTestPorts<typeof app> = { mail: { domains: { list: async () => ({ ok: true, value: [] }) } }, records: { get: async () => ({ ok: true, value: null }) } };
    expectTypeOf(ports.records).toExtend<Partial<AppRecordsPort<Collections>> | undefined>();
    const ctx = serverTestContext(app, ports);
    expect(await ctx.mail.domains.list(scope)).toEqual({ ok: true, value: [] });
    expect(portValue(await ctx.records.get(scope, 'staff', 's1'))).toBeNull();
    expect(() => ctx.mail.send).toThrow(expect.objectContaining({ message: 'server_test_port_unset', port: 'mail', method: 'send' }));
    expect(() => ctx.mail.domains.claim).toThrow(expect.objectContaining({ message: 'server_test_port_unset', port: 'mail', method: 'domains.claim' }));
    expect(() => ctx.records.list).toThrow(expect.objectContaining({ port: 'records', method: 'list' }));
    expect({ ...serverTestContext(app, { mail: { domains: { claim: async () => ({ ok: true, value: domain }) } } }).mail.domains }).toHaveProperty('claim');
    // @ts-expect-error 口にないメソッド
    serverTestContext(app, { state: { other: async () => null } });
  });

  it('scope は口に渡せる値であること', () => {
    expectTypeOf(testScope()).toEqualTypeOf<AppScope>();
  });
});

describe('サーバーの試験の経路の呼び出し', () => {
  const routed = defineApp({
    key: 'r',
    name: 'r',
    settings: NO_SETTINGS,
    manifest: { manifest_version: 1, runtime: 'hosted', label: 'r' },
    routes: {
      rename: {
        method: 'POST',
        path: '/notes/:note:rename',
        credentials: PERSON,
        effect: { external: [] },
        summary: 's',
        request: { query: z.object({ dry: z.boolean().optional(), tags: z.array(z.string()).optional() }), body: z.object({ title: z.string().min(1) }) },
        response: { status: 200, body: z.object({ id: z.string(), title: z.string(), dry: z.boolean(), tags: z.array(z.string()) }) },
      },
      ping: { method: 'GET', path: '/ping', credentials: PERSON, summary: 's', response: { status: 200 } },
      broken: { method: 'GET', path: '/broken', credentials: PERSON, summary: 's', response: { status: 200, body: z.object({ id: z.string() }) } },
    },
    deliveryRoutes: {
      item: { method: 'GET', path: '/items/:item', summary: 's', request: { query: z.object({ limit: z.int().max(10).default(5) }) }, response: { status: 200 } },
    },
  });
  const routes: AppServerParts<typeof routed>['routes'] = {
    rename: async (request, { params, query, body }) => (body.title === 'gone' ? appFailure(request, 'not_found') : Response.json({ id: params.note, title: body.title, dry: query.dry ?? false, tags: query.tags ?? [] })),
    ping: async () => new Response(null, { status: 204 }),
    broken: async () => Response.json({ id: 1 }),
  };

  it('宣言の名前と型の付いた入力で呼び、宣言の zod で検査した入力を処理に渡し、型の付いた応答を受けること', async () => {
    const call = serverTestRoutes(routed.routes, routes);
    const renamed = await call('rename', { params: { note: 'n1' }, query: { dry: true, tags: ['a', 'b'] }, body: { title: 't' } });
    expectTypeOf(renamed).toExtend<{ ok: true; body: { id: string; title: string; dry: boolean; tags: string[] } } | { ok: false; body: unknown }>();
    expect(renamed).toMatchObject({ ok: true, status: 200, body: { id: 'n1', title: 't', dry: true, tags: ['a', 'b'] } });
    if (renamed.ok) expectTypeOf(renamed.body.title).toEqualTypeOf<string>();
    expect(await call('ping')).toMatchObject({ ok: true, status: 204, body: undefined });
    // @ts-expect-error 宣言にない名前
    await expect(call('other')).rejects.toThrow('server_test_route_unset');
    // @ts-expect-error 本文の型が宣言と違う
    void call('rename', { params: { note: 'n1' }, body: { title: 1 } });
  });

  it('入力の誤りは処理を呼ばずに invalid_input の400で、処理の拒否は ok が false の応答で、宣言と違う応答の本文は server_test_response_invalid の例外にすること', async () => {
    const handled = vi.fn(routes.rename);
    const call = serverTestRoutes(routed.routes, { ...routes, rename: handled });
    const invalid = await call('rename', { params: { note: 'n1' }, body: { title: '' } });
    expect(invalid).toMatchObject({ ok: false, status: 400, body: { code: 'invalid_input', issues: [expect.objectContaining({ path: 'body.title' })] } });
    expect(handled).not.toHaveBeenCalled();
    expect(await call('rename', { params: { note: 'n1' }, body: { title: 'gone' } })).toMatchObject({ ok: false, status: 404, body: { code: 'not_found' } });
    await expect(call('broken')).rejects.toThrow('server_test_response_invalid');
  });

  it('文脈は渡した値が先で、渡さない workspace と egress は呼ぶと server_test_port_unset の例外にし、公開の API の経路も同じく呼べること', async () => {
    const caller = { account: 'a1' } as const;
    expect((await serverTestRoutes(routed.routes, { ping: async (_request, ctx) => Response.json({ caller: ctx.caller }) }, { caller })('ping')).body).toEqual({ caller });
    const fetching = serverTestRoutes(routed.routes, { ping: async (_request, ctx) => ctx.workspace.fetch('/api/x') });
    await expect(fetching('ping')).rejects.toThrow(expect.objectContaining({ message: 'server_test_port_unset', port: 'workspace', method: 'fetch' }));
    const item = serverTestDeliveryRoutes(routed.deliveryRoutes, { item: async (_request, { params, query, endUser }) => Response.json({ item: params.item, limit: query.limit, endUser }) });
    expect((await item('item', { params: { item: 'i1' } })).body).toEqual({ item: 'i1', limit: 5, endUser: null });
    expect((await item('item', { params: { item: 'i1' }, query: { limit: 11 } })).status).toBe(400);
  });
});

describe('サーバーの試験のコード', () => {
  const coded = defineApp({
    key: 'c',
    name: 'c',
    settings: NO_SETTINGS,
    manifest: { manifest_version: 1, runtime: 'hosted', label: 'c', checks: [{ collection: 'staff', hook: 'save_check', on_error: 'block' }] },
    routes: {
      region: { method: 'POST', path: '/region', credentials: PERSON, effect: { external: [] }, summary: 's', response: { status: 200 } },
      caller: { method: 'GET', path: '/caller', credentials: PERSON, summary: 's', response: { status: 200 } },
      outside: { method: 'GET', path: '/outside', credentials: PERSON, summary: 's', response: { status: 200 } },
    },
    deliveryRoutes: { me: { method: 'GET', path: '/me', callers: ['end_user'], summary: 's', response: { status: 200 } } },
  });
  const server: AppServer<typeof coded> = {
    app: coded,
    create: ({ region, egress }) => ({
      routes: {
        region: async (_request, { scope }) => Response.json(await region(scope)),
        caller: async (_request, { caller }) => Response.json({ caller }),
        outside: async (_request, { scope }) => egress(scope, 'https://example.com/x'),
      },
      deliveryRoutes: { me: async (_request, { endUser }) => Response.json({ endUser }) },
      saveChecks: { staff: ({ values }) => ({ values: { ...values, title: 'fixed' } }) },
      provides: { [TEXT_TO_SPEECH_PORT]: { synthesize: async () => ({ status: 'failed', code: 'unsupported' }), voices: async () => [] } },
    }),
    endUserScreen: async (_request, context) => new Response(context?.apiBase ?? null, { headers: { 'content-type': 'text/html' } }),
  };
  const GENERAL = { id: 'p1', name: 'p', time_zone: 'Asia/Tokyo', week_start: 1, country: 'JP', currency: 'jpy', slug: null, sandbox: null };

  it('経路を配る入口と同じ変換で呼び、公開の API の偽に組んだ要求（/v0 からの相対の path、url、headers、body）を渡すこと', async () => {
    const seen: ServerTestApiRequest[] = [];
    const { request } = serverTestCode(server, { api: (req) => (seen.push(req), Response.json(GENERAL)) });
    const res = await request('/region', { method: 'POST', caller: { account: 'a1' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ time_zone: 'Asia/Tokyo', country: 'JP' });
    expect(seen.map(({ method, path, url, body }) => [method, path, url.pathname, body])).toEqual([['GET', '/settings/general', '/settings/general', null]]);
    expect(seen[0]!.headers).toBeInstanceOf(Headers);
  });

  it('管理の経路の caller、公開の API の経路の endUser、画面の apiOrigin を呼び出しに渡すこと', async () => {
    const { request, deliver, screen } = serverTestCode(server);
    expect(await (await request('/caller', { caller: { account: 'a1' } })).json()).toEqual({ caller: { account: 'a1' } });
    expect(await (await request('/caller')).json()).toEqual({ caller: null });
    expect(await (await deliver('/me', { endUser: { id: 'u1', installation_id: 'i1' } })).json()).toEqual({ endUser: { id: 'u1', installation_id: 'i1' } });
    expect(await (await deliver('/me')).json()).toEqual({ endUser: null });
    expect(await (await screen()).text()).toBe('https://api.example.jp/v0');
    expect(await (await screen('https://api.other.example')).text()).toBe('https://api.other.example/v0');
  });

  it('ポートの操作と保存の前の検査を呼び、検査は検査の答えを返すこと', async () => {
    const { provide, check } = serverTestCode(server, { api: () => Response.json({ id: 'col-staff', slug: 'staff', fields: {} }) });
    expect(await (await provide(TEXT_TO_SPEECH_PORT, 'voices', {})).json()).toEqual([]);
    const form = new FormData();
    form.set('input', JSON.stringify({ request: {} }));
    expect(await (await provide(TEXT_TO_SPEECH_PORT, 'synthesize', form)).json()).toEqual({ status: 'failed', code: 'unsupported' });
    const input = { hook: 'save_check', collection: { id: 'col-staff', slug: 'staff' }, record: null, values: { title: 'a' }, user: { id: 'u', role: 'admin' }, at: 't' };
    expect(await check('save_check', input)).toEqual({ issues: [], values: { title: 'fixed' } });
  });

  it('渡さない操作と公開の API は server_test_operation_unset の例外にし、log は何もしないこと', async () => {
    const { request, operations } = serverTestCode(server);
    await expect(request('/region', { method: 'POST' })).rejects.toThrow(expect.objectContaining({ message: 'server_test_operation_unset', operation: 'open:api' }));
    await expect(operations.call('x')).rejects.toThrow(expect.objectContaining({ operation: 'x' }));
    await expect(operations.fetch('https://example.com/')).rejects.toThrow(expect.objectContaining({ operation: 'fetch' }));
    await expect(operations.log('info', 'm')).resolves.toBeUndefined();
    const fetched: string[] = [];
    const egressed = serverTestCode(server, { fetch: async (input) => (fetched.push(String(input)), new Response(null, { status: 204 })) });
    expect((await egressed.request('/outside')).status).toBe(204);
    expect(fetched).toEqual(['https://example.com/x']);
  });
});
