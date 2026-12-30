import { problemText } from '@tunasand/foundation/i18n';
import { ja } from './test/strict.ts';
import { describe, expect, it } from 'vitest';
import { diffSchema, needsApproval } from './changes.ts';
import { FILES_COLLECTION } from './filesCollection.ts';
import type { CollectionSchema, Collection, FieldDef } from './collection.ts';

const ARTICLE: Collection = { id: '01900000-0000-7000-8000-000000000001', slug: 'article', label: '記事', publication: true, fields: [{ key: 'title', label: 'タイトル', type: 'text' }, { key: 'theme', label: 'テーマ', type: 'text' }] };
const TOOL: Collection = { id: '01900000-0000-7000-8000-000000000003', slug: 'tool', label: 'ツール', fields: [{ key: 'name', label: '名前', type: 'text' }] };
const TOPIC: Collection = {
  id: '01900000-0000-7000-8000-000000000080', slug: 'topic',
  label: 'トピック',
  fields: [
    { key: 'label', label: '名前', type: 'text', required: 'save' },
    { key: 'tone', label: '調子', type: 'select', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
  ],
};
const BASE: CollectionSchema = { collections: [ARTICLE, TOOL, TOPIC] };
const OPTIONS = {};

const jaChange = (c: Readonly<{ code: string; params?: Readonly<Record<string, string | number>> }>) => ja(problemText({ code: c.code, params: c.params ?? {} }));

const kinds = (next: CollectionSchema) => diffSchema(BASE, next, OPTIONS).map((c) => [c.kind, c.level, c.path ?? c.collection]);
const withTopic = (topic: Partial<Collection>) => ({ collections: [ARTICLE, TOOL, { ...TOPIC, ...topic }] });

describe('diffSchema', () => {
  it('個人の情報の分類を弱める差と、コレクションが人に結び付かなくなる差は確認（宣言のない項目は種類の既定と比べる）', () => {
    const memo = (pii?: Collection['fields'][number]['pii']) => ({ id: '01900000-0000-7000-8000-000000000044', slug: 'note', label: 'メモ', fields: [{ key: 'memo', label: 'メモ', type: 'text' as const, ...(pii && { pii }) }] }) as Collection;
    const narrowed = (prev: Collection, next: Collection) => diffSchema({ collections: [prev] }, { collections: [next] }).filter((c) => c.kind === 'pii-narrowed').map((c) => [c.level, c.path]);
    expect(narrowed(memo('sensitive'), memo('freetext'))).toEqual([['confirm', 'memo']]);
    expect(narrowed(memo(), memo('none'))).toEqual([['confirm', 'memo']]);
    expect(narrowed(memo('none'), memo())).toEqual([]);
    expect(narrowed(memo(), memo('sensitive'))).toEqual([]);
    expect(narrowed({ ...memo(), private: true }, memo())).toEqual([['confirm', 'private']]);
  });

  it('最上位の項目は内部の id で対応する（key の変更は確認、同じ key で id が違えば削除と追加）', () => {
    const A = '01900000-0000-7000-8000-0000000000a1';
    const B = '01900000-0000-7000-8000-0000000000b1';
    const tool = (key: string, id: string): CollectionSchema => ({ collections: [{ ...TOOL, fields: [{ id, key, label: '名前', type: 'text' }] }] });
    const of = (prev: CollectionSchema, next: CollectionSchema) => diffSchema(prev, next).map((c) => [c.kind, c.level, c.path]);
    expect(of(tool('name', A), tool('title', A))).toEqual([['field-key-changed', 'confirm', 'title']]);
    expect(of(tool('name', A), tool('name', B))).toEqual([['field-removed', 'confirm', 'name'], ['field-added', 'safe', 'name']]);
    expect(jaChange(diffSchema(tool('name', A), tool('title', A))[0]!)).toBe('フィールド「名前」のフィールド ID を name から title に変更（配信の応答の key が変更される）');
  });

  it('変更なしは差分なし', () => {
    expect(diffSchema(BASE, BASE, OPTIONS)).toEqual([]);
  });

  it('項目の追加・表示名・選択肢の追加はそのまま反映', () => {
    const fields = [{ ...TOPIC.fields[0]!, label: '表示名' }, { ...TOPIC.fields[1]!, options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }] }, { key: 'note', label: 'メモ', type: 'long_text' }] as Collection['fields'];
    expect(kinds(withTopic({ fields }))).toEqual([
      ['field-changed', 'safe', 'label'],
      ['option-added', 'safe', 'tone'],
      ['field-added', 'safe', 'note'],
    ]);
  });

  it('必須にする・選択肢の削除・項目の削除は確認', () => {
    const fields = [TOPIC.fields[0]!, { ...TOPIC.fields[1]!, required: 'save', options: [{ value: 'a', label: 'A' }] }] as Collection['fields'];
    expect(kinds(withTopic({ fields }))).toEqual([
      ['required-added', 'confirm', 'tone'],
      ['option-removed', 'confirm', 'tone'],
    ]);
    expect(kinds(withTopic({ fields: [TOPIC.fields[0]!] }))).toEqual([['field-removed', 'confirm', 'tone']]);
  });

  it('互換のない種類の変更は禁止、テキスト → テキストエリアと単一 → 複数は可', () => {
    expect(kinds(withTopic({ fields: [{ key: 'label', label: '名前', type: 'number' }, TOPIC.fields[1]!] }))[0]).toEqual(['field-type-changed', 'forbidden', 'label']);
    expect(kinds(withTopic({ fields: [{ key: 'label', label: '名前', type: 'long_text', required: 'save', multiple: true }, TOPIC.fields[1]!] }))).toEqual([['field-changed', 'safe', 'label']]);
  });

  it('十進数から金額への変更は、まとまりの中を含めて確認の変更であること', () => {
    const lines = (type: object) => ({ key: 'lines', label: '明細', type: 'object', multiple: true, fields: [{ key: 'amount', label: '金額', ...type }] }) as unknown as FieldDef;
    const before = { ...BASE, collections: [ARTICLE, TOOL, { ...TOPIC, fields: [{ key: 'total', label: '合計', type: 'decimal', scale: 0 }, lines({ type: 'decimal', scale: 0 })] as FieldDef[] }] };
    const after = withTopic({ fields: [{ key: 'total', label: '合計', type: 'money' }, lines({ type: 'money' })] as FieldDef[] });
    expect(diffSchema(before, after, OPTIONS).map((c) => [c.kind, c.level, c.path])).toEqual([
      ['field-type-converted', 'confirm', 'total'],
      ['field-type-converted', 'confirm', 'lines.amount'],
    ]);
  });

  it('テキストからチャネルへの変更と、チャネルの種類と能力の変更は禁止であること', () => {
    const channel: Extract<FieldDef, { type: 'channel' }> = { key: 'label', label: '名前', type: 'channel', kind: 'line' };
    expect(kinds(withTopic({ fields: [channel, TOPIC.fields[1]!] }))[0]).toEqual(['field-type-changed', 'forbidden', 'label']);
    const before = { ...BASE, collections: [ARTICLE, TOOL, { ...TOPIC, fields: [channel, TOPIC.fields[1]!] }] };
    const changed = (next: Partial<typeof channel>) => diffSchema(before, withTopic({ fields: [{ ...channel, ...next }, TOPIC.fields[1]!] }), OPTIONS).map((c) => c.kind);
    expect(changed({ kind: 'email' })).toEqual(['field-type-changed']);
    expect(changed({ capability: 'send' })).toEqual(['field-type-changed']);
    expect(changed({ label: 'チャネル' })).toEqual(['field-changed']);
  });

  it('形式の変更は禁止、記事のコレクションの項目も変更・削除できる', () => {
    expect(kinds(withTopic({ format: 'object' }))).toEqual([['format-changed', 'forbidden', '01900000-0000-7000-8000-000000000080']]);
    expect(kinds({ collections: [{ ...ARTICLE, fields: [ARTICLE.fields[1]!] }, TOOL, TOPIC] })).toEqual([['field-removed', 'confirm', 'title'], ['field-changed', 'safe', 'theme']]);
    expect(kinds({ collections: [ARTICLE, { ...TOOL, fields: [...TOOL.fields, { key: 'x', label: 'X', type: 'text' }] }, TOPIC] })).toEqual([['field-added', 'safe', 'x']]);
  });

  it('公開の管理を外すのは確認、同じ値は変更なし', () => {
    expect(kinds({ collections: [{ ...ARTICLE, publication: true }, TOOL, TOPIC] })).toEqual([]);
    expect(kinds({ collections: [ARTICLE, TOOL, { ...TOPIC, publication: false }] })).toEqual([]);
    expect(kinds({ collections: [{ ...ARTICLE, publication: false }, TOOL, TOPIC] })).toEqual([['publication-removed', 'confirm', '01900000-0000-7000-8000-000000000001']]);
  });

  it('files のコレクション: 項目・形式の変更と削除・異なる定義の追加は禁止、表示名は変更可', () => {
    const base: CollectionSchema = { collections: [FILES_COLLECTION] };
    const at = (next: CollectionSchema) => diffSchema(base, next).map((c) => [c.kind, c.level]);
    expect(at({ collections: [{ ...FILES_COLLECTION, fields: [] }] })).toEqual([['fixed-changed', 'forbidden']]);
    expect(at({ collections: [] })).toEqual([['fixed-changed', 'forbidden']]);
    expect(at({ collections: [{ ...FILES_COLLECTION, label: '写真' }] })).toEqual([['collection-changed', 'safe']]);
    expect(diffSchema({ collections: [] }, base).map((c) => c.kind)).toEqual(['collection-added']);
    expect(diffSchema({ collections: [] }, { collections: [{ ...FILES_COLLECTION, fields: [] }] }).map((c) => c.kind)).toEqual(['fixed-changed']);
  });

  it('汎用のコレクションの削除と公開の管理の除外は確認、公開の管理の追加はそのまま反映', () => {
    expect(kinds({ collections: [ARTICLE, TOOL] })).toEqual([['collection-removed', 'confirm', '01900000-0000-7000-8000-000000000080']]);
    expect(kinds(withTopic({ publication: true }))).toEqual([['publication-added', 'safe', '01900000-0000-7000-8000-000000000080']]);
    expect(diffSchema(withTopic({ publication: true }), BASE, OPTIONS).map((c) => c.kind)).toEqual(['publication-removed']);
  });
});

