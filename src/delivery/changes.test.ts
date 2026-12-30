import { describe, expect, it } from 'vitest';
import { createDeliveryClient, DeliveryError, type Delivery } from './client.ts';
import { readChanges, type ChangesPage } from './changes.ts';

describe('readChanges', () => {
  it('has_more がなくなるまで since を進めて読み、最後の next_cursor を返す', async () => {
    const pages: Record<string, ChangesPage> = {
      '': { data: [{ collection: { id: '01900000-0000-7000-8000-000000000057', slug: 'post' }, id: 'p1', slug: 'p1', change: 'upsert', event: 'snapshot', at: '2026-01-01T00:00:00.000Z' }], next_cursor: 'c1', has_more: true },
      c1: { data: [{ collection: { id: '01900000-0000-7000-8000-000000000057', slug: 'post' }, id: 'p2', slug: 'p2', change: 'delete', event: 'deleted', at: '2026-01-02T00:00:00.000Z' }], next_cursor: 'c2', has_more: false },
    };
    const calls: string[] = [];
    const delivery: Delivery = async (path) => {
      calls.push(path);
      return Response.json(pages[new URL(path, 'http://x').searchParams.get('since') ?? '']);
    };
    const seen: string[] = [];
    const next = await readChanges(createDeliveryClient(delivery), null, (p) => void seen.push(...p.data.map((c) => `${c.id}:${c.change}`)), { limit: 50 });
    expect(next).toBe('c2');
    expect(seen).toEqual(['p1:upsert', 'p2:delete']);
    expect(calls).toEqual(['/changes?limit=50', '/changes?since=c1&limit=50']);
  });

  it('古い cursor は DeliveryError の410', async () => {
    const delivery: Delivery = async () => Response.json({ code: 'cursor_expired' }, { status: 410 });
    await expect(readChanges(createDeliveryClient(delivery), 'old', () => {})).rejects.toMatchObject({ status: 410 } satisfies Partial<DeliveryError>);
  });
});
