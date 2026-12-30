import { ja } from './test/strict.ts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { fieldZod, jsonSchemaOf, zodOf } from './input.ts';
import type { FieldDef } from './collection.ts';

const messagesOf = (schema: z.ZodType, value: unknown) => {
  const r = schema.safeParse(value);
  return r.success ? [] : r.error.issues.map((i) => ja(i.message));
};

const title: FieldDef = { key: 'title', label: '題', type: 'text', required: 'save', max_length: 5 };
const theme: FieldDef = { key: 'theme', label: 'テーマ', type: 'text', required: 'submit' };
const lead: FieldDef = { key: 'lead', label: 'リード', type: 'long_text', max_length: 3 };
const tone: FieldDef = { key: 'tone', label: '調子', type: 'select', options: [{ value: 'calm', label: '穏やか' }, { value: 'loud', label: '騒がしい' }] };
const tags: FieldDef = { key: 'tags', label: 'タグ', type: 'select', multiple: true, required: 'save', options: [{ value: 'a', label: 'A' }] };

describe('fieldZod', () => {
  it('金額: 額と通貨の組を余分なキーのない形にそろえ、形の誤り、一覧にない通貨、許さない負の値を拒むこと', () => {
    const price = fieldZod({ key: 'price', label: '価格', type: 'money', required: 'save' }, 'save');
    expect(price.parse({ currency: 'jpy', amount: 9800, note: 'x' })).toEqual({ amount: 9800, currency: 'jpy' });
    expect(messagesOf(price, '9800')).toEqual(['価格は通貨の最小の単位の整数の額 amount と、使える通貨 currency の組']);
    expect(messagesOf(price, { amount: 98.5, currency: 'jpy' })).toHaveLength(1);
    expect(messagesOf(price, { amount: 100, currency: 'eur' })).toHaveLength(1);
    expect(messagesOf(price, { amount: -1, currency: 'jpy' })).toEqual(['価格は0以上の額']);
    expect(messagesOf(price, undefined)).toEqual(['価格が未入力']);
    const refund = fieldZod({ key: 'refund', label: '返金', type: 'money', signed: true }, 'save');
    expect(refund.parse({ amount: -100, currency: 'usd' })).toEqual({ amount: -100, currency: 'usd' });
    expect(refund.parse(null)).toBeNull();
  });

  it('必須でない金額の項目は、レコードの値にキーがなくても保存の形を通ること', () => {
    const fields: FieldDef[] = [{ key: 'total', label: '合計', type: 'money', required: 'save' }, { key: 'subtotal', label: '小計', type: 'money' }];
    expect(zodOf(fields, 'save').parse({ total: { amount: 100, currency: 'jpy' } })).toEqual({ total: { amount: 100, currency: 'jpy' } });
  });

  it('連絡先: メールアドレスは小文字に、電話番号は E.164 に、URL は scheme を検査、空は値なし', () => {
    const email = fieldZod({ key: 'mail', label: 'メール', type: 'email' }, 'save');
    expect(email.parse(' A@Example.COM ')).toBe('a@example.com');
    expect(messagesOf(email, 'a@b')).toEqual(['メールはメールアドレス']);
    const phone = fieldZod({ key: 'tel', label: '電話', type: 'phone', required: 'save' }, 'save');
    expect(phone.parse('090-1234-5678')).toBe('+819012345678');
    expect(messagesOf(phone, '090-abcd')).toEqual(['電話は電話番号']);
    expect(messagesOf(phone, ' ')).toEqual(['電話が未入力']);
    const url = fieldZod({ key: 'sns', label: 'リンク', type: 'url', schemes: ['https'] }, 'save');
    expect(url.parse('https://instagram.com/x')).toBe('https://instagram.com/x');
    expect(messagesOf(url, 'http://instagram.com/x')).toEqual(['リンクは URL']);
    expect(url.parse(undefined)).toBeUndefined();
  });

  it('必須の文字: 前後の空白を除いて空なら未入力、字数の上限', () => {
    const s = fieldZod(title, 'save');
    expect(s.parse(' 題名 ')).toBe('題名');
    expect(messagesOf(s, '  ')).toEqual(['題が未入力']);
    expect(messagesOf(s, undefined)).toEqual(['題が未入力']);
    expect(messagesOf(s, '123456')).toEqual(['題は5字まで']);
  });

  it('任意の文字: 省略は既定の空、値はそのまま、字数の上限', () => {
    const s = fieldZod(lead, 'save');
    expect(s.parse(undefined)).toBe('');
    expect(s.parse(' a ')).toBe(' a ');
    expect(messagesOf(s, '1234')).toEqual(['リードは3字まで']);
    expect(s.safeParse(null).success).toBe(false);
  });

  it('提出の必須: 保存では任意、提出で未入力', () => {
    expect(fieldZod(theme, 'save').parse(undefined)).toBe('');
    expect(messagesOf(fieldZod(theme, 'submit'), ' ')).toEqual(['テーマが未入力']);
  });

  it('数値・真偽', () => {
    const count: FieldDef = { key: 'count', label: '件数', type: 'number', required: 'save' };
    expect(fieldZod(count, 'save').parse(3)).toBe(3);
    expect(messagesOf(fieldZod(count, 'save'), undefined)).toEqual(['件数が未入力']);
    expect(messagesOf(fieldZod(count, 'save'), '3')).toEqual(['件数は数値']);
    expect(fieldZod({ ...count, required: false }, 'save').parse(null)).toBeNull();
    const flag: FieldDef = { key: 'flag', label: '公開', type: 'boolean' };
    expect(fieldZod(flag, 'save').parse(undefined)).toBe(false);
    expect(messagesOf(fieldZod({ ...flag, required: 'save' }, 'save'), undefined)).toEqual(['公開が未入力']);
  });

  it('日付は YYYY-MM-DD、任意は空・null を受け付け', () => {
    const day: FieldDef = { key: 'day', label: '開始日', type: 'date' };
    const s = fieldZod(day, 'save');
    expect(s.parse('2026-01-02')).toBe('2026-01-02');
    expect(s.parse('')).toBe('');
    expect(s.parse(null)).toBeNull();
    expect(messagesOf(s, '2026/01/02')).toContain('開始日は日付（YYYY-MM-DD）');
    expect(messagesOf(fieldZod({ ...day, required: 'save' }, 'save'), undefined)).toEqual(['開始日が未入力']);
  });

  it('暦にない日付（2026-13-45、2026-02-30、2025-02-29）は日付のフィールドの値の誤りになること', () => {
    const s = fieldZod({ key: 'day', label: '開始日', type: 'date' }, 'save');
    for (const v of ['2026-13-45', '2026-02-30', '2025-02-29']) expect(messagesOf(s, v)).toContain('開始日は日付（YYYY-MM-DD）');
    expect(messagesOf(fieldZod({ key: 'at', label: '公開日時', type: 'datetime' }, 'save'), '2026-02-30T10:00:00Z').length).toBeGreaterThan(0);
  });

  it('うるう年の2024-02-29は保存できること', () => {
    expect(fieldZod({ key: 'day', label: '開始日', type: 'date' }, 'save').parse('2024-02-29')).toBe('2024-02-29');
  });

  it('日時は時差つきの文字列を UTC の時点の形に直し、時差のない値を拒否すること', () => {
    const at: FieldDef = { key: 'at', label: '公開日時', type: 'datetime' };
    expect(fieldZod(at, 'save').parse('2026-01-02T12:04:05+09:00')).toBe('2026-01-02T03:04:05.000Z');
    expect(fieldZod(at, 'save').safeParse('2026-01-02T03:04:05').success).toBe(false);
    expect(fieldZod(at, 'save').parse(null)).toBeNull();
    expect(messagesOf(fieldZod({ ...at, required: 'save' }, 'save'), '')).toEqual(['公開日時が未入力']);
  });

  it('選択肢: 選択肢の値だけ、複数は配列', () => {
    const s = fieldZod(tone, 'save');
    expect(s.parse('calm')).toBe('calm');
    expect(s.parse('')).toBe('');
    expect(messagesOf(s, 'quiet')).toContain('調子の選択肢にない値');
    expect(messagesOf(fieldZod({ ...tone, required: 'save' }, 'save'), undefined)).toEqual(['調子が未入力']);
    const many = fieldZod(tags, 'save');
    expect(many.parse(['a'])).toEqual(['a']);
    expect(messagesOf(many, [])).toEqual(['タグが未入力']);
    expect(many.safeParse(['b']).success).toBe(false);
    expect(fieldZod({ ...tags, required: false }, 'save').parse(undefined)).toEqual([]);
  });

  it('参照は ID の文字列、複数は配列', () => {
    const one: FieldDef = { key: 'source', label: '取得元', type: 'reference', to: '01900000-0000-7000-8000-000000000007', required: 'save' };
    expect(messagesOf(fieldZod(one, 'save'), '')).toEqual(['取得元が未入力']);
    expect(fieldZod({ ...one, required: false }, 'save').parse(null)).toBeNull();
    const many: FieldDef = { key: 'writers', label: 'ライター', type: 'reference', to: '01900000-0000-7000-8000-000000000005', multiple: true };
    expect(fieldZod(many, 'save').parse(undefined)).toEqual([]);
    expect(fieldZod(many, 'save').safeParse(['']).success).toBe(false);
  });

  it('ファイルは実体の参照 { id }、余分な値は除去', () => {
    const image: FieldDef = { key: 'image', label: '画像', type: 'file', accept: ['image'] };
    expect(fieldZod(image, 'save').parse({ id: 'a1', extra: 1 })).toEqual({ id: 'a1' });
    expect(fieldZod(image, 'save').parse(null)).toBeNull();
    expect(fieldZod(image, 'save').safeParse({ id: '' }).success).toBe(false);
    expect(fieldZod({ ...image, multiple: true }, 'save').parse([{ id: 'a' }, { id: 'b' }])).toEqual([{ id: 'a' }, { id: 'b' }]);
  });

  it('まとまりは中の項目の object、複数は配列', () => {
    const links: FieldDef = { key: 'links', label: 'リンク', type: 'object', multiple: true, fields: [tone, { key: 'href', label: 'URL', type: 'text', required: 'save' }] };
    const s = fieldZod(links, 'save');
    expect(s.parse([{ tone: 'calm', href: 'https://x' }])).toEqual([{ tone: 'calm', href: 'https://x' }]);
    expect(messagesOf(s, [{ tone: 'calm' }])).toEqual(['URLが未入力']);
    expect(s.parse(undefined)).toEqual([]);
    const one = fieldZod({ ...links, multiple: false, required: 'save' }, 'save');
    expect(messagesOf(one, undefined)).toEqual(['リンクが未入力']);
  });

  it('本文: 標準のブロックを項目の本文の設定で検査', () => {
    const body: FieldDef = { key: 'body', label: '本文', type: 'rich_text', profile: { headings: [2], marks: [], components: [] } };
    expect(fieldZod(body, 'save').parse(undefined)).toEqual([]);
    expect(fieldZod(body, 'save').parse([{ type: 'paragraph', content: ['a'] }])).toEqual([{ type: 'paragraph', content: ['a'] }]);
    expect(fieldZod(body, 'save').safeParse([{ any: 1 }]).success).toBe(false);
    expect(fieldZod(body, 'save').safeParse([{ type: 'heading', level: 3, content: ['見出し'] }]).success).toBe(false);
    expect(messagesOf(fieldZod({ ...body, required: 'submit' }, 'submit'), [])).toEqual(['本文が未入力']);
  });
});