describe('値の条件の変更', () => {
  it('上限を下げる・下限を上げる・形式を付けるは確認、緩めるはそのまま', () => {
    const tight = withTopic({ fields: [{ ...TOPIC.fields[0]!, max_length: 5 } as never, TOPIC.fields[1]!] });
    expect(kinds(tight).map(([k]) => k)).toContain('constraint-tightened');
    const loose = diffSchema(tight, BASE, OPTIONS).map((c) => c.kind);
    expect(loose).not.toContain('constraint-tightened');
  });
});

describe('削除した key の再利用', () => {
  const note = (type: 'text' | 'number') => ({ key: 'note', label: 'メモ', type }) as Collection['fields'][number];
  const history = [withTopic({ fields: [...TOPIC.fields, note('text')] })];

  it('過去の版と互換のない種類で同じ key を追加すると禁止、互換の種類・新しい key はそのまま', () => {
    expect(diffSchema(BASE, withTopic({ fields: [...TOPIC.fields, note('number')] }), { ...OPTIONS, history }).map((c) => [c.kind, c.level, c.path])).toEqual([['field-key-reused', 'forbidden', 'note']]);
    expect(diffSchema(BASE, withTopic({ fields: [...TOPIC.fields, note('text')] }), { ...OPTIONS, history }).map((c) => c.kind)).toEqual(['field-added']);
    expect(diffSchema(BASE, withTopic({ fields: [...TOPIC.fields, { ...note('number'), key: 'memo' }] }), { ...OPTIONS, history }).map((c) => c.kind)).toEqual(['field-added']);
  });

  it('まとまりの中と、削除したコレクションの再追加も同じ検査', () => {
    const group = (type: 'text' | 'number') => ({ key: 'box', label: '箱', type: 'object', fields: [note(type)] }) as Collection['fields'][number];
    const past = [withTopic({ fields: [...TOPIC.fields, group('text')] })];
    expect(diffSchema(BASE, withTopic({ fields: [...TOPIC.fields, group('number')] }), { ...OPTIONS, history: past }).map((c) => [c.kind, c.path])).toEqual([['field-key-reused', 'box.note']]);
    const without: CollectionSchema = { collections: [ARTICLE, TOOL] };
    expect(diffSchema(without, withTopic({ fields: [...TOPIC.fields, note('number')] }), { ...OPTIONS, history }).map((c) => c.kind)).toEqual(['collection-added', 'field-key-reused']);
  });
});

