import { describe, expect, it } from 'vitest';
import { capabilitiesOf, hasCapability, missingCapabilities } from './capabilities.ts';
import type { Collection } from './collection.ts';
import { ruleIssues } from './schema.ts';

const POST: Collection = { id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [{ key: 'title', label: '題', type: 'text' }] };

describe('コレクションの能力', () => {
  it('通常の種類のコレクションが表の能力とゴミ箱を常に持ち、公開の管理の宣言で publication を持つこと', () => {
    expect(capabilitiesOf(POST)).toEqual(['transactions', 'history', 'events', 'trash']);
    expect(capabilitiesOf({ ...POST, publication: true })).toEqual(['transactions', 'history', 'events', 'publication', 'trash']);
  });

  it('時系列と集計のコレクションはゴミ箱を持たないこと', () => {
    expect(hasCapability({ ...POST, kind: 'timeseries' }, 'trash')).toBe(false);
    expect(hasCapability({ ...POST, kind: 'aggregate' }, 'trash')).toBe(false);
  });

  it('公開の前の検査は publication に頼る: 公開の管理なしのコレクションでは保存の検査で拒む', () => {
    const checked = { ...POST, publish_checks: ['seo__title'] };
    expect(missingCapabilities({ collections: [checked] })).toMatchObject([{ capability: 'publication', declaration: 'publish_checks', collection: { id: POST.id } }]);
    expect(missingCapabilities({ collections: [{ ...checked, publication: true }] })).toEqual([]);
    expect(ruleIssues({ collections: [checked] }).map((i) => i.message)).toContainEqual(expect.stringContaining('publication'));
    expect(ruleIssues({ collections: [{ ...checked, publication: true }] })).toEqual([]);
  });
});