describe('zodOf', () => {
  it('項目ごとの検査の object（保存では提出の必須を問わない）', () => {
    const s = zodOf([title, theme, lead], 'save');
    expect(s.parse({ title: '題' })).toEqual({ title: '題', theme: '', lead: '' });
    expect(zodOf([title, theme], 'submit').safeParse({ title: '題' }).success).toBe(false);
  });
});

describe('条件 when のある項目', () => {
  const announced = { key: 'announced', label: '告知日', type: 'date', required: 'save', when: { key: 'kind', in: ['event'] } } as const;

  it('zod では任意（必須は checkFields が検査）', () => {
    expect(fieldZod(announced, 'save').safeParse(undefined).success).toBe(true);
  });

  it('MCP の説明に条件、まとまりの必須に含めない', () => {
    expect(jsonSchemaOf(announced)).toMatchObject({ description: '告知日 (when kind is event)' });
    expect(jsonSchemaOf({ key: 'g', label: 'まとまり', type: 'object', fields: [announced] })).toMatchObject({ required: [] });
  });
});

describe('jsonSchemaOf', () => {
  it('文字: 説明に表示名・説明・必須の時点、字数の上限', () => {
    expect(jsonSchemaOf(title)).toEqual({ type: 'string', maxLength: 5, description: '題' });
    expect(jsonSchemaOf({ ...lead, description: '1文' })).toEqual({ type: 'string', maxLength: 3, description: 'リード: 1文 (optional)' });
    expect(jsonSchemaOf(theme)).toEqual({ type: 'string', description: 'テーマ (required on submit)' });
  });

  it('数値・真偽・日付・日時', () => {
    expect(jsonSchemaOf({ key: 'n', label: '件数', type: 'number' })).toEqual({ type: 'number', description: '件数 (optional)' });
    expect(jsonSchemaOf({ key: 'b', label: '公開', type: 'boolean' })).toEqual({ type: 'boolean', description: '公開 (optional)' });
    expect(jsonSchemaOf({ key: 'd', label: '日', type: 'date', required: 'save' })).toEqual({ type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: '日' });
    expect(jsonSchemaOf({ key: 't', label: '日時', type: 'datetime', required: 'save' })).toEqual({ type: 'string', description: '日時' });
  });

  it('選択肢は enum、複数と参照は配列、参照は ID', () => {
    expect(jsonSchemaOf(tone)).toEqual({ type: 'string', enum: ['calm', 'loud'], description: '調子 (optional)' });
    expect(jsonSchemaOf(tags)).toEqual({ type: 'array', items: { type: 'string', enum: ['a'] }, description: 'タグ' });
    expect(jsonSchemaOf({ key: 'w', label: 'ライター', type: 'reference', to: '01900000-0000-7000-8000-000000000005', multiple: true })).toEqual({ type: 'array', items: { type: 'string' }, description: 'ライター (ID) (optional)' });
    expect(jsonSchemaOf({ key: 'c', label: '企画', type: 'reference', to: '01900000-0000-7000-8000-000000000002' })).toEqual({ type: 'string', description: '企画 (ID) (optional)' });
  });

  it('チャネルとアカウントは ID の文字で、説明に指す先と、チャネルの種類と能力を添えること', () => {
    expect(jsonSchemaOf({ key: 'ch', label: 'チャネル', type: 'channel', kind: 'line', required: 'save' })).toEqual({ type: 'string', description: 'チャネル (channel ID of kind line)' });
    expect(jsonSchemaOf({ key: 'cal', label: 'カレンダー', type: 'channel', capability: 'calendar', multiple: true })).toEqual({ type: 'array', items: { type: 'string' }, description: 'カレンダー (channel ID with capability calendar) (optional)' });
    expect(jsonSchemaOf({ key: 'a', label: '担当', type: 'account' })).toEqual({ type: 'string', description: '担当 (account ID) (optional)' });
  });

  it('チャネルとアカウントの複数の値は、空でない ID の文字の配列を受けること', () => {
    const many = fieldZod({ key: 'cal', label: 'カレンダー', type: 'channel', multiple: true }, 'save');
    expect(many.safeParse(['a', 'b']).success).toBe(true);
    expect(many.safeParse(['']).success).toBe(false);
    expect(fieldZod({ key: 'a', label: '担当', type: 'account' }, 'save').safeParse(null).success).toBe(true);
  });

  it('ファイル・まとまり・本文', () => {
    expect(jsonSchemaOf({ key: 'i', label: '画像', type: 'file' })).toMatchObject({ type: 'object', required: ['id'], description: '画像 (optional)' });
    const group = jsonSchemaOf({ key: 'g', label: 'リンク', type: 'object', multiple: true, fields: [tone, { key: 'href', label: 'URL', type: 'text', required: 'save' }] });
    expect(group).toEqual({
      type: 'array',
      description: 'リンク (optional)',
      items: { type: 'object', properties: { tone: jsonSchemaOf(tone), href: { type: 'string', description: 'URL' } }, required: ['href'], additionalProperties: false },
    });
    expect(jsonSchemaOf({ key: 'body', label: '本文', type: 'rich_text', profile: { headings: [], marks: [], components: [] } })).toEqual({ type: 'array', items: { type: 'object' }, description: '本文 (optional)' });
  });
});
