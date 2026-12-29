import { describe, expect, it } from 'vitest';
import { type AppManifest, manifestDocumentOf } from './manifest.ts';

const MANIFEST = {
  manifest_version: 1,
  label: '在庫',
  description: '在庫を数える',
  runtime: 'hosted',
  targets: { stock: '在庫' },
  en: { targets: { stock: 'Stock' } },
  permissions: [{ key: 'count', label: '数える', delegable: true }],
  ui: [
    { slot: 'nav', key: 'list', label: '一覧', path: '/list' },
    { slot: 'record', label: '詳細', path: '/detail' },
  ],
  settings: [{ key: 'limit', label: '上限', unit: '個', type: 'number' }],
  collections: [{ name: 'items', label: '品目', fields: [{ key: 'size', label: '大きさ', type: 'group', fields: [{ key: 'width', label: '幅', type: 'number' }] }] }],
} as unknown as AppManifest;

describe('manifestDocumentOf', () => {
  it('表示の文字列を塊jaへ移し、本体の項目からlabelを外すこと', () => {
    expect(manifestDocumentOf(MANIFEST)).toEqual({
      manifest_version: 1,
      runtime: 'hosted',
      permissions: [{ key: 'count', delegable: true }],
      ui: [
        { slot: 'nav', key: 'list', path: '/list' },
        { slot: 'record', path: '/detail' },
      ],
      settings: [{ key: 'limit', type: 'number' }],
      collections: [{ name: 'items', fields: [{ key: 'size', type: 'group', fields: [{ key: 'width', type: 'number' }] }] }],
      ja: {
        label: '在庫',
        description: '在庫を数える',
        targets: { stock: '在庫' },
        permissions: { count: '数える' },
        ui: { 'nav:list': '一覧' },
        settings: { limit: { label: '上限', unit: '個' } },
        collections: { items: { label: '品目', fields: { size: '大きさ', 'size.width': '幅' } } },
      },
      en: { targets: { stock: 'Stock' } },
    });
  });

  it('enに英語の文の表がなければ塊enを書かないこと', () => {
    expect(manifestDocumentOf({ manifest_version: 1, label: '在庫', runtime: 'hosted' } as unknown as AppManifest)).toEqual({ manifest_version: 1, runtime: 'hosted', ja: { label: '在庫' } });
  });
});
