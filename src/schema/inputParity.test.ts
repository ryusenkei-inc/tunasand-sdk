import { describe, expect, it } from 'vitest';
import { fieldZod, jsonSchemaOf } from './input.ts';
import type { FieldDef } from './collection.ts';

/* MCP のツールの入力の JSON Schema（jsonSchemaOf）と、API の保存の検査（fieldZod）の一致
   JSON Schema の形（オブジェクトのキー、必須、配列、選択肢）だけから値を作り、API の検査が通すことを確かめる
   文字列の中身の形式（電話番号、日時など）は説明で伝えるので、項目の種類ごとの見本を使う */

type Schema = Readonly<{ type?: string; properties?: Record<string, Schema>; required?: readonly string[]; items?: Schema; enum?: readonly string[] }>;

const STRING_SAMPLES: Partial<Record<FieldDef['type'], string>> = {
  email: 'a@example.com',
  phone: '+81312345678',
  url: 'https://example.com/',
  date: '2026-01-01',
  datetime: '2026-01-01T00:00:00Z',
  decimal: '1.5',
  reference: '01900000-0000-7000-8000-000000000001',
  end_user: '01900000-0000-7000-8000-000000000002',
};

/** JSON Schema の形に従う値（文字列は項目の種類の見本、子の項目は fields から引く） */
function sampleOf(schema: Schema, field: FieldDef): unknown {
  if (schema.enum) return schema.enum[0];
  switch (schema.type) {
    case 'object': {
      const children = field.type === 'object' ? field.fields : [];
      return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([key, child]) => [key, sampleOf(child, children.find((c) => c.key === key) ?? field)]));
    }
    case 'array':
      return [sampleOf(schema.items!, field)];
    case 'number':
      return 1;
    case 'boolean':
      return true;
    default:
      return STRING_SAMPLES[field.type] ?? 'x';
  }
}

const OPTIONS = [{ value: 'a', label: 'A' }];
const FIELDS: readonly FieldDef[] = [
  { key: 'text', label: '文', type: 'text', required: 'save' },
  { key: 'long', label: '長文', type: 'long_text' },
  { key: 'number', label: '数', type: 'number' },
  { key: 'decimal', label: '小数', type: 'decimal' },
  { key: 'boolean', label: '真偽', type: 'boolean' },
  { key: 'email', label: 'メール', type: 'email' },
  { key: 'phone', label: '電話', type: 'phone' },
  { key: 'url', label: 'URL', type: 'url' },
  { key: 'date', label: '日', type: 'date' },
  { key: 'datetime', label: '日時', type: 'datetime' },
  { key: 'select', label: '選択', type: 'select', options: OPTIONS },
  { key: 'tags', label: '複数の選択', type: 'select', multiple: true, options: OPTIONS },
  { key: 'reference', label: '参照', type: 'reference', to: '01900000-0000-7000-8000-000000000003' },
  { key: 'image', label: '画像', type: 'file', accept: 'image' },
  { key: 'gallery', label: '画像の複数', type: 'file', accept: 'image', multiple: true },
  { key: 'group', label: 'まとまり', type: 'object', fields: [{ key: 'name', label: '名前', type: 'text', required: 'save' }, { key: 'photo', label: '写真', type: 'file', accept: 'image' }] },
  { key: 'list', label: '一覧', type: 'object', multiple: true, fields: [{ key: 'title', label: '題名', type: 'text', required: 'save' }, { key: 'url', label: 'URL', type: 'url' }] },
] as FieldDef[];

describe('MCP の入力の JSON Schema と API の検査の一致', () => {
  it.each(FIELDS.map((f) => [f.type + (('multiple' in f && f.multiple) ? '[]' : ''), f] as const))('%s: JSON Schema の形の値を API が通す', (_, field) => {
    const value = sampleOf(jsonSchemaOf(field) as Schema, field);
    const result = fieldZod(field, 'save').safeParse(value);
    expect(result.success ? [] : result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`), JSON.stringify(value)).toEqual([]);
  });
});
