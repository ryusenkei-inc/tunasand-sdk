import appDocument from '@tunasand/spec/openapi/app.json' with { type: 'json' };
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { AppEvent, AppHeldEvent } from './declarations.ts';
import { HELD_EVENT_DATA, HELD_EVENT_SCHEMAS, heldEventOf } from './heldEvent.ts';
import type { ActivityEventData, LabelEventData } from './types.ts';

const occurred: AppEvent<'activity.occurred'> = {
  id: 'e1',
  seq: 1,
  type: 'activity.occurred',
  source: 'tunasand',
  time: '2027-01-01T00:00:00Z',
  subject: { kind: 'record', collection: 'c1', id: 'r1' },
  end_user: { id: 'u1' },
  data: { activity: 'a1', times: [] },
  correlationid: 'e1',
  depth: 0,
};

describe('照らすイベント', () => {
  it('受けたイベントと、その JSON を読み直した値を照らすイベントとして読むこと', () => {
    expect(heldEventOf(occurred)).toBe(occurred);
    const stored = JSON.parse(JSON.stringify({ type: occurred.type, subject: occurred.subject, end_user: occurred.end_user, data: occurred.data }));
    expect(heldEventOf(stored)).toEqual(stored);
    expect(heldEventOf({ type: 'end_user.created', subject: { kind: 'end_user', id: 'u1' }, end_user: { id: 'u1' }, data: {} })).not.toBeNull();
  });

  it('種類の data の形に合わない値と、ない種類を null にすること', () => {
    expect(heldEventOf({ ...occurred, data: { activity: 'a1' } })).toBeNull();
    expect(heldEventOf({ ...occurred, type: 'label.attached' })).toBeNull();
    expect(heldEventOf({ ...occurred, type: 'unknown.happened' })).toBeNull();
    expect(heldEventOf({ type: 'end_user.created', subject: null, end_user: null, data: { note: 'x' } })).toBeNull();
    expect(heldEventOf(null)).toBeNull();
  });

  it('照らすイベントは種類ごとに data の形が分かれ、複数の種類のイベントを受けること', () => {
    expectTypeOf<Extract<AppHeldEvent, { type: 'activity.occurred' }>['data']>().toEqualTypeOf<ActivityEventData>();
    expectTypeOf<Extract<AppHeldEvent, { type: 'label.attached' }>['data']>().toEqualTypeOf<LabelEventData>();
    expectTypeOf<AppEvent<'activity.occurred' | 'label.attached'>>().toExtend<AppHeldEvent>();
  });

  it('検査の部品が文書の種類ごとの data の部品の参照の閉包と同じであること', () => {
    const schemas: Readonly<Record<string, unknown>> = appDocument.components.schemas;
    const names = new Set<string>();
    const visit = (name: string): void => {
      if (names.has(name)) return;
      names.add(name);
      for (const [, ref] of JSON.stringify(schemas[name]).matchAll(/"#\/components\/schemas\/([^"]+)"/g)) visit(ref!);
    };
    ['EventSubject', 'EventEndUser', ...[...JSON.stringify(HELD_EVENT_DATA).matchAll(/"#\/components\/schemas\/([^"]+)"/g)].map(([, name]) => name!)].forEach(visit);
    expect(Object.keys(HELD_EVENT_SCHEMAS).sort()).toEqual([...names].sort());
  });
});