describe('本文の部品の宣言の差分', () => {
  const judge = { name: 'Judge', label: '判定', props: { type: 'object' as const, properties: {} } };
  it('追加・変更は安全、削除は確認、本文の項目の部品の追加は項目の変更', () => {
    const body = (components: string[]) => ({ id: '01900000-0000-7000-8000-000000000044', slug: 'note', label: 'ノート', fields: [{ key: 'body', label: '本文', type: 'rich_text' as const, profile: { headings: [2 as const], marks: [], components } }] });
    expect(diffSchema({ collections: [body([])] }, { collections: [body(['Judge'])], components: [judge] }).map((c) => [c.kind, c.level])).toEqual([
      ['field-changed', 'safe'],
      ['component-added', 'safe'],
    ]);
    expect(diffSchema({ collections: [], components: [judge] }, { collections: [], components: [{ ...judge, label: '用途の判定' }] }).map((c) => [c.kind, c.level, c.path])).toEqual([['component-changed', 'safe', 'Judge']]);
    expect(diffSchema({ collections: [], components: [judge] }, { collections: [] }).map((c) => [c.kind, c.level])).toEqual([['component-removed', 'confirm']]);
  });

  it('名前のついた装飾の一覧: 追加・表示名の変更は安全、削除は確認', () => {
    const rose = { name: 'is-rose', label: 'ローズ' };
    const kinds = (prev: (typeof rose)[], next: (typeof rose)[]) => diffSchema({ collections: [], text_styles: prev }, { collections: [], text_styles: next }).map((c) => [c.kind, c.level, c.path]);
    expect(kinds([], [rose])).toEqual([['text-style-added', 'safe', 'is-rose']]);
    expect(kinds([rose], [{ ...rose, label: 'バラ' }])).toEqual([['text-style-changed', 'safe', 'is-rose']]);
    expect(kinds([rose], [])).toEqual([['text-style-removed', 'confirm', 'is-rose']]);
  });
});

