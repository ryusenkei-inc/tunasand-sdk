import { describe, expect, it } from 'vitest';
import * as schemaModule from './index.ts';
import { strictSchema } from './test/strict.ts';

/* レコードのシステムの値の接頭辞_（設計のデータの「レコードの形とキー」）
   フィールドのキーは英小文字で始め、_で始まるキーだけを拒む。使えない名前の一覧を持たない */

const ID = '01900000-0000-7000-8000-000000000044';
const collection = (fields: unknown[], extra: Record<string, unknown> = {}) => ({ collections: [{ id: ID, slug: 'note', label: 'ノート', fields, ...extra }] });
const text = (key: string) => ({ key, label: key, type: 'text' });

describe('フィールドのキーの規則', () => {
  it('システムの値と同じ名前を、公開の管理があるコレクションのフィールドのキーに使えること', () => {
    const keys = ['id', 'slug', 'created_at', 'created_by', 'updated_at', 'uses', 'owned', 'status', 'published_at', 'visibility', 'version', 'review_note', 'assignee'];
    expect(strictSchema(collection(keys.map(text), { publication: true })).collections[0]!.fields.map((f) => f.key)).toEqual(keys);
  });

  it('論理の演算と同じ名前（or、and、not）を最上位のフィールドのキーに使えること', () => {
    expect(strictSchema(collection(['or', 'and', 'not'].map(text))).collections[0]!.fields).toHaveLength(3);
  });

  it('被参照の件数のキーにシステムの値と同じ名前を使えること', () => {
    const self = { key: 'parent', label: '親', type: 'reference', to: ID };
    expect(strictSchema(collection([self], { counts: [{ key: 'id', from: ID, field: 'parent' }] })).collections[0]!.counts).toHaveLength(1);
  });

  it('_で始まるフィールドのキーと被参照の件数のキーを拒否すること', () => {
    expect(() => strictSchema(collection([text('_status')]))).toThrow();
    expect(() => strictSchema(collection([{ key: 'box', label: '箱', type: 'object', fields: [text('_id')] }]))).toThrow();
    const self = { key: 'parent', label: '親', type: 'reference', to: ID };
    expect(() => strictSchema(collection([self], { counts: [{ key: '_children', from: ID, field: 'parent' }] }))).toThrow();
  });

  it('使えない名前の一覧 RESERVED_FIELD_KEYS を公開しないこと', () => {
    expect(Object.keys(schemaModule)).not.toContain('RESERVED_FIELD_KEYS');
  });
});

describe('ページの雛形のシステムの値', () => {
  it('雛形はスラッグを {_slug} で受け、{_id} を拒否すること', () => {
    expect(strictSchema(collection([text('title')], { pages: [{ path: '/notes/{_slug}' }] })).collections[0]!.pages).toHaveLength(1);
    expect(() => strictSchema(collection([text('title')], { pages: [{ path: '/notes/{_id}' }] }))).toThrow(/_id/);
  });

  it('雛形の {id} を、フィールドのキー id として受けること', () => {
    expect(strictSchema(collection([text('id')], { pages: [{ path: '/notes/{id}' }] })).collections[0]!.pages).toHaveLength(1);
  });
});
