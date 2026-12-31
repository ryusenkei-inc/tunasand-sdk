import { describe, expect, expectTypeOf, test } from 'vitest';
import { type AppContext, type AppDeliveryContext, type AppEvent, type AppDeliveryRouteDeclaration, type AppManifest, type AppPortResult, type AppRecord, type AppRecordPage, type AppRouteDeclaration, type AppScope, type AppServer, type AppServerParts, type SaveChecksOf, CALENDAR_PORT, checkOfSaveChecks, conditionOf, declaredSaveOf, defineApp, DELEGABLE, NO_SETTINGS, PERSON, SPEECH_TO_TEXT_PORT } from '../server.ts';
import type { CodeOperations } from '../code.ts';
import { appServerCode, idempotencyKeyOf, portValue } from './code.ts';
import { API_BASE } from '../../internal/apiBase.ts';

const operations = {} as CodeOperations;
const CALLS = {
  request: { trigger: 'request', request: new Request('https://site.example/') },
  event: { trigger: 'event', name: 'n', id: 'i', occurredAt: 't', data: 1 },
  check: { trigger: 'check', name: 'n', input: 1 },
  schedule: { trigger: 'schedule', name: 'n', scheduledAt: 't' },
} as const;

describe('同梱のアプリの形のサーバーの変換', () => {
  const COLLECTION = '01900000-0000-7000-8000-000000000001';
  const input = (values: Record<string, unknown>, record: string | null) => ({ hook: 'save_check', collection: { id: COLLECTION, slug: 'staff' }, record: record && { id: record, slug: record }, values, user: { id: 'u', role: 'admin' }, at: 't' });
  /** 管理の API を表で返す操作（呼んだパスを記録する） */
  const apiOf = (routes: Readonly<Record<string, Response>>) => {
    const paths: string[] = [];
    const ops = { open: async (name: string, given: { method: string; path: string }) => {
      expect([name, given.method]).toEqual(['api', 'GET']);
      paths.push(given.path);
      return routes[given.path]?.clone() ?? new Response(null, { status: 404 });
    } } as unknown as CodeOperations;
    return { ops, paths };
  };
  const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  /** 定義に足す宣言（マニフェストの宣言と、名前つきの経路の宣言） */
  type Declared = Readonly<{ manifest?: Partial<Omit<AppManifest, 'routes' | 'delivery_routes'>>; routes?: Readonly<Record<string, AppRouteDeclaration>>; deliveryRoutes?: Readonly<Record<string, AppDeliveryRouteDeclaration>> }>;
  const appOf = ({ manifest, routes, deliveryRoutes }: Declared = {}) => defineApp({ key: 'k', name: 'k', settings: NO_SETTINGS, manifest: { manifest_version: 1, runtime: 'hosted', label: 'k', ...manifest }, ...(routes && { routes }), ...(deliveryRoutes && { deliveryRoutes }) });
  const server = (create: AppServer['create'], declared?: Declared): AppServer => ({ app: appOf(declared), create });

  test('検査の呼び出しで、records の get を宣言のコレクションの環境の ID とフィールドの key で読んで名前に戻し、コレクションの名前を1回の呼び出しで1度だけ引くこと', async () => {
    const code = appServerCode(server(({ records }) => ({
      check: checkOfSaveChecks((scope, name) => records.collectionId(scope, name), [{ collection: 'staff', check: async (ctx) => {
        const row = portValue(await records.get(ctx.scope, 'staff', ctx.id ?? 'none'));
        return row?.title === ctx.values.title ? { problems: [{ path: 'title', code: 'same', message: '同じ' }] } : { values: ctx.values };
      } }]),
    })));
    const { ops, paths } = apiOf({ '/app/collections/staff': json({ id: COLLECTION, fields: { title: 'title_key' } }), [`/collections/${COLLECTION}/records/s1?perspective=latest`]: json({ _id: 's1', title_key: 'a', other: 1 }) });
    expect(await code({ trigger: 'check', name: 'save_check', input: input({ title: 'a' }, 's1') }, ops)).toEqual({ issues: [{ path: 'title', code: 'same', message: '同じ' }], values: null });
    expect(await code({ trigger: 'check', name: 'save_check', input: input({ title: 'b' }, 'gone') }, ops)).toEqual({ issues: [], values: null });
    expect(paths).toEqual(['/app/collections/staff', `/collections/${COLLECTION}/records/s1?perspective=latest`, '/app/collections/staff', `/collections/${COLLECTION}/records/gone?perspective=latest`]);
  });

  test('AppServer の C の AppCollections にある名前は、records の口が C のレコードの型で、ほかの名前と id は AppRecord で返し、どちらも conditionOf で書き込みの条件にできること', async () => {
    interface Staff { _id: string; _version?: number; _transition_id?: string | null; title?: string | null }
    interface Collections { staff: Staff }
    const titles: unknown[] = [];
    const conditions: unknown[] = [];
    const typed: AppServer<unknown, Collections> = { ...server(() => ({})), create: ({ records }) => ({ check: async (scope) => {
      const named = portValue(await records.get(scope, 'staff', 's1'));
      const byId = portValue(await records.get(scope, COLLECTION, 's1'));
      expectTypeOf(named).toEqualTypeOf<Staff | null>();
      expectTypeOf(byId).toEqualTypeOf<AppRecord | null>();
      expectTypeOf<Awaited<ReturnType<typeof records.list<'staff'>>>>().toEqualTypeOf<AppPortResult<AppRecordPage<Staff>>>();
      titles.push(named?.title, byId?.title_key);
      if (named && byId) conditions.push(conditionOf('staff', named), conditionOf('staff', byId));
      return { issues: [], values: null };
    } }) };
    const record = json({ _id: 's1', _version: 3, _transition_id: null, title_key: 'a' });
    const { ops } = apiOf({ '/app/collections/staff': json({ id: COLLECTION, fields: { title: 'title_key' } }), [`/collections/${COLLECTION}/records/s1?perspective=latest`]: record });
    await appServerCode(typed)({ trigger: 'check', name: 'save_check', input: input({}, null) }, ops);
    expect(titles).toEqual(['a', 'a']);
    expect(conditions).toEqual([{ collection: 'staff', record: 's1', version: 3, transition_id: null }, { collection: 'staff', record: 's1', version: 3, transition_id: null }]);
    expect(() => conditionOf('staff', { _id: 's1' })).toThrow('record_version_unread');
  });

  test('読めないレコードは forbidden の結果、ほかの失敗は例外にすること', async () => {
    let got: unknown;
    const code = appServerCode(server(({ records }) => ({ check: async (scope) => ((got = await records.get(scope, COLLECTION, 's1')), { issues: [], values: null }) })));
    await code({ trigger: 'check', name: 'save_check', input: input({}, null) }, apiOf({ [`/collections/${COLLECTION}/records/s1?perspective=latest`]: new Response(null, { status: 403 }) }).ops);
    expect(got).toEqual({ ok: false, error: 'forbidden' });
    await expect(code({ trigger: 'check', name: 'save_check', input: input({}, null) }, apiOf({ [`/collections/${COLLECTION}/records/s1?perspective=latest`]: new Response(null, { status: 500 }) }).ops)).rejects.toThrow('code_api_failed');
  });

  test('組んでいない口と部品と呼び出しの種類は失敗すること', async () => {
    const { ops } = apiOf({ '/app/collections/staff': json({ id: COLLECTION, fields: {} }) });
    const check = { trigger: 'check', name: 'save_check', input: input({}, null) } as const;
    await expect(appServerCode(server(({ records }) => ({ check: async (scope) => (await records.query(scope, 'staff', { q: 'x' }), { issues: [], values: null }) })))(check, ops)).rejects.toThrow('code_port_unsupported');
    await expect(appServerCode(server(({ boundCollectionOf }) => (void boundCollectionOf, {})))(check, ops)).rejects.toThrow('code_port_unsupported');
    await expect(appServerCode(server(() => ({ jobs: {}, connections: {} }) as AppServerParts))(check, ops)).rejects.toMatchObject({ message: 'code_part_unsupported', part: 'connections' });
    await expect(appServerCode(server(() => ({ on: { 'record.created': async () => {} } as AppServerParts['on'] })))(check, ops)).rejects.toMatchObject({ message: 'code_part_unsupported', part: 'on.record.created' });
    await expect(appServerCode(server(() => ({})))(check, ops)).rejects.toThrow('code_trigger_unregistered');
    await expect(appServerCode(server(() => ({})))(CALLS.event, ops)).rejects.toThrow('code_trigger_unregistered');
  });

  test('record.saved の呼び出しを、宣言のコレクションごとに AppEvent にして on に渡すこと', async () => {
    const got: unknown[] = [];
    const code = appServerCode(server(() => ({ on: { 'record.saved': async (_, event) => void got.push(event) } })));
    const saved = { collection: { id: COLLECTION }, record: { id: 'r1' }, end_user_id: 'u1', action: 'updated', changed: ['k1'], imported: false };
    const call = (declared: unknown[]) => ({ trigger: 'event', name: 'record.saved', id: 'e1', occurredAt: '2026-01-01T00:00:00Z', data: { ...saved, declared } }) as const;
    expect(await code(call([{ collection: 'staff', changed: ['name'] }, { collection: 'other', changed: [] }]), operations)).toEqual({ ok: true });
    await code(call([]), operations);
    const base = { id: 'e1', seq: 0, type: 'record.saved', source: '', time: '2026-01-01T00:00:00Z', subject: { kind: 'record', collection: COLLECTION, id: 'r1' }, end_user: { id: 'u1' }, correlationid: 'e1', depth: 0 };
    const data = { action: 'updated', changed: ['k1'], imported: false };
    expect(got).toEqual([
      { ...base, data: { ...data, declared: { collection: 'staff', changed: ['name'] } } },
      { ...base, data: { ...data, declared: { collection: 'other', changed: [] } } },
      { ...base, data: { ...data, declared: null } },
    ]);
    await expect(code({ ...CALLS.event, name: 'record.created' }, operations)).rejects.toThrow('code_trigger_unregistered');
  });

  test('保存の検査と record.saved の値の型を AppServer のコレクションの型 C で決め、検査の値は保存の値、保存の事実は C のコレクションと項目の名前で受けること', async () => {
    type Collections = Readonly<{ staff: Readonly<{ _id: string; name?: string | null; age?: number | null }>; tag: Readonly<{ _id: string; label?: string | null }> }>;
    const checks = [
      { collection: 'staff', check: (ctx) => (expectTypeOf(ctx.values).toHaveProperty('name').toEqualTypeOf<string | null | undefined>(), expectTypeOf(ctx.values).not.toHaveProperty('_id'), { values: { ...ctx.values, name: ctx.values.name?.trim() ?? null } }) },
      { collection: 'tag', check: (ctx) => (expectTypeOf(ctx.values).toHaveProperty('label').toEqualTypeOf<string | null | undefined>(), { problems: [] }) },
    ] satisfies readonly SaveChecksOf<Collections>[];
    // @ts-expect-error 値の型に合わない補正
    const mistyped: SaveChecksOf<Collections> = { collection: 'staff', check: () => ({ values: { age: 'x' } }) };
    // @ts-expect-error C にないコレクションの検査
    const unknownCollection: SaveChecksOf<Collections> = { collection: 'other', check: () => ({ values: {} }) };
    void [mistyped, unknownCollection];
    const code = appServerCode(server(({ records }) => ({ check: checkOfSaveChecks<Collections>((scope, name) => records.collectionId(scope, name), checks) })));
    const { ops } = apiOf({ '/app/collections/staff': json({ id: COLLECTION, fields: {} }) });
    expect(await code({ trigger: 'check', name: 'save_check', input: input({ name: ' a ', age: 3 }, null) }, ops)).toEqual({ issues: [], values: { name: 'a' } });

    expectTypeOf<AppEvent<'record.saved', Collections>['data']['declared']>().toEqualTypeOf<Readonly<{ collection: 'staff'; changed: readonly ('name' | 'age')[] }> | Readonly<{ collection: 'tag'; changed: readonly 'label'[] }> | null>();
    expectTypeOf<AppEvent<'record.saved'>['data']['declared']>().toEqualTypeOf<Readonly<{ collection: string; changed: readonly string[] }> | null>();
    const happened: AppEvent<'record.saved', Collections> = { id: 'e1', seq: 0, type: 'record.saved', source: '', time: 't', subject: { kind: 'record', collection: COLLECTION, id: 'r1' }, end_user: null, correlationid: 'e1', depth: 0, data: { action: 'updated', changed: ['k1'], imported: false, declared: { collection: 'staff', changed: ['name'] } } };
    expectTypeOf(declaredSaveOf(happened)?.collection).toEqualTypeOf<'staff' | 'tag' | undefined>();
    expect(declaredSaveOf(happened)).toEqual({ collection: 'staff', changed: ['name'], id: 'r1', action: 'updated', imported: false });
  });

  test('ポートの出来事の呼び出しを AppEvent にして on に1回渡し、on のない種類は未登録の例外にすること', async () => {
    const got: unknown[] = [];
    const code = appServerCode(server(() => ({ on: { 'calendar.event_changed': async (_, event) => void got.push(event) } })));
    const data = { subject: { kind: 'channel', id: 'ch1' }, end_user: null, data: { channelId: 'ch1', changes: [] } };
    expect(await code({ trigger: 'event', name: 'calendar.event_changed', id: 'e1', occurredAt: '2026-01-01T00:00:00Z', data }, operations)).toEqual({ ok: true });
    expect(got).toEqual([{ id: 'e1', seq: 0, type: 'calendar.event_changed', source: '', time: '2026-01-01T00:00:00Z', subject: { kind: 'channel', id: 'ch1' }, end_user: null, correlationid: 'e1', depth: 0, data: { channelId: 'ch1', changes: [] } }]);
    await expect(code({ trigger: 'event', name: 'message.received', id: 'e2', occurredAt: '2026-01-01T00:00:00Z', data }, operations)).rejects.toThrow('code_trigger_unregistered');
  });

  test('entitlement.saved の呼び出しを、対象を権利、相手の人を保持者の AppEvent にして on に渡すこと', async () => {
    const got: unknown[] = [];
    const code = appServerCode(server(() => ({ on: { 'entitlement.saved': async (_, event) => void got.push(event) } })));
    const data = { entitlement: { id: 'e1' }, end_user_id: 'u1', action: 'change', target_collection: COLLECTION, target_id: 'basic' };
    expect(await code({ trigger: 'event', name: 'entitlement.saved', id: 'v1', occurredAt: '2026-01-01T00:00:00Z', data }, operations)).toEqual({ ok: true });
    expect(got).toEqual([{ id: 'v1', seq: 0, type: 'entitlement.saved', source: '', time: '2026-01-01T00:00:00Z', subject: { kind: 'entitlement', id: 'e1' }, end_user: { id: 'u1' }, correlationid: 'v1', depth: 0, data: { action: 'change', targetCollection: COLLECTION, targetId: 'basic' } }]);
    await expect(appServerCode(server(() => ({ on: { 'record.saved': async () => {} } })))({ trigger: 'event', name: 'entitlement.saved', id: 'v1', occurredAt: 't', data }, operations)).rejects.toThrow('code_trigger_unregistered');
  });

  /** 公開の API を答えの関数で返す操作（呼んだメソッド、パス、本文を記録する） */
  const recorder = (answer: (method: string, path: string) => Response = () => json({})) => {
    const sent: unknown[] = [];
    const keys: (string | null)[] = [];
    const ops = {
      open: async (name: string, given: { method: string; path: string; headers: [string, string][]; body: string | null }) => {
        expect(name).toBe('api');
        sent.push([given.method, given.path, given.body === null ? null : JSON.parse(given.body)]);
        keys.push(given.headers.find(([h]) => h === 'idempotency-key')?.[1] ?? null);
        return answer(given.method, given.path);
      },
      fetch: async () => new Response('egress'),
    } as unknown as CodeOperations;
    return { ops, sent, keys };
  };
  type Ctx = Parameters<AppServer['create']>[0];
  /** 検査の呼び出しの中で口を使う（結果を返す） */
  const inCheck = async <T>(use: (ctx: Ctx, scope: AppScope) => Promise<T>, ops: CodeOperations): Promise<T> => {
    let got: T | undefined;
    const code = appServerCode(server((ctx) => ({ check: async (scope) => ((got = await use(ctx, scope)), { issues: [], values: null }) })));
    await code({ trigger: 'check', name: 'save_check', input: input({}, null) }, ops);
    return got as T;
  };
  const page = (data: unknown[], next: string | null = null) => json({ data, next_cursor: next });

  test('records.bound と collections は、コレクションが引ければ真とコレクションの ID とフィールドの key、宣言の外か結び付いていなければ偽と null にし、同じ呼び出しでは1度だけ引くこと', async () => {
    const { ops, paths } = apiOf({ '/app/collections/staff': json({ id: COLLECTION, fields: { name: 'full_name' } }) });
    const got = await inCheck(async ({ records, collections }, scope) => [await records.bound(scope, 'staff'), await records.bound(scope, 'tag'), await records.collectionId(scope, 'staff'), await collections(scope, 'staff'), await collections(scope, 'tag')], ops);
    expect(got).toEqual([true, false, COLLECTION, { collection: COLLECTION, fields: { name: 'full_name' } }, null]);
    expect(paths).toEqual(['/app/collections/staff', '/app/collections/tag']);
  });

  test('endUsers の権利の一覧、付与、変更、終了を、インストールのエンドユーザーのルートに組み、拒否は結果にすること', async () => {
    const e = { id: 'e1', target_collection: COLLECTION, target_id: 'basic', starts_on: '2026-01-01', ends_on: null, source: 'installation', installation_id: 'i1', key: 'k', version: 1 };
    const { ops, sent } = recorder((method, path) => (path.startsWith('/end-users/u2/') ? new Response(JSON.stringify({ code: 'forbidden' }), { status: 403 }) : json(method === 'GET' ? { data: [e], next_cursor: null } : e)));
    const results = await inCheck(async ({ endUsers }, scope) => [
      await endUsers.entitlements(scope, 'u1'),
      await endUsers.grantEntitlement(scope, 'u1', { targetId: 'basic', startsOn: '2026-01-01', endsOn: null, key: 'k' }),
      await endUsers.changeEntitlement(scope, 'u1', 'e1', { endsOn: '2026-03-31', version: 1 }),
      await endUsers.endEntitlement(scope, 'u1', 'e1'),
      await endUsers.entitlements(scope, 'u2'),
    ], ops);
    expect(results).toEqual([{ ok: true, value: [e] }, { ok: true, value: e }, { ok: true, value: e }, { ok: true, value: e }, { ok: false, error: 'forbidden' }]);
    expect(sent).toEqual([
      ['GET', '/end-users/u1/entitlements', null],
      ['POST', '/end-users/u1/entitlements', { target_id: 'basic', starts_on: '2026-01-01', ends_on: null, key: 'k' }],
      ['PATCH', '/end-users/u1/entitlements/e1', { ends_on: '2026-03-31', version: 1 }],
      ['POST', '/end-users/u1/entitlements/e1:end', null],
      ['GET', '/end-users/u2/entitlements', null],
    ]);
  });

  test('files の読み取りと署名をレコードの項目が指すファイルのルートに、resolveSlugs をスラッグの絞り込みの一覧に組むこと', async () => {
    const NEWS = '01900000-0000-7000-8000-000000000002';
    const answers: Readonly<Record<string, Response>> = {
      '/app/collections/lesson': json({ id: COLLECTION, fields: { body: 'body_key' } }),
      [`/collections/${COLLECTION}/records/r1?perspective=latest&fields=body_key`]: json({ _id: 'r1', body_key: { id: 'f1' } }),
      [`/files/f1/content?collection=${COLLECTION}&record=r1&field=body_key`]: new Response('中身'),
      '/files/f1:sign': json({ url: 'https://media.example/f1' }),
      '/schema': json({ schema: { collections: [{ id: NEWS, slug: 'news', fields: [] }] } }),
      [`/collections/${NEWS}/records?filter%5B_slug%5D%5Bin%5D=a&filter%5B_slug%5D%5Bin%5D=b&perspective=latest&fields=_id%2C_slug&limit=100`]: page([{ _id: 'r1', _slug: 'a' }]),
    };
    const { ops, sent } = recorder((_m, path) => answers[path]?.clone() ?? new Response(null, { status: 404 }));
    const holder = { collection: 'lesson', record: 'r1', field: 'body' };
    const results = await inCheck(async ({ files, resolveSlugs }, scope) => {
      const read = await files.read(scope, holder);
      return [read.ok && (await read.value?.text()), await files.sign(scope, { ...holder, file: 'f1' }, { expiresInSec: 60 }), await resolveSlugs(scope, 'news', ['a', 'b', 'a']), await resolveSlugs(scope, 'missing', ['a'])];
    }, ops);
    expect(results).toEqual(['中身', { ok: true, value: 'https://media.example/f1' }, { collection: NEWS, ids: { a: 'r1' } }, null]);
    expect(sent).toContainEqual(['POST', '/files/f1:sign', { collection: COLLECTION, record: 'r1', field: 'body_key', expires_in_sec: 60 }]);
    await expect(inCheck(({ files }, scope) => files.sign(scope, { ...holder, field: 'other', file: 'f1' }), ops)).rejects.toThrow('app_collection_undeclared');
  });

  test('organization を組織の名前と公開の事業者の情報から組み、持ち主のメールアドレスは null にすること', async () => {
    const business = { business_name: '花屋', representative: '山田', address: null, phone: null, email: 'shop@example.com', extra_fees: null, contact_on_request: true, disclosure_url: null, tax_status: 'taxable', tax_registration_number: 'T1' };
    const { ops } = apiOf({ '/organization': json({ id: 'o1', name: '組織', business }) });
    expect(await inCheck(({ organization }, scope) => organization(scope), ops)).toEqual({ id: 'o1', name: '組織', contactEmail: null, business: { businessName: '花屋', representative: '山田', address: null, phone: null, email: 'shop@example.com', extraFees: null, contactOnRequest: true, disclosureUrl: null, taxStatus: 'taxable', taxRegistrationNumber: 'T1' } });
  });

  test('readableSchema をインストールが読めるコレクションだけのスキーマと、スキーマから決まる事実から組むこと', async () => {
    const schema = { collections: [{ id: COLLECTION, slug: 'staff', fields: [] }] };
    const resolved_collections = { [COLLECTION]: { kind: 'standard', title_field: null, publishable: false } };
    const { ops, paths } = apiOf({ '/schema': json({ schema, revision: 1, resolved_collections }) });
    expect(await inCheck(({ readableSchema }, scope) => readableSchema(scope), ops)).toEqual({ schema, resolved_collections });
    expect(paths).toEqual(['/schema']);
  });

  test('rules を publish_check に組み、段とコレクションが合う規則の問題をコレクションの定義と resolved_collections の事実で点検して check の答えの前に足し、マニフェストの checks に規則のコレクションの宣言のない組み立ては例外にすること', async () => {
    const schema = { collections: [{ id: COLLECTION, slug: 'staff', fields: [] }] };
    const { ops } = apiOf({ '/app/collections/staff': json({ id: COLLECTION, fields: {} }), '/schema': json({ schema, resolved_collections: { [COLLECTION]: { kind: 'standard' } } }) });
    const rule = (id: string, collection: string, stages: readonly ('submit' | 'publish')[]) => ({ id, label: id, collection, stages, check: ({ row, collection: c, resolved }: { row: Record<string, unknown>; collection: { slug: string }; resolved: { kind: string } }) => [{ path: c.slug, code: id, message: `${String(row.title)}:${resolved.kind}` }] });
    const rules = [rule('staff_publish', 'staff', ['publish']), rule('staff_submit', 'staff', ['submit']), rule('tag', 'tag', ['publish'])];
    const publish = (stage: 'submit' | 'publish') => ({ trigger: 'check', name: 'publish_check', input: { hook: 'publish_check', stage, collection: { id: COLLECTION, slug: 'staff' }, record: { id: 'r1', slug: 'r1' }, values: { title: 't' }, user: { id: 'u', role: 'admin' }, at: 't' } }) as const;
    const checks = ['staff', 'tag'].map((collection) => ({ collection, hook: 'publish_check', on_error: 'block' }) as const);
    const only = appServerCode(server(() => ({ rules }), { manifest: { checks } }));
    expect(await only(publish('publish'), ops)).toEqual({ issues: [{ path: 'staff', code: 'staff_publish', message: 't:standard' }], values: null });
    expect(await only({ trigger: 'check', name: 'save_check', input: input({}, null) }, ops)).toEqual({ issues: [], values: null });
    const both = appServerCode(server(() => ({ rules, check: async () => ({ issues: [{ path: 'x', code: 'own', message: 'm' }], values: null }) }), { manifest: { checks } }));
    expect(await both(publish('submit'), ops)).toEqual({ issues: [{ path: 'staff', code: 'staff_submit', message: 't:standard' }, { path: 'x', code: 'own', message: 'm' }], values: null });
    const unchecked = appServerCode(server(() => ({ rules }), { manifest: { checks: [checks[0]!] } }));
    await expect(unchecked(publish('publish'), ops)).rejects.toMatchObject({ message: 'code_rule_unchecked', target: 'tag' });
    await expect(appServerCode(server(() => ({ rules: [rule('by_id', COLLECTION, ['publish'])] })))(publish('publish'), ops)).resolves.toBeDefined();
  });

  test('publishChecks を publish_check に組み、読めるコレクションが宣言した検査の問題を返し、マニフェストの publish_checks と ID が合わない組み立ては例外にすること', async () => {
    const schema = { collections: [{ id: COLLECTION, slug: 'staff', fields: [], publish_checks: ['k.meta'] }] };
    const { ops } = apiOf({ '/schema': json({ schema, resolved_collections: { [COLLECTION]: { kind: 'standard' } } }) });
    const check = (id: string, stages: readonly ('submit' | 'publish')[]) => ({ id, label: id, stages, check: ({ row }: { row: Record<string, unknown> }) => [{ path: '', code: id, message: String(row.title) }] });
    const publishChecks = [check('k.meta', ['publish']), check('k.other', ['publish']), check('k.submit', ['submit'])];
    const publish = (stage: 'submit' | 'publish', id = COLLECTION) => ({ trigger: 'check', name: 'publish_check', input: { hook: 'publish_check', stage, collection: { id, slug: 'staff' }, record: { id: 'r1', slug: 'r1' }, values: { title: 't' }, user: { id: 'u', role: 'admin' }, at: 't' } }) as const;
    const code = appServerCode(server(() => ({ publishChecks }), { manifest: { publish_checks: ['k.meta', 'k.other', 'k.submit'] } }));
    expect(await code(publish('publish'), ops)).toEqual({ issues: [{ path: '', code: 'k.meta', message: 't' }], values: null });
    expect(await code(publish('submit'), ops)).toEqual({ issues: [], values: null });
    expect(await code(publish('publish', '01900000-0000-7000-8000-0000000000ff'), ops)).toEqual({ issues: [], values: null });
    await expect(appServerCode(server(() => ({ publishChecks }), { manifest: { publish_checks: ['k.meta', 'k.other'] } }))(publish('publish'), ops)).rejects.toMatchObject({ message: 'code_publish_check_undeclared', target: 'k.submit' });
    await expect(appServerCode(server(() => ({ publishChecks: [publishChecks[0]!] }), { manifest: { publish_checks: ['k.meta', 'k.gone'] } }))(publish('publish'), ops)).rejects.toMatchObject({ message: 'code_publish_check_unhandled', target: 'k.gone' });
  });

  test('region を、プロジェクトの国、通貨、時間帯から組むこと', async () => {
    const { ops } = apiOf({ '/settings/general': json({ id: 'p1', name: '店', time_zone: 'Asia/Tokyo', week_start: 1, country: 'JP', currency: 'jpy' }) });
    expect(await inCheck(({ region }, scope) => region(scope), ops)).toEqual({ country: 'JP', currency: 'jpy', timeZone: 'Asia/Tokyo' });
  });

  const STAFF = COLLECTION;
  const SHIFT = '01900000-0000-7000-8000-000000000003';
  /** マニフェストの名前の結び付け（staff と shift と views）を返し、ほかのパスは answer で返す */
  const bound = (answer: (method: string, path: string) => Response) => (method: string, path: string) => {
    const targets: Readonly<Record<string, unknown>> = {
      '/app/collections/staff': { id: STAFF, fields: { title: 'title_key', status: 'status_key', kind: 'kind_key', code: 'code_key' } },
      '/app/collections/shift': { id: SHIFT, fields: { start: 'start_key', end: 'end_key', staff: 'staff_key' } },
      '/app/collections/views': { id: SHIFT, fields: { page: 'page_key', n: 'n_key' } },
    };
    if (path.startsWith('/app/collections/')) return path in targets ? json(targets[path]) : new Response(null, { status: 404 });
    return answer(method, path);
  };
  const lookups = (sent: readonly unknown[]) => sent.filter((s) => !(s as string[])[1]!.startsWith('/app/collections/'));

  test('records の一覧、絞り込みと範囲の条件、作成、更新、削除を、環境の ID とフィールドの key のコレクションのルートに組み、書き込みの条件を _when、作成の日時を _created_at で送ること', async () => {
    const { ops, sent } = recorder(bound((method, path) => (method === 'GET' ? page([{ _id: 'r1', title_key: 't', other: 1 }], path.includes('cursor') ? null : 'c1') : method === 'POST' ? json({ _id: 'n1' }) : json({ _id: 'r1' }))));
    const results = await inCheck(async ({ records }, scope) => [
      await records.list(scope, 'staff', { limit: 10 }),
      await records.query(scope, 'staff', { where: { status: 'open', rank: 2, kind: ['a', 'b'] }, cursor: 'c0' }),
      await records.create(scope, 'staff', { title: 'x' }, { collection: 'staff', record: 'r0', version: 3, transition_id: null }),
      await records.update(scope, 'staff', 'r1', { title: 'y' }),
      await records.delete(scope, 'staff', 'r1'),
      await records.create(scope, 'shift', { start: 'a' }, [{ absent: 'shift', where: { staff: 'u1' }, overlaps: { start: 'start', end: 'end', from: 'a', to: 'b' } }], { createdAt: '2026-01-01T00:00:00Z' }),
      await records.query(scope, 'staff', { where: { done: true } }),
      await records.query(scope, 'staff', { where: { starts: { gte: '2026-01-01T00:00:00Z', lt: '2026-01-02T00:00:00Z' }, hours: { gte: 2 } } }),
    ], ops);
    const row = { _id: 'r1', title: 't' };
    expect(results).toEqual([
      { ok: true, value: { records: [row], next: 'c1' } },
      { ok: true, value: { records: [row], next: null } },
      { ok: true, value: { id: 'n1' } },
      { ok: true, value: undefined },
      { ok: true, value: undefined },
      { ok: true, value: { id: 'n1' } },
      { ok: true, value: { records: [row], next: 'c1' } },
      { ok: true, value: { records: [row], next: 'c1' } },
    ]);
    expect(sent).toEqual([
      ['GET', '/app/collections/staff', null],
      ['GET', `/collections/${STAFF}/records?perspective=latest&limit=10`, null],
      ['GET', `/collections/${STAFF}/records?perspective=latest&filter%5Bstatus_key%5D=open&filter%5Brank%5D=2&filter%5Bkind_key%5D%5Bin%5D=a&filter%5Bkind_key%5D%5Bin%5D=b&cursor=c0`, null],
      ['POST', `/collections/${STAFF}/records`, { title_key: 'x', _when: { collection: STAFF, record: 'r0', version: 3, transition_id: null } }],
      ['PATCH', `/collections/${STAFF}/records/r1`, { title_key: 'y' }],
      ['DELETE', `/collections/${STAFF}/records/r1`, null],
      ['GET', '/app/collections/shift', null],
      ['POST', `/collections/${SHIFT}/records`, { start_key: 'a', _when: [{ absent: SHIFT, where: { staff_key: 'u1' }, overlaps: { start: 'start_key', end: 'end_key', from: 'a', to: 'b' } }], _created_at: '2026-01-01T00:00:00Z' }],
      ['GET', `/collections/${STAFF}/records?perspective=latest&filter%5Bdone%5D=true`, null],
      ['GET', `/collections/${STAFF}/records?perspective=latest&filter%5Bstarts%5D%5Bgte%5D=2026-01-01T00%3A00%3A00Z&filter%5Bstarts%5D%5Blt%5D=2026-01-02T00%3A00%3A00Z&filter%5Bhours%5D%5Bgte%5D=2`, null],
    ]);
  });

  test('getMany と find は続きのページを読み、getMany は ids で引いて ID の順で重なりを1件にし、空の値の一覧は呼ばないこと', async () => {
    const { ops, sent } = recorder(bound((_m, path) => (path.includes('cursor') ? page([{ _id: 'b' }]) : page([{ _id: 'a' }], 'c1'))));
    const results = await inCheck(async ({ records }, scope) => [
      await records.getMany(scope, 'staff', ['b', 'a', 'b', 'gone']),
      await records.getMany(scope, 'staff', []),
      await records.query(scope, 'staff', { where: { kind: [] } }),
    ], ops);
    expect(results).toEqual([{ ok: true, value: [{ _id: 'b' }, { _id: 'a' }] }, { ok: true, value: [] }, { ok: true, value: { records: [], next: null } }]);
    expect(lookups(sent).map((s) => (s as string[])[1])).toEqual([`/collections/${STAFF}/records?perspective=latest&ids=b&ids=a&ids=gone&limit=3`, `/collections/${STAFF}/records?perspective=latest&ids=b&ids=a&ids=gone&limit=2&cursor=c1`]);
    const empty = recorder(bound((_m, path) => (path.includes('cursor') ? page([{ _id: 'x', code_key: 'x' }]) : page([], 'c1'))));
    expect(await inCheck(({ records }, scope) => records.find(scope, 'staff', { code: 'x' }), empty.ops)).toEqual({ ok: true, value: { _id: 'x', code: 'x' } });
    expect((empty.sent[1] as string[])[1]).toBe(`/collections/${STAFF}/records?perspective=latest&filter%5Bcode_key%5D=x&limit=1`);
  });

  test('拒否の本文は口の結果、宣言のないコレクションと読めない ID のコレクションは呼ぶ側の誤り、ルートに書けない指定は口の未対応にすること', async () => {
    const problem = new Response(JSON.stringify({ code: 'invalid_state', params: { reason: 'condition_unmet' } }), { status: 409 });
    expect(await inCheck(({ records }, scope) => records.update(scope, 'staff', 'r1', {}), recorder(bound(() => problem)).ops)).toEqual({ ok: false, error: 'invalid_state', params: { reason: 'condition_unmet' } });
    const missing = recorder(bound(() => new Response(null, { status: 404 }))).ops;
    await expect(inCheck(({ records }, scope) => records.list(scope, 'other'), missing)).rejects.toThrow('app_collection_undeclared');
    await expect(inCheck(({ records }, scope) => records.get(scope, 'other', 'r1'), missing)).rejects.toThrow('app_collection_undeclared');
    await expect(inCheck(({ records }, scope) => records.list(scope, SHIFT), recorder(() => new Response(null, { status: 403 })).ops)).rejects.toThrow('app_collection_undeclared');

    const uses: ((ctx: Ctx, scope: AppScope) => Promise<unknown>)[] = [
      ({ records }, scope) => records.query(scope, 'staff', { q: 'x' }),
      ({ records }, scope) => records.query(scope, 'staff', { range: { from: 'a' } }),
      ({ records }, scope) => records.query(scope, 'staff', { where: { done: null } }),
    ];
    for (const use of uses) await expect(inCheck(use, recorder(bound(() => json({}))).ops)).rejects.toThrow('code_port_unsupported');
  });

  test('records の intake を受け付けの項目を読むレコードのルートに組み、購読していないコレクションの ID は forbidden の結果、ないレコードは null、宣言のない名前は例外にすること', async () => {
    const intake = { title: 't', answer: null, name: null, email: 'a@example.com' };
    const read = (answer: Response) => recorder(bound(() => answer));
    const ok = read(json({ _id: 'r1', _intake: intake }));
    expect(await inCheck(({ records }, scope) => records.intake(scope, 'staff', 'r1'), ok.ops)).toEqual({ ok: true, value: intake });
    expect(lookups(ok.sent).map((s) => (s as string[])[1])).toEqual([`/collections/${STAFF}/records/r1?perspective=latest&fields=_intake`]);
    expect(await inCheck(({ records }, scope) => records.intake(scope, SHIFT, 'r1'), read(json({ _id: 'r1' })).ops)).toEqual({ ok: true, value: null });
    expect(await inCheck(({ records }, scope) => records.intake(scope, SHIFT, 'gone'), read(new Response(null, { status: 404 })).ops)).toEqual({ ok: true, value: null });
    const denied = new Response(JSON.stringify({ code: 'forbidden', params: { target: 'collection' } }), { status: 403 });
    expect(await inCheck(({ records }, scope) => records.intake(scope, SHIFT, 'r1'), read(denied).ops)).toEqual({ ok: false, error: 'forbidden', params: { target: 'collection' } });
    await expect(inCheck(({ records }, scope) => records.intake(scope, 'other', 'r1'), read(json({})).ops)).rejects.toThrow('app_collection_undeclared');
  });

  test('state の値の読み書きをインストールの状態の置き場のルートに、占有を公開の API のレコードの :hold と :release に組むこと', async () => {
    const { ops, sent } = recorder((method, path) => (method === 'GET' ? json({ values: { a: 1, b: null } }) : path.endsWith(':hold') ? json({ held: true, holder: null }) : new Response(null, { status: 204 })));
    const target = { collection: COLLECTION, record: 'r1', client: 'tab' };
    const results = await inCheck(async ({ state }, scope) => [
      await state.get(scope, 'a'),
      await state.getMany(scope, ['a', 'b']),
      await state.getMany(scope, []),
      await state.set(scope, 'a', { n: 1 }),
      await state.delete(scope, 'a/b'),
      await state.hold(scope, target),
      await state.release(scope, target),
    ], ops);
    expect(results).toEqual([{ ok: true, value: 1 }, { ok: true, value: { a: 1, b: null } }, { ok: true, value: {} }, { ok: true, value: undefined }, { ok: true, value: undefined }, { ok: true, value: { held: true, holder: null } }, { ok: true, value: undefined }]);
    expect(sent).toEqual([
      ['GET', '/app/state?key=a', null],
      ['GET', '/app/state?key=a&key=b', null],
      ['POST', '/app/state:set', { key: 'a', value: { n: 1 } }],
      ['DELETE', '/app/state?key=a%2Fb', null],
      ['POST', `/collections/${COLLECTION}/records/r1:hold`, { client: 'tab' }],
      ['POST', `/collections/${COLLECTION}/records/r1:release`, { client: 'tab' }],
    ]);
  });

  test('集計の口を環境の key のコレクションのルートに、通知の口を要対応の項目と受信箱のルートに組むこと', async () => {
    const { ops, sent } = recorder(bound((_m, path) => json(path.endsWith(':rollup') ? { rows: [{ page_key: '/a', count: 1 }] } : path.endsWith(':rebuild') ? { count: 2 } : path.endsWith(':batch-resolve') ? { resolved: 1 } : { data: [{ account: 'a', result: 'queued' }] })));
    const notice = { accounts: ['a'], target: { collection: 'staff', record: 'r1' }, key: 'k', kind: 'info' };
    const results = await inCheck(async ({ records, notify, resolveNotices }, scope) => [
      await records.rollup(scope, 'views', { by: ['page'], order: '-n' }),
      await records.rebuild(scope, 'views', null, [{ page: '/a', n: 1 }]),
      await notify(scope, { ...notice, standing: false } as never),
      await notify(scope, { ...notice, standing: true } as never),
      await resolveNotices(scope, { key: 'k' }),
    ], ops);
    expect(results).toEqual([{ ok: true, value: [{ page: '/a', count: 1 }] }, { ok: true, value: 2 }, { ok: true, value: [{ account: 'a', result: 'queued' }] }, { ok: true, value: [{ account: 'a', result: 'queued' }] }, { ok: true, value: 1 }]);
    const wireNotice = { ...notice, target: { collection: STAFF, record: 'r1' } };
    expect(lookups(sent)).toEqual([
      ['POST', `/collections/${SHIFT}/records:rollup`, { by: ['page_key'], order: '-n_key' }],
      ['POST', `/collections/${SHIFT}/records:rebuild`, { range: null, rows: [{ page_key: '/a', n_key: 1 }] }],
      ['POST', '/inbox-items', wireNotice],
      ['POST', '/action-items', wireNotice],
      ['POST', '/action-items:batch-resolve', { key: 'k' }],
    ]);
  });

  test('経路の要求を区間の値と固定の区間の多い経路で当て、workspace を操作 api、egress を操作 fetch に組むこと', async () => {
    const { ops, sent } = recorder(() => json({ ok: 1 }));
    const handle = (label: string) => async (_req: Request, ctx: AppContext) => {
      const res = await ctx.workspace.fetch(`${API_BASE}/collections/c1/records`, { method: 'POST', body: JSON.stringify({ v: 1 }), headers: { 'content-type': 'application/json' } });
      return Response.json({ label, params: ctx.params, api: await res.json(), egress: await (await ctx.egress('https://x.example/')).text() });
    };
    const declared = {
      any: { method: 'GET', path: '/items/:id', credentials: PERSON, summary: 's', response: { status: 200 } },
      fixed: { method: 'GET', path: '/items/new', credentials: DELEGABLE, summary: 's', response: { status: 200 } },
      verb: { method: 'POST', path: '/items/:id:close', credentials: PERSON, effect: { external: [] }, summary: 's', response: { status: 200 } },
    } as const satisfies Readonly<Record<string, AppRouteDeclaration>>;
    const code = appServerCode(server(() => ({ routes: { any: handle('any'), fixed: handle('fixed'), verb: handle('verb') } }), { routes: declared }));
    const call = async (method: string, path: string) => (await code({ trigger: 'request', request: new Request(`https://w.example${API_BASE}/apps/k${path}`, { method }) }, ops)) as Response;
    expect(await (await call('GET', '/items/a%20b')).json()).toEqual({ label: 'any', params: { id: 'a b' }, api: { ok: 1 }, egress: 'egress' });
    expect((await (await call('GET', '/items/new')).json()).label).toBe('fixed');
    expect((await (await call('POST', '/items/i1:close')).json()).params).toEqual({ id: 'i1' });
    expect(sent[0]).toEqual(['POST', '/collections/c1/records', { v: 1 }]);
    await expect(call('DELETE', '/items/i1')).rejects.toThrow('code_route_unknown');
  });

  test('要求の caller を経路の文脈の caller に渡し、ない要求は null にすること', async () => {
    const routes = { me: { method: 'GET', path: '/me', credentials: DELEGABLE, summary: 's', response: { status: 200 } } } as const satisfies Readonly<Record<string, AppRouteDeclaration>>;
    const code = appServerCode(server(() => ({ routes: { me: async (_req: Request, ctx: AppContext) => Response.json({ caller: ctx.caller }) } }), { routes }));
    const request = () => new Request(`https://w.example${API_BASE}/apps/k/me`);
    expect(await ((await code({ trigger: 'request', request: request(), caller: { account: 'acc-1' } }, recorder().ops)) as Response).json()).toEqual({ caller: { account: 'acc-1' } });
    expect(await ((await code({ trigger: 'request', request: request() }, recorder().ops)) as Response).json()).toEqual({ caller: null });
  });

  test('delivery のある要求を公開の API の経路に当て、本人と区間の値を文脈に渡し、ない要求は管理のルートに当てること', async () => {
    const deliveryRoutes = { plan: { method: 'GET', path: '/plans/:id', callers: ['end_user'], summary: 's', response: { status: 200 } } } as const satisfies Readonly<Record<string, AppDeliveryRouteDeclaration>>;
    const code = appServerCode(server(() => ({ deliveryRoutes: { plan: async (_req: Request, ctx: AppDeliveryContext) => Response.json({ endUser: ctx.endUser, params: ctx.params, same: ctx.scope === ctx.appScope }) } }), { deliveryRoutes }));
    const request = () => new Request(`https://api.example${API_BASE}/apps/k/plans/p1`);
    const endUser = { id: 'eu-1', installationId: 'site-1' };
    expect(await ((await code({ trigger: 'request', request: request(), delivery: { endUser } }, recorder().ops)) as Response).json()).toEqual({ endUser, params: { id: 'p1' }, same: true });
    await expect(code({ trigger: 'request', request: request() }, recorder().ops)).rejects.toThrow('code_route_unknown');
  });

  test('visible は GET /app/visible-records の見え方を返すこと', async () => {
    const deliveryRoutes = { seen: { method: 'GET', path: '/seen', summary: 's', response: { status: 200 }, reach: 'visible' } } as const satisfies Readonly<Record<string, AppDeliveryRouteDeclaration>>;
    const s = server(() => ({ deliveryRoutes: { seen: async (_req: Request, ctx: AppDeliveryContext) => Response.json(await ctx.visible('post', ['a', 'b'])) } }), { deliveryRoutes });
    const { ops, sent } = recorder(() => json({ visible: { collection: 'c1', ids: ['a'] } }));
    expect(await ((await appServerCode(s)({ trigger: 'request', request: new Request(`https://api.example${API_BASE}/apps/k/seen`), delivery: { endUser: null } }, ops)) as Response).json()).toEqual({ collection: 'c1', ids: ['a'] });
    expect(sent).toEqual([['GET', '/app/visible-records?collection=post&ids=a&ids=b', null]]);
  });

  test('payments を公開の API の経路の本人でオファー、購読、支払い、権利、決済のルートに組み、決済の画面の応答を url、pass、expiresAt で返し、本人のない scope は forbidden にすること', async () => {
    const entitlement = { id: 'ent-1', target_collection: 'course', target_id: 'basic', starts_on: '2000-01-01', ends_on: null, source: 'payment', installation_id: null, key: null, version: 1 };
    const payment = { id: 'pay-1', offer_id: 'of-1', offer_name: '講座', kind: 'one_time', amount: 1000, currency: 'jpy', tax_category: 'standard', refunded: 0, paid_at: 't', entitlement_id: 'ent-1' };
    const answers: Readonly<Record<string, unknown>> = {
      '/offers?filter%5Btarget_collection%5D%5Beq%5D=course&filter%5Btarget_id%5D%5Beq%5D=basic': { data: [{ id: 'of-1', target_collection: 'course', prices: [{ id: 'pr-1', entitlement_period: null }] }], next_cursor: null },
      '/end-users/eu-1/subscriptions': { data: [{ id: 'sub-1', price_id: 'pr-2', created_at: 't' }], next_cursor: null },
      '/payment-records?filter%5Bend_user_id%5D%5Beq%5D=eu-1': { data: [payment], next_cursor: null },
      '/end-users/eu-1/entitlements': { data: [entitlement], next_cursor: null },
      '/settings/general': { id: 'p1', name: 'P', time_zone: 'Asia/Tokyo', week_start: 1, country: 'JP', currency: 'jpy' },
      '/payments:checkout': { url: 'https://pay.example/c', pass: 'p', expires_at: 't' },
      '/payments:open-portal': { url: 'https://pay.example/p', pass: 'q', expires_at: 'u' },
    };
    const { ops, sent, keys } = recorder((_method, path) => json(answers[path]));
    let run: (scope: AppScope) => Promise<unknown> = async () => null;
    const handle = async (_req: Request, ctx: AppDeliveryContext) => Response.json(await run(ctx.scope));
    const code = appServerCode(server(({ payments }) => {
      run = async (scope) => [
        await payments.offers(scope, { target: { collection: 'course', record: 'basic' } }),
        await payments.account(scope),
        await payments.checkout(scope, { priceId: 'pr-1', successUrl: 'https://s.example/ok', cancelUrl: 'https://s.example/ng' }, { idempotencyKey: 'k1' }),
        await payments.portal(scope, 'https://s.example/back'),
      ];
      return { deliveryRoutes: { pay: handle } };
    }, { deliveryRoutes: { pay: { method: 'POST', path: '/pay', callers: ['end_user'], summary: 's', response: { status: 200 } } } }));
    const call = async (endUser: AppDeliveryContext['endUser']) => (await ((await code({ trigger: 'request', request: new Request(`https://api.example${API_BASE}/apps/k/pay`, { method: 'POST' }), delivery: { endUser } }, ops)) as Response).json());
    expect(await call({ id: 'eu-1', installationId: 'site-1' })).toEqual([
      { ok: true, value: [{ id: 'of-1', targetCollection: 'course', prices: [{ id: 'pr-1', entitlementPeriod: null }] }] },
      { ok: true, value: { subscriptions: [{ id: 'sub-1', priceId: 'pr-2' }], payments: [{ id: 'pay-1', offerId: 'of-1', offerName: '講座', kind: 'one_time', amount: 1000, currency: 'jpy', taxCategory: 'standard', refunded: 0, paidAt: 't', entitlement: { startsOn: '2000-01-01', endsOn: null, active: true } }] } },
      { ok: true, value: { url: 'https://pay.example/c', pass: 'p', expiresAt: 't' } },
      { ok: true, value: { url: 'https://pay.example/p', pass: 'q', expiresAt: 'u' } },
    ]);
    expect(sent.slice(5)).toEqual([
      ['POST', '/payments:checkout', { end_user_id: 'eu-1', price_id: 'pr-1', success_url: 'https://s.example/ok', cancel_url: 'https://s.example/ng' }],
      ['POST', '/payments:open-portal', { end_user_id: 'eu-1', return_url: 'https://s.example/back' }],
    ]);
    expect(keys[5]).toBe('k1');
    sent.length = 0;
    expect((await call(null)).slice(1)).toEqual([{ ok: false, error: 'forbidden', params: { target: 'end_user' } }, { ok: false, error: 'forbidden', params: { target: 'end_user' } }, { ok: false, error: 'forbidden', params: { target: 'end_user' } }]);
    expect(sent).toEqual([['GET', '/offers?filter%5Btarget_collection%5D%5Beq%5D=course&filter%5Btarget_id%5D%5Beq%5D=basic', null]]);
  });

  test('screen のある要求を組み立てを通さずに endUserScreen に渡し、ないサーバーは失敗すること', async () => {
    const seen: unknown[] = [];
    const endUserScreen = async (request: Request, context?: Readonly<{ apiOrigin: string; apiBase: string }>) => (seen.push([new URL(request.url).pathname, context]), new Response('<p>'));
    const create = () => {
      throw new Error('assembled');
    };
    const request = () => new Request('https://i1--embed.example.app/plans');
    const res = (await appServerCode({ ...server(create), endUserScreen })({ trigger: 'request', request: request(), screen: { apiOrigin: 'https://api.example' } }, operations)) as Response;
    expect(await res.text()).toBe('<p>');
    expect(seen).toEqual([['/plans', { apiOrigin: 'https://api.example', apiBase: `https://api.example${API_BASE}` }]]);
    await expect(appServerCode(server(create))({ trigger: 'request', request: request(), screen: { apiOrigin: 'https://api.example' } }, operations)).rejects.toThrow('code_route_unknown');
  });

  test('provide のある要求をポートの操作の提供の関数へ scope と入力の順で渡し、結果を本体にすること', async () => {
    const seen: unknown[] = [];
    const code = appServerCode(server(() => ({
      provides: { [CALENDAR_PORT]: {
        readBusy: async (scope: AppScope, channels: unknown, range: unknown) => (seen.push([typeof scope, channels, range]), { ok: true, value: [] }),
        upsertEvent: async () => ({ status: 'processing', ticket: 't1', checkAt: '2026-01-01T00:00:00Z' }),
      } } as unknown as AppServerParts['provides'],
    })));
    const call = (method: string, input: unknown) => code({ trigger: 'request', request: new Request(`https://app.test${API_BASE}/apps/k/.ports/${CALENDAR_PORT}/${method}`, { method: 'POST', body: JSON.stringify(input) }), provide: { port: CALENDAR_PORT, method } }, operations) as Promise<Response>;
    const res = await call('readBusy', { channels: ['c1'], range: { from: 'a', to: 'b' } });
    expect(await res.json()).toEqual({ ok: true, value: [] });
    expect(seen).toEqual([['object', ['c1'], { from: 'a', to: 'b' }]]);
    const accepted = await call('upsertEvent', {});
    expect([accepted.status, await accepted.json()]).toEqual([202, { ticket: 't1', check_at: '2026-01-01T00:00:00Z' }]);
    await expect(call('deleteEvent', {})).rejects.toThrow('code_route_unknown');
  });

  test('provide の要求の Idempotency-Key を idempotencyKeyOf で読めて、ほかの scope は null であること', async () => {
    const keys: (string | null)[] = [];
    const code = appServerCode(server(() => ({
      provides: { [CALENDAR_PORT]: { readBusy: async (scope: AppScope) => (keys.push(idempotencyKeyOf(scope)), { ok: true, value: [] }) } } as unknown as AppServerParts['provides'],
    })));
    const call = (headers: HeadersInit) => code({ trigger: 'request', request: new Request(`https://app.test${API_BASE}/apps/k/.ports/${CALENDAR_PORT}/readBusy`, { method: 'POST', headers, body: JSON.stringify({ channels: [], range: { from: 'a', to: 'b' } }) }), provide: { port: CALENDAR_PORT, method: 'readBusy' } }, operations);
    await call({ 'idempotency-key': 'rk:send' });
    await call({});
    expect(keys).toEqual(['rk:send', null]);
  });

  test('長い処理の受付の progress を 202 の本体に載せ、progress のない受付は載せないこと', async () => {
    const code = appServerCode(server(() => ({
      provides: { [SPEECH_TO_TEXT_PORT]: {
        transcribe: async () => ({ status: 'processing', ticket: 't1', checkAt: '2026-01-01T00:00:00Z' }),
        status: async () => ({ status: 'processing', ticket: 't1', checkAt: '2026-01-01T00:00:10Z', progress: { done: 30, total: 100, unit: 'percent' } }),
      } } as unknown as AppServerParts['provides'],
    })));
    const call = async (method: string, input: unknown) => {
      const res = (await code({ trigger: 'request', request: new Request(`https://app.test${API_BASE}/apps/k/.ports/${SPEECH_TO_TEXT_PORT}/${method}`, { method: 'POST', body: JSON.stringify(input) }), provide: { port: SPEECH_TO_TEXT_PORT, method } }, operations)) as Response;
      return [res.status, await res.json()];
    };
    expect(await call('transcribe', {})).toEqual([202, { ticket: 't1', check_at: '2026-01-01T00:00:00Z' }]);
    expect(await call('status', { ticket: 't1' })).toEqual([202, { ticket: 't1', check_at: '2026-01-01T00:00:10Z', progress: { done: 30, total: 100, unit: 'percent' } }]);
  });

  test('ファイルのある入力と結果を multipart/form-data の部分で受け渡すこと', async () => {
    const code = appServerCode(server(() => ({
      provides: { [SPEECH_TO_TEXT_PORT]: { transcribe: async (_scope: AppScope, request: Readonly<{ audio: Blob }>) => ({ status: 'succeeded', text: await request.audio.text(), raw: new Uint8Array([1, 2]) }) } } as unknown as AppServerParts['provides'],
    })));
    const form = new FormData();
    form.set('input', JSON.stringify({ request: { audio: { $file: 'f0', type: 'audio/wav' } } }));
    form.set('f0', new Blob(['hello'], { type: 'audio/wav' }));
    const res = (await code({ trigger: 'request', request: new Request('https://app.test/', { method: 'POST', body: form }), provide: { port: SPEECH_TO_TEXT_PORT, method: 'transcribe' } }, operations)) as Response;
    const out = await res.formData();
    expect(JSON.parse(out.get('output') as string)).toEqual({ status: 'succeeded', text: 'hello', raw: { $bytes: 'f0' } });
    expect(new Uint8Array(await (out.get('f0') as Blob).arrayBuffer())).toEqual(new Uint8Array([1, 2]));
  });

  test('定期の処理をマニフェストの schedules の名前で呼び、一度だけの処理は呼ばず、schedules と処理の名前の過不足は例外にすること', async () => {
    const ran: string[] = [];
    const job = (id: string, extra = {}) => ({ label: id, run: async () => (ran.push(id), 1), ...extra });
    const schedules = [{ name: 'k-daily', every: 'daily' }] as const;
    const code = appServerCode(server(() => ({ jobs: { 'k-daily': job('k.daily'), 'k-once': job('k.once', { oneTime: true }) } }), { manifest: { schedules } }));
    expect(await code({ trigger: 'schedule', name: 'k-daily', scheduledAt: 't' }, recorder().ops)).toEqual({ ok: true });
    await expect(code({ trigger: 'schedule', name: 'k-once', scheduledAt: 't' }, recorder().ops)).rejects.toThrow('code_trigger_unregistered');
    expect(ran).toEqual(['k.daily']);
    const call = { trigger: 'schedule', name: 'k-daily', scheduledAt: 't' } as const;
    await expect(appServerCode(server(() => ({ jobs: { 'k-daily': job('k.daily'), 'k-gone': job('k.gone') } }), { manifest: { schedules } }))(call, recorder().ops)).rejects.toMatchObject({ message: 'code_job_undeclared', target: 'k-gone' });
    await expect(appServerCode(server(() => ({ jobs: { 'k-daily': job('k.daily', { oneTime: true }) } }), { manifest: { schedules } }))(call, recorder().ops)).rejects.toMatchObject({ message: 'code_job_unhandled', target: 'k-daily' });
  });

  test('部品 preview はマニフェストの event_preview と合い、要求の preview で答えを JSON で返すこと', async () => {
    const preview: NonNullable<AppServerParts['preview']> = async (_scope, p) => [{ key: 'k', label: p.label, count: p.people, names: [] }];
    const s = server(() => ({ preview }), { manifest: { event_preview: true } });
    const request = new Request(`https://app.test${API_BASE}/apps/k/.preview`, { method: 'POST', body: JSON.stringify({ type: 'label.attached', label: 'l', people: 2, segments: [] }) });
    const res = (await appServerCode(s)({ trigger: 'request', request, preview: true }, recorder().ops)) as Response;
    expect(await res.json()).toEqual([{ key: 'k', label: 'l', count: 2, names: [] }]);
    const check = { trigger: 'check', name: 'save_check', input: input({}, null) } as const;
    await expect(appServerCode(server(() => ({ preview })))(check, recorder().ops)).rejects.toThrow('code_preview_undeclared');
    await expect(appServerCode(server(() => ({}), { manifest: { event_preview: true } }))(check, recorder().ops)).rejects.toThrow('code_preview_unhandled');
  });

  test('予定の時刻の呼び出し @wake で onSchedule に時刻を渡し、onSchedule のないアプリは何もしないこと', async () => {
    const woke: unknown[] = [];
    const call = { trigger: 'schedule', name: '@wake', scheduledAt: '2026-12-27T00:00:00Z' } as const;
    expect(await appServerCode(server(() => ({ onSchedule: async (_scope, at) => void woke.push(at) })))(call, recorder().ops)).toEqual({ ok: true });
    expect(await appServerCode(server(() => ({})))(call, recorder().ops)).toEqual({ ok: true });
    expect(woke).toEqual([{ at: '2026-12-27T00:00:00Z' }]);
  });

  test('集計はマニフェストの集計のコレクションごとの schedules の名前で、定期の呼び出しで直近を作り直し、コレクションと処理の名前の過不足は例外にすること', async () => {
    const rebuilt: unknown[] = [];
    const aggregate = { label: 'a', rebuild: async (_scope: AppScope, extent: unknown, step: { do: (name: string, run: () => Promise<number>) => Promise<number> }) => (rebuilt.push(extent, await step.do('s', async () => 1)), 1) };
    const collections = [{ name: 'daily_views', label: 'd', kind: 'aggregate', fields: [] }] as const;
    const s = server(() => ({ aggregates: { daily_views: aggregate } as AppServerParts['aggregates'] }), { manifest: { collections } });
    expect(await appServerCode(s)({ trigger: 'schedule', name: 'aggregate-daily_views', scheduledAt: 't' }, recorder().ops)).toEqual({ ok: true });
    expect(rebuilt).toEqual(['recent', 1]);
    const call = { trigger: 'schedule', name: 'aggregate-daily_views', scheduledAt: 't' } as const;
    await expect(appServerCode(server(() => ({}), { manifest: { collections } }))(call, recorder().ops)).rejects.toMatchObject({ message: 'code_aggregate_unhandled', target: 'daily_views' });
    await expect(appServerCode(server(() => ({ aggregates: { daily_views: aggregate } as AppServerParts['aggregates'] })))(call, recorder().ops)).rejects.toMatchObject({ message: 'code_aggregate_undeclared', target: 'daily_views' });
  });

  test('組み立てで site と settings を読むアプリは、呼び出しごとにプロジェクトとインストールの設定値を引いて組み立てること', async () => {
    const answer = (_m: string, path: string) => (path === '/settings/general' ? json({ id: 'p1', name: 'P', time_zone: 'Asia/Tokyo', week_start: 1, country: 'JP', currency: 'JPY' }) : json({ id: 'i1', settings: { label: 'saved' } }));
    const settings = { parse: (input: Readonly<Record<string, unknown>>) => ({ label: String(input.label ?? 'default') }) };
    const created: unknown[] = [];
    const code = appServerCode({ ...server(({ site, settings: s }) => (created.push([site, s]), { check: async () => ({ issues: [], values: null }) })), app: { ...server(() => ({})).app, settings } } as AppServer<{ label: string }>);
    const { ops, sent } = recorder(answer);
    await code({ trigger: 'check', name: 'save_check', input: input({}, null) }, ops);
    await code({ trigger: 'check', name: 'save_check', input: input({}, null) }, ops);
    const assembled = [{ id: 'p1', name: 'P', timeZone: 'Asia/Tokyo', weekStart: 1 }, { label: 'saved' }];
    expect(created).toEqual([assembled, assembled]);
    expect(sent.map((s) => (s as string[])[1])).toEqual(['/settings/general', '/app', '/settings/general', '/app']);
  });

  test('組み立てで読まないアプリは1回だけ組み立て、組み立ての時点の値を引かないこと', async () => {
    let created = 0;
    const code = appServerCode(server(() => ((created += 1), { check: async () => ({ issues: [], values: null }) })));
    const { ops, sent } = recorder();
    await code({ trigger: 'check', name: 'save_check', input: input({}, null) }, ops);
    await code({ trigger: 'check', name: 'save_check', input: input({}, null) }, ops);
    expect([created, sent]).toEqual([1, []]);
  });

  test('組み立ての後に初めて site を読んだ呼び出しは失敗し、次の呼び出しから組み立てに引くこと', async () => {
    const code = appServerCode(server((ctx) => ({ check: async () => ({ issues: [{ path: 'x', code: ctx.site.timeZone, message: 'm' }], values: null }) })));
    const { ops } = recorder(() => json({ id: 'p1', name: 'P', time_zone: 'Asia/Tokyo', week_start: 0 }));
    await expect(code({ trigger: 'check', name: 'save_check', input: input({}, null) }, ops)).rejects.toThrow('code_setup_unread');
    expect(await code({ trigger: 'check', name: 'save_check', input: input({}, null) }, ops)).toEqual({ issues: [{ path: 'x', code: 'Asia/Tokyo', message: 'm' }], values: null });
  });

  test('settingsOf はインストールの設定値を settings.parse した値を返し、引けない失敗は例外にすること', async () => {
    const settings = { parse: (input: Readonly<Record<string, unknown>>) => ({ size: Number(input.size ?? 1) }) };
    const withSettings = (create: AppServer<{ size: number }>['create']) => ({ ...server(() => ({})), app: { ...server(() => ({})).app, settings }, create }) as AppServer<{ size: number }>;
    let got: unknown;
    const code = (ops: CodeOperations) => appServerCode(withSettings(({ settingsOf }) => ({ check: async (scope) => ((got = await settingsOf(scope)), { issues: [], values: null }) })))({ trigger: 'check', name: 'save_check', input: input({}, null) }, ops);
    await code(recorder(() => json({ id: 'i1', settings: { size: 3 } })).ops);
    expect(got).toEqual({ size: 3 });
    await expect(code(recorder(() => new Response(null, { status: 403 })).ops)).rejects.toThrow('code_api_failed');
  });

  test('一覧の行の値はマニフェストの list_values の key ごとの処理で、呼んだ人の資格で読んだ行と viewer_can で値を返し、key と処理の名前の過不足は例外にすること', async () => {
    const values = { mark: async (_ctx: AppContext, list: Readonly<{ collection: string; records: readonly Readonly<{ _id: string }>[]; can: readonly string[] }>) => new Map(list.records.map((r) => [r._id, [list.collection, list.can]])) };
    const list_values = [{ key: 'mark', route: '/list-values/mark' }] as const;
    const { ops, paths } = apiOf({ [`/collections/${COLLECTION}/records?ids=a&ids=b&limit=2&perspective=latest`]: json({ data: [{ _id: 'a' }] }), '/schema': json({ viewer_can: { [COLLECTION]: ['record.list'] } }) });
    const code = appServerCode(server(() => ({ recordListValues: values }), { manifest: { list_values } }));
    const res = await code({ trigger: 'request', request: new Request(`https://api.example${API_BASE}/apps/k/list-values/mark?collection=${COLLECTION}&ids=a&ids=b`) }, ops);
    expect(await (res as Response).json()).toEqual({ values: { a: [COLLECTION, ['record.list']] } });
    expect(paths).toHaveLength(2);
    const call = { trigger: 'request', request: new Request(`https://api.example${API_BASE}/apps/k/list-values/mark`) } as const;
    await expect(appServerCode(server(() => ({}), { manifest: { list_values } }))(call, operations)).rejects.toMatchObject({ message: 'code_list_values_unhandled', target: 'mark' });
    await expect(appServerCode(server(() => ({ recordListValues: values })))(call, operations)).rejects.toMatchObject({ message: 'code_list_values_undeclared', target: 'mark' });
  });

  test('route の指標はマニフェストの宣言の名前の処理で、代理にも開く GET のルートに当て、宣言のない処理と処理のない宣言を例外にすること', async () => {
    const indicators = { visits: { label: 'v', unit: 'count', better: 'up', source: { kind: 'route', route: '/indicators/visits', over: 'sum' } } } as const;
    const declared = (create: AppServer['create']) => server(create, { manifest: { indicators } });
    const visits = async (_ctx: AppContext, ranges: readonly Readonly<{ from: string }>[]) => ranges.map((r) => r.from);
    const call = async (code: ReturnType<typeof appServerCode>, query: string) => (await code({ trigger: 'request', request: new Request(`https://api.example${API_BASE}/apps/k/indicators/visits?${query}`) }, operations)) as Response;
    await expect(call(appServerCode(declared(() => ({}))), 'range=x')).rejects.toMatchObject({ message: 'code_indicator_unhandled', target: 'visits' });
    await expect(call(appServerCode(server(() => ({ indicators: { visits } }))), 'range=x')).rejects.toMatchObject({ message: 'code_indicator_undeclared', target: 'visits' });
    const code = appServerCode(declared(() => ({ indicators: { visits } })));
    expect(await (await call(code, 'range=2026-11-01T00:00:00%2B09:00/2026-12-01T00:00:00%2B09:00')).json()).toEqual({ values: ['2026-11-01'] });
    expect((await call(code, 'range=2026-12-01T00:00:00Z/2026-11-01T00:00:00Z')).status).toBe(400);
  });

  test('編集中の版を受け付けるコレクションの宣言は、drafts の設定のないマニフェストで例外にすること', async () => {
    const check = { trigger: 'check', name: 'save_check', input: input({}, null) } as const;
    const create = () => ({ draftCollections: async () => [] });
    await expect(appServerCode(server(create))(check, operations)).rejects.toThrow('code_drafts_undeclared');
    const settings = [{ key: 'drafts', label: 'd', type: 'collections', drafts: true }] as const;
    await expect(appServerCode(server(create, { manifest: { settings } }))(check, operations)).rejects.toThrow('code_trigger_unregistered');
  });

  test('宣言の名前の処理がない組み立ては型を通らず、宣言と処理の名前の過不足は経路と公開の API の経路の組み立てで例外にすること', async () => {
    const handle = async () => new Response();
    const routes = { list: { method: 'GET', path: '/items', credentials: PERSON, summary: 's', response: { status: 200 } } } as const satisfies Readonly<Record<string, AppRouteDeclaration>>;
    const deliveryRoutes = { plans: { method: 'GET', path: '/plans', summary: 's', response: { status: 200 } } } as const satisfies Readonly<Record<string, AppDeliveryRouteDeclaration>>;
    const app = defineApp({ key: 'k', name: 'k', settings: NO_SETTINGS, manifest: { manifest_version: 1, runtime: 'hosted', label: 'k' }, routes, deliveryRoutes });
    const typed = (create: AppServer<unknown, Record<never, never>, typeof app>['create']): AppServer<unknown, Record<never, never>, typeof app> => ({ app, create });
    const ok = typed(() => ({ routes: { list: handle }, deliveryRoutes: { plans: handle } }));
    const call = { trigger: 'request', request: new Request(`https://api.example${API_BASE}/apps/k/items`) } as const;
    expect(await ((await appServerCode(ok)(call, operations)) as Response).text()).toBe('');
    // @ts-expect-error 宣言の名前の処理がない
    const missing = typed(() => ({ routes: {}, deliveryRoutes: { plans: handle } }));
    const extra = typed(() => ({ routes: { list: handle, other: handle }, deliveryRoutes: { plans: handle } }));
    // @ts-expect-error 宣言のある経路の処理を持たない
    const absent = typed(() => ({ deliveryRoutes: { plans: handle } }));
    const surplus = typed(() => ({ routes: { list: handle }, deliveryRoutes: { plans: handle, more: handle } }));
    await expect(appServerCode(missing)(call, operations)).rejects.toMatchObject({ message: 'code_route_unhandled', target: 'list' });
    await expect(appServerCode(extra)(call, operations)).rejects.toMatchObject({ message: 'code_route_undeclared', target: 'other' });
    await expect(appServerCode(absent)(call, operations)).rejects.toMatchObject({ message: 'code_route_unhandled', target: 'list' });
    await expect(appServerCode(surplus)(call, operations)).rejects.toMatchObject({ message: 'code_delivery_route_undeclared', target: 'more' });
    const bare = defineApp({ key: 'k', name: 'k', settings: NO_SETTINGS, manifest: { manifest_version: 1, runtime: 'hosted', label: 'k' } });
    // @ts-expect-error 宣言のない経路の処理がある
    const bareServer: AppServer<unknown, Record<never, never>, typeof bare> = { app: bare, create: () => ({ routes: { list: handle } }) };
    await expect(appServerCode(bareServer)(call, operations)).rejects.toMatchObject({ message: 'code_route_undeclared', target: 'list' });
  });
});