describe('計算の項目', () => {
  it('計算の宣言の追加・変更は項目の変更', () => {
    const t = (computed?: { kind: 'excerpt'; from: string }) => ({ id: '01900000-0000-7000-8000-000000000044', slug: 'note', label: 'ノート', fields: [{ key: 'body', label: '本文', type: 'rich_text' as const, profile: { headings: [2 as const], marks: [], components: [] } }, { key: 'excerpt', label: '抜粋', type: 'long_text' as const, ...(computed && { computed }) }] });
    expect(diffSchema({ collections: [t()] }, { collections: [t({ kind: 'excerpt', from: 'body' })] }).map((c) => [c.kind, c.level, c.path])).toEqual([['field-changed', 'safe', 'excerpt']]);
  });
});

describe('作成のときの ID の入力', () => {
  it('slugMode の切り替えはコレクションの変更（保存の対象）', () => {
    const t = { id: '01900000-0000-7000-8000-000000000078', slug: 'term', label: '用語', fields: [] };
    expect(diffSchema({ collections: [t] }, { collections: [{ ...t, slug_mode: 'editor' }] }).map((c) => [c.kind, c.level, c.path])).toEqual([['collection-changed', 'safe', 'slug_mode']]);
    expect(diffSchema({ collections: [{ ...t, slug_mode: 'editor' }] }, { collections: [{ ...t, slug_mode: 'editor' }] })).toEqual([]);
  });
});

describe('自動のスラッグの形の変更', () => {
  const t = { id: '01900000-0000-7000-8000-000000000079', slug: 'article', label: '記事', fields: [] };
  const diff = (p: Collection, n: Collection) => diffSchema({ collections: [p] }, { collections: [n] });

  it('形を変えるのはコレクションの変更（safe）で、長さと文字の集まりを文言に出すこと', () => {
    const changes = diff(t, { ...t, auto_slug: { length: 10, chars: 'lower_digits_symbols' } });
    expect(changes.map((c) => [c.kind, c.level, c.path])).toEqual([['collection-changed', 'safe', 'auto_slug']]);
    expect(changes.map((c) => jaChange(c))).toEqual(['コレクション「記事」の自動のスラッグを10文字の英小文字・数字・ハイフン・アンダーラインに']);
    expect(diff(t, { ...t, auto_slug: { length: 12, chars: 'lower_digits' } }).map((c) => jaChange(c))).toEqual(['コレクション「記事」の自動のスラッグを12文字の英小文字・数字に']);
  });

  it('宣言なしと既定の値の宣言は差にならず、宣言を外すと既定に戻る差が出ること', () => {
    expect(diff(t, { ...t, auto_slug: { length: 10, chars: 'lower_digits' } })).toEqual([]);
    expect(diff({ ...t, auto_slug: { length: 10, chars: 'lower_digits' } }, t)).toEqual([]);
    expect(diff({ ...t, auto_slug: { length: 20, chars: 'lower_digits' } }, t).map((c) => [c.kind, c.level, c.path])).toEqual([['collection-changed', 'safe', 'auto_slug']]);
  });
});

