import { describe, expect, expectTypeOf, it } from 'vitest';
import { APP_RECORD_QUERY_LIMITS, type AppHeldEvent, type AppPortResult, type AppRecord, type AppRecordPage, type AppRecordsPort, type AppScope, type AppServerContext, conditionOf, defineApp, NO_SETTINGS, portValue } from './server.ts';
import { memoryEvents, memoryFiles, memoryNotify, memoryRecords, type MemoryRecordsOptions, memoryState, serverTestContext, testScope } from './server-test.ts';

/* tunasand types --app の AppCollections と同じ形（_id などのシステムの値を持つ interface） */
interface Staff { _id: string; _created_at?: string; _version?: number; _transition_id?: string | null; title?: string | null; rank?: number; tags?: string[] }
interface Shift { _id: string; _version?: number; staff: string; start: string; end: string }
interface Collections { staff: Staff; shift: Shift }

const scope = testScope();
const app = defineApp<Collections>()({ key: 'k', name: 'k', settings: NO_SETTINGS, manifest: { manifest_version: 1, runtime: 'hosted', label: 'k' } });
const staff = (rows: readonly Staff[] = [], options: MemoryRecordsOptions = {}) => memoryRecords<Collections>({ staff: rows }, options);
const titles = (page: AppPortResult<AppRecordPage<Staff>>) => portValue(page).records.map((r) => r.title);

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
    await records.create(scope, 'staff', { title: 'f' }, undefined, { createdAt: '2026-01-15' });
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
    const ctx = serverTestContext(app, { site: { id: 'i', name: 'n', timeZone: 'UTC', weekStart: 0 } });
    expectTypeOf(ctx).toEqualTypeOf<AppServerContext<typeof app>>();
    expectTypeOf(ctx.records).toEqualTypeOf<AppRecordsPort<Collections>>();
    await ctx.records.create(scope, 'staff', { title: 'a' });
    expect(titles(await ctx.records.list(scope, 'staff'))).toEqual(['a']);
    expect(ctx.site.timeZone).toBe('UTC');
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

  it('scope は口に渡せる値であること', () => {
    expectTypeOf(testScope()).toEqualTypeOf<AppScope>();
  });
});
