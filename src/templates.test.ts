import { describe, expect, it } from 'vitest';
import { packageConfirmPath, type ProjectTemplateDocument, resolvedSuites, resolvedTemplateCollection, templateAppOf, templateAppRefOf } from './templates.ts';

const CATALOG = [
  { id: 'a1', name: 'articles', publisher: 'tunasand' },
  { id: 'a2', name: 'talent-management', publisher: 'acme' },
];

const TEMPLATE: ProjectTemplateDocument = { id: '5f0f0c1e-4a52-4e0b-9c52-3a7f0b9d2a11', slug: 'agency', version: 1, name: '事務所', description: '事務所の構成', apps: { 'tunasand:articles': {}, 'acme:talent-management': {} } };

describe('テンプレートの文書の読み', () => {
  it('apps のキーは、発行者のスラッグと短い名前に分かれること', () => {
    expect(templateAppRefOf('tunasand:articles')).toEqual({ publisher: 'tunasand', name: 'articles' });
    expect(templateAppRefOf('acme:talent-management')).toEqual({ publisher: 'acme', name: 'talent-management' });
  });

  it('アプリは今の短い名前で引け、前の名前と発行者が違うキーでは引けないこと', () => {
    expect(templateAppOf('acme:talent-management', CATALOG)?.id).toBe('a2');
    expect(templateAppOf('acme:talents', CATALOG)).toBeNull();
    expect(templateAppOf('other:talent-management', CATALOG)).toBeNull();
    expect(templateAppOf('tunasand:articles', CATALOG)?.id).toBe('a1');
    expect(templateAppOf('tunasand:missing', CATALOG)).toBeNull();
  });

  it('表示の見出しの app:<キー> は入れたアプリの今の短い名前に解け、キーでない値はそのままであること', () => {
    expect(resolvedSuites(TEMPLATE, ['content', 'app:acme:talent-management', 'app:tunasand:articles', 'app:unknown'], CATALOG)).toEqual(['content', 'app:talent-management', 'app:articles', 'app:unknown']);
  });

  it('コレクションの参照の to は解けた分だけ置き換わり、解けない対象を返すこと', () => {
    const entry = { collection: { slug: 'notes', label: 'メモ', fields: [{ key: 'talent', type: 'reference', to: 'acme:talent-management:talent' }, { key: 'group', type: 'object', fields: [{ key: 'case', type: 'reference', to: 'tunasand:articles:post' }] }] } };
    const resolved = resolvedTemplateCollection(entry, (target) => (target === 'acme:talent-management:talent' ? 'collection-1' : null));
    expect(resolved.unresolved).toEqual(['tunasand:articles:post']);
    expect(resolved.collection).toMatchObject({ slug: 'notes', fields: [{ key: 'talent', to: 'collection-1' }, { key: 'group', fields: [{ key: 'case', to: 'tunasand:articles:post' }] }] });
  });

  it('確認の画面のパスはテンプレートの id を符号化して作ること', () => {
    expect(packageConfirmPath('5f0f0c1e-4a52-4e0b-9c52-3a7f0b9d2a11')).toBe('/settings/find-apps/5f0f0c1e-4a52-4e0b-9c52-3a7f0b9d2a11');
  });
});