describe('表示名のフィールド', () => {
  it('title_field の追加・変更・削除はコレクションの変更でそのまま反映すること', () => {
    const t = { id: '01900000-0000-7000-8000-000000000044', slug: 'note', label: 'ノート', fields: [{ key: 'a', label: 'A', type: 'text' as const }, { key: 'b', label: 'B', type: 'text' as const }] };
    const changed = (prev: object, next: object) => diffSchema({ collections: [{ ...t, ...prev }] }, { collections: [{ ...t, ...next }] }).map((c) => [c.kind, c.level, c.path]);
    expect(changed({}, { title_field: 'b' })).toEqual([['collection-changed', 'safe', 'title_field']]);
    expect(changed({ title_field: 'a' }, { title_field: 'b' })).toEqual([['collection-changed', 'safe', 'title_field']]);
    expect(changed({ title_field: 'a' }, {})).toEqual([['collection-changed', 'safe', 'title_field']]);
    expect(changed({ title_field: 'a' }, { title_field: 'a' })).toEqual([]);
  });

  it('image_field の追加・変更・削除はコレクションの変更でそのまま反映すること', () => {
    const t = { id: '01900000-0000-7000-8000-000000000044', slug: 'note', label: 'ノート', fields: [{ key: 'a', label: 'A', type: 'file' as const }, { key: 'b', label: 'B', type: 'file' as const }] };
    const changed = (prev: object, next: object) => diffSchema({ collections: [{ ...t, ...prev }] }, { collections: [{ ...t, ...next }] }).map((c) => [c.kind, c.level, c.path]);
    expect(changed({}, { image_field: 'b' })).toEqual([['collection-changed', 'safe', 'image_field']]);
    expect(changed({ image_field: 'a' }, {})).toEqual([['collection-changed', 'safe', 'image_field']]);
    expect(changed({ image_field: 'a' }, { image_field: 'a' })).toEqual([]);
  });
});

describe('コレクションの id とスラッグ', () => {
  const REF: Collection = { id: '01900000-0000-7000-8000-000000000054', slug: 'pick', label: '選定', fields: [{ key: 'tool', label: 'ツール', type: 'reference', to: '01900000-0000-7000-8000-000000000003' }] };
  const prev: CollectionSchema = { collections: [ARTICLE, TOOL, REF] };
  const diff = (n: CollectionSchema) => diffSchema(prev, n).map((c) => [c.kind, c.level, c.collection, c.value]);

  it('id を変えたコレクションは削除と追加、参照先の変更は禁止', () => {
    const next: CollectionSchema = { collections: [ARTICLE, { ...TOOL, id: 'gadget' }, { ...REF, fields: [{ key: 'tool', label: 'ツール', type: 'reference', to: 'gadget' }] }] };
    expect(diff(next)).toEqual([
      ['collection-removed', 'confirm', '01900000-0000-7000-8000-000000000003', undefined],
      ['collection-added', 'safe', 'gadget', undefined],
      ['field-type-changed', 'forbidden', '01900000-0000-7000-8000-000000000054', undefined],
    ]);
  });

  it('スラッグの変更は確認（旧いスラッグは value）、参照の to は id のままで変わらない', () => {
    const next: CollectionSchema = { collections: [ARTICLE, { ...TOOL, slug: 'gadget' }, REF] };
    expect(diff(next)).toEqual([['collection-slug-changed', 'confirm', '01900000-0000-7000-8000-000000000003', 'tool']]);
    expect(jaChange(diffSchema(prev, next)[0]!)).toContain('旧いスラッグの経路は404');
  });

  it('files のコレクションのスラッグは製品で固定', () => {
    expect(diffSchema({ collections: [FILES_COLLECTION] }, { collections: [{ ...FILES_COLLECTION, slug: 'photo' }] }).map((c) => [c.kind, c.level])).toEqual([['fixed-changed', 'forbidden']]);
  });
});

