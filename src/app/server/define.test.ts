import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import { type AppDeliveryRouteDeclaration, type AppRouteDeclaration, defineApp, DELEGABLE, NO_SETTINGS, PERSON } from '../server.ts';
import { aggregateScheduleNameOf } from './define.ts';

const MANIFEST = { manifest_version: 1, runtime: 'hosted', label: 'k' } as const;
const define = (input: Omit<Parameters<typeof defineApp>[0], 'key' | 'name' | 'settings' | 'manifest'> & { manifest?: Partial<Parameters<typeof defineApp>[0]['manifest']> } = {}) =>
  defineApp({ key: 'k', name: 'k', settings: NO_SETTINGS, ...input, manifest: { ...MANIFEST, ...input.manifest } });

describe('アプリの定義', () => {
  test('宣言のない定義のマニフェストは、書いたマニフェストのままであること', () => {
    expect(define().manifest).toEqual(MANIFEST);
  });

  test('経路の宣言をマニフェストの routes に宣言の並びで載せ、名前は載せず、資格、入力、本文を省ける宣言を線の形にすること', () => {
    const routes = {
      a: { method: 'GET', path: '/a', credentials: PERSON, area: 'project', summary: 's', response: { status: 200 } },
      b: { method: 'POST', path: '/b', credentials: DELEGABLE, effect: { external: [] }, summary: 's', response: { status: 200 } },
      c: { method: 'POST', path: '/c', credentials: PERSON, effect: { external: [] }, summary: 's', request: { query: z.object({ dry: z.boolean().optional() }), body: { type: 'object', properties: { n: { type: 'integer' } } } }, response: { status: 200 } },
      d: { method: 'POST', path: '/d', credentials: PERSON, effect: { external: [] }, summary: 's', request: { body: z.object({ n: z.int() }).optional() }, response: { status: 200 } },
      e: { method: 'POST', path: '/e', credentials: PERSON, effect: { external: [] }, summary: 's', request: { body: { type: 'object' }, bodyOptional: true }, response: { status: 200 } },
    } as const satisfies Readonly<Record<string, AppRouteDeclaration>>;
    expect(define({ routes }).manifest.routes).toEqual([
      { method: 'GET', path: '/a', credentials: 'person', area: 'project', summary: 's' },
      { method: 'POST', path: '/b', credentials: 'delegable', effect: { external: [] }, summary: 's' },
      { method: 'POST', path: '/c', credentials: 'person', effect: { external: [] }, summary: 's', request: { query: { type: 'object', properties: { dry: { type: 'boolean' } } }, body: { type: 'object', properties: { n: { type: 'integer' } } } } },
      { method: 'POST', path: '/d', credentials: 'person', effect: { external: [] }, summary: 's', request: { body: { type: 'object', properties: { n: { type: 'integer', minimum: -9007199254740991, maximum: 9007199254740991 } }, required: ['n'] }, body_optional: true } },
      { method: 'POST', path: '/e', credentials: 'person', effect: { external: [] }, summary: 's', request: { body: { type: 'object' }, body_optional: true } },
    ]);
  });

  test('公開の API の経路の宣言をマニフェストの delivery_routes に載せ、callers の既定は API の鍵とインストールであること', () => {
    const deliveryRoutes = {
      plans: { method: 'GET', path: '/plans', callers: ['end_user', 'anonymous'], summary: 's', response: { status: 200 } },
      notes: { method: 'POST', path: '/notes', summary: 's', response: { status: 200 } },
      seen: { method: 'GET', path: '/seen', summary: 's', response: { status: 200 }, reach: 'visible' },
    } as const satisfies Readonly<Record<string, AppDeliveryRouteDeclaration>>;
    expect(define({ deliveryRoutes }).manifest.delivery_routes).toEqual([
      { method: 'GET', path: '/plans', callers: ['end_user', 'anonymous'] },
      { method: 'POST', path: '/notes', callers: ['api_key', 'installation'] },
      { method: 'GET', path: '/seen', callers: ['api_key', 'installation'], reach: 'visible' },
    ]);
  });

  test('list_values の key と route の指標の経路を、人のログインと代理にも開く GET の行にして宣言の後に足すこと', () => {
    const indicators = { visits: { label: 'v', unit: 'count', better: 'up', source: { kind: 'route', route: '/indicators/visits', over: 'sum' } }, drafts: { label: 'd', unit: 'count', better: 'down', source: { kind: 'records', collection: 'post', at: 'created', measure: 'count' } } } as const;
    const routes = { a: { method: 'GET', path: '/a', credentials: PERSON, summary: 's', response: { status: 200 } } } as const satisfies Readonly<Record<string, AppRouteDeclaration>>;
    const manifest = define({ routes, manifest: { list_values: [{ key: 'mark', route: '/list-values/mark' }], indicators } }).manifest;
    expect(manifest.routes).toEqual([
      { method: 'GET', path: '/a', credentials: 'person', summary: 's' },
      { method: 'GET', path: '/list-values/mark', credentials: 'person', summary: 'Values of mark for listed records.' },
      { method: 'GET', path: '/indicators/visits', credentials: 'delegable', summary: 'Value of the indicator visits for each range.' },
    ]);
    expect(manifest.list_values).toEqual([{ key: 'mark', route: '/list-values/mark' }]);
  });

  test('集計のコレクションごとに間隔 frequent の schedules aggregate-<名前> を、書いた schedules の後に足すこと', () => {
    const collections = [{ name: 'daily_views', label: 'd', kind: 'aggregate', fields: [] }, { name: 'post', label: 'p', fields: [] }] as const;
    expect(define({ manifest: { collections, schedules: [{ name: 'k-daily', every: 'daily' }] } }).manifest.schedules).toEqual([{ name: 'k-daily', every: 'daily' }, { name: aggregateScheduleNameOf('daily_views'), every: 'frequent' }]);
    expect(define({ manifest: { collections } }).manifest.schedules).toEqual([{ name: 'aggregate-daily_views', every: 'frequent' }]);
  });

  test('checks、event_preview、publish_checks は書いたとおりに残し、routes と deliveryRoutes を定義に持つこと', () => {
    const routes = { a: { method: 'GET', path: '/a', credentials: PERSON, summary: 's', response: { status: 200 } } } as const satisfies Readonly<Record<string, AppRouteDeclaration>>;
    const manifest = { checks: [{ collection: 'post', hook: 'publish_check', on_error: 'block' }], event_preview: true, publish_checks: ['k.meta'] } as const;
    const app = define({ routes, manifest });
    expect(app.manifest).toMatchObject(manifest);
    expect([app.routes, app.deliveryRoutes]).toEqual([routes, {}]);
  });
});