describe('コレクションの属性の変更（ContentType のすべての属性を網羅、比べ漏れは保存されないまま成功になる）', () => {
  const base: Collection = { id: '01900000-0000-7000-8000-000000000035', slug: 'lesson', label: '教材', fields: [{ key: 'title', label: '題', type: 'text' }, { key: 'course', label: '講座', type: 'reference', to: '01900000-0000-7000-8000-000000000035' }] };
  /** 属性ごとの変えた値（separate は別の比べ方: id は対応のキー、fields は項目の差分、description は表示名と1つの変更） */
  const CHANGED: { readonly [K in keyof Required<Collection>]: Collection[K] | 'separate' } = {
    id: 'separate',
    slug: 'lessons',
    fields: 'separate',
    label: '教材（改）',
    description: '説明',
    format: 'object',
    publication: true,
    pages: [{ path: '/lessons/{_slug}' }],
    counts: [{ key: 'children', from: '01900000-0000-7000-8000-000000000035', field: 'course' }],
    og: '/og/{_slug}.png',
    label_template: '{title}',
    slug_mode: 'editor',
    auto_slug: { length: 16, chars: 'lower_digits_symbols' },
    title_field: 'title',
    image_field: 'cover',
    entitlement: 'course',
    private: true,
    unique: [{ key: 'by_title', fields: ['title'] }],
    self_ops: ['read_self'],
    form: { submitter: 'anyone', fields: [{ key: 'title' }] },
    retention_days: 30,
    publish_checks: ['legal'],
    freeze: { retention_years: 7 },
    kind: 'aggregate',
    time: 'title',
    dimensions: ['title'],
    subject: 'course',
    source: '01900000-0000-7000-8000-000000000035',
    bucket: 'day',
    measures: [{ field: 'title', op: 'sum' }],
  };

  it.each(Object.entries(CHANGED).filter(([, v]) => v !== 'separate'))('属性 %s だけの変更が変更の一覧に出る', (key, value) => {
    expect(diffSchema({ collections: [base] }, { collections: [{ ...base, [key]: value }] }).length).toBeGreaterThan(0);
  });

  it('人の操作を足すのと保持の日数を縮めるのは確認、外すのと延ばすのはそのまま', () => {
    const declared: Collection = { ...base, self_ops: ['read_self'], retention_days: 365 };
    expect(diffSchema({ collections: [base] }, { collections: [declared] }).map((c) => [c.kind, c.level])).toEqual([
      ['end-user-ops-added', 'confirm'],
      ['retention-shortened', 'confirm'],
    ]);
    expect(diffSchema({ collections: [declared] }, { collections: [{ ...declared, self_ops: ['read_self', 'update_self'] }] })[0]).toMatchObject({ kind: 'end-user-ops-added', level: 'confirm' });
    expect(diffSchema({ collections: [declared] }, { collections: [{ ...declared, self_ops: [] }] })[0]).toMatchObject({ kind: 'collection-changed', level: 'safe', path: 'self_ops' });
    expect(diffSchema({ collections: [declared] }, { collections: [{ ...declared, retention_days: 30 }] })[0]).toMatchObject({ kind: 'retention-shortened', level: 'confirm' });
    expect(diffSchema({ collections: [declared] }, { collections: [{ ...declared, retention_days: 730 }] })[0]).toMatchObject({ kind: 'collection-changed', level: 'safe', path: 'retention_days' });
  });
});

describe('承認の要否', () => {
  const t = { id: '01900000-0000-7000-8000-000000000044', slug: 'note', label: 'ノート', fields: [{ key: 'title', label: '題', type: 'text' as const, audience: 'public' as const }] };
  it('確認の変更は理由を持ち、戻せる変更（スラッグ・key の変更）は承認なし、消える変更は承認', () => {
    const renamed = diffSchema({ collections: [t] }, { collections: [{ ...t, slug: 'notes' }] });
    expect(renamed.map((c) => [c.kind, c.level, c.reason, needsApproval(c)])).toEqual([['collection-slug-changed', 'confirm', 'reversible', false]]);
    const removed = diffSchema({ collections: [t] }, { collections: [{ ...t, fields: [] }] });
    expect(removed.map((c) => [c.kind, c.reason, needsApproval(c)])).toEqual([['field-removed', 'irreversible', true]]);
  });
});
