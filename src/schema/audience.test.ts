import { ja } from './test/strict.ts';
import { describe, expect, it } from 'vitest';
import { audienceAdditions, resolvedSchema, type AudienceHistoryEntry } from './audience.ts';
import { diffSchema } from './changes.ts';
import { audienceOf, type CollectionSchema } from './collection.ts';
import { parseSchema, ruleIssues, validateSchemaForSave as validateForSave } from './schema.ts';
import { withoutFieldIds } from './fieldIds.ts';

let fieldIdSeq = 0;
const newFieldId = () => `01900000-0000-7000-8000-${(++fieldIdSeq).toString(16).padStart(12, '0')}`;
const validateSchemaForSave = (prev: Parameters<typeof validateForSave>[0], input: unknown, options: Omit<Parameters<typeof validateForSave>[2], 'newFieldId'> = {}) => validateForSave(prev, input, { newFieldId, ...options });

const text = (key: string, extra: Record<string, unknown> = {}) => ({ key, label: key, type: 'text', ...extra });
const endUser = { key: 'guest', label: '客', type: 'end_user', on_delete: 'cascade' };
const schemaOf = (collections: unknown[]): CollectionSchema => parseSchema({ collections });
const collection = (fields: unknown[], extra: Record<string, unknown> = {}) => ({ collections: [{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', ...extra, fields }] });
/** 読み替えた最上位の見える範囲（コレクションごと） */
const audiences = (json: unknown) => resolvedSchema(parseSchema(json)).collections.map((collection) => Object.fromEntries(collection.fields.map((f) => [f.key, f.audience])));

describe('見える範囲の読み替え（audienceOf、フィールドごと）', () => {
  it('宣言があればそれ、不正は none、宣言なしは旧い形の読み（エンドユーザーへの参照のフィールドは none、ほかは public）', () => {
    expect(audiences(collection([text('a', { audience: 'entitled' }), text('d', { audience: 'private' }), text('e', { audience: null }), text('f'), endUser]))).toEqual([
      { a: 'entitled', d: 'none', e: 'none', f: 'public', guest: 'none' },
    ]);
  });

  it('非公開のコレクションの宣言なしは none、アンケートの形（エンドユーザーへの参照のフィールドが1つ）は本人', () => {
    expect(audiences(collection([text('a')], { private: true }))).toEqual([{ a: 'none' }]);
    expect(audiences(collection([endUser, text('q')], { private: true }))).toEqual([{ guest: 'none', q: 'self' }]);
  });

  it('人の項目をスタッフだけと宣言した非公開のコレクションはアンケートの形にせず、宣言なしの項目を本人に見せないこと', () => {
    expect(audiences(collection([{ ...endUser, audience: 'none' }, text('q')], { private: true }))).toEqual([{ guest: 'none', q: 'none' }]);
    expect(audiences(collection([{ ...endUser, self: false }, text('q')], { private: true }))).toEqual([{ guest: 'none', q: 'none' }]);
    expect(audiences(collection([{ ...endUser, self: true, audience: 'none' }, text('q')], { private: true }))).toEqual([{ guest: 'none', q: 'self' }]);
  });

  it('読み込みは既定を書き込まない（保存した値のまま）、旧い形の版に audience つきのフィールドを1つ足してもほかのフィールドは変わらない', () => {
    const stored = parseSchema(collection([text('a'), text('b', { audience: 'none' })]));
    expect(stored.collections[0]!.fields).toEqual([text('a'), text('b', { audience: 'none' })]);
    expect(audiences(collection([text('a'), text('b', { audience: 'none' }), text('c', { audience: 'none' })]))).toEqual([{ a: 'public', b: 'none', c: 'none' }]);
  });

  it('コレクションの宣言で読みが決まる（非公開のコレクションの宣言なしは none）', () => {
    expect(audienceOf({ key: 'a', label: 'A', type: 'text' }, { fields: [] })).toBe('public');
    expect(audienceOf({ key: 'a', label: 'A', type: 'text' }, { private: true, fields: [] })).toBe('none');
  });
});

describe('保存の検査（validateSchemaForSave）', () => {
  const prev = schemaOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [text('title'), text('memo', { audience: 'none' })] }]);

  it('どこにも audience がない入力も、足す・変える最上位のフィールドに明示を求め、保存は入力の形のまま', () => {
    expect(validateSchemaForSave(prev, collection([text('title', { label: '題' }), text('extra')])).ok).toBe(false);
    const input = collection([text('title', { label: '題', audience: 'public' }), text('memo', { audience: 'none' }), text('extra', { audience: 'public' })]);
    const result = validateSchemaForSave(prev, input);
    expect(result.ok && withoutFieldIds(result.stored).collections[0]!.fields).toEqual(input.collections[0]!.fields);
  });

  it('新しい形の入力は足す・変える最上位のフィールドに audience の明示を求め、変えない旧いフィールドは求めない', () => {
    const result = validateSchemaForSave(prev, collection([text('title'), text('memo', { audience: 'none' }), text('extra', { audience: 'public' }), text('more')]));
    expect(result.ok ? [] : result.issues.map((i) => i.path)).toEqual(['post.more']);
    expect(validateSchemaForSave(prev, collection([text('title'), text('memo', { audience: 'none' }), text('extra', { audience: 'public' })])).ok).toBe(true);
  });

  it('不正な audience は足す・変えるフィールドで拒み、今の版にもある問題は止めない', () => {
    const result = validateSchemaForSave(prev, collection([text('title', { audience: 'private' }), text('memo', { audience: 'none' })]));
    expect(result.ok ? [] : result.issues.map((i) => ja(i.message))).toEqual([expect.stringContaining('audience の値が不正')]);
    const broken = schemaOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [text('title'), text('id')] }]);
    expect(validateSchemaForSave(broken, collection([text('title'), text('id'), text('extra', { audience: 'public' })])).ok).toBe(true);
    expect(validateSchemaForSave(prev, collection([text('title'), text('memo', { audience: 'none' }), text('id')])).ok).toBe(false);
  });

  it('GET の値をそのまま保存しても問題も変更もない', () => {
    const result = validateSchemaForSave(prev, JSON.parse(JSON.stringify(prev)));
    expect(result.ok).toBe(true);
    expect(diffSchema(prev, result.ok ? result.stored : prev)).toEqual([]);
  });

  it('コレクションの属性を変えても変えていない旧いフィールドに明示を求めない（audience のある版で表示名・非公開のコレクションを変える）', () => {
    const mixed = schemaOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [text('title'), text('memo', { audience: 'none' })] }, { id: '01900000-0000-7000-8000-000000000049', slug: 'page', label: 'ページ', fields: [text('t', { audience: 'public' })] }]);
    const renamed = { collections: [{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '記事', fields: [text('title'), text('memo', { audience: 'none' })] }, { id: '01900000-0000-7000-8000-000000000049', slug: 'page', label: 'ページ', fields: [text('t', { audience: 'public' })] }] };
    expect(validateSchemaForSave(mixed, renamed).ok).toBe(true);
    const hidden = { collections: [{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', private: true, fields: [text('title'), text('memo', { audience: 'none' })] }, renamed.collections[1]] };
    expect(validateSchemaForSave(mixed, hidden).ok).toBe(true);
  });

  it('エンドユーザーへの参照のフィールドを持つコレクションに足すフィールドは明示を求める', () => {
    const profile = schemaOf([{ id: '01900000-0000-7000-8000-000000000060', slug: 'profile', label: 'P', fields: [text('name'), endUser] }]);
    const result = validateSchemaForSave(profile, { collections: [{ id: '01900000-0000-7000-8000-000000000060', slug: 'profile', label: 'P', fields: [text('name'), endUser, text('email')] }] });
    expect(result.ok ? [] : result.issues.map((i) => i.path)).toEqual(['profile.email']);
    expect(validateSchemaForSave(profile, { collections: [{ id: '01900000-0000-7000-8000-000000000060', slug: 'profile', label: 'P', fields: [text('name', { label: '名前', audience: 'public' }), endUser] }] }).ok).toBe(true);
  });

  it('個人の情報を持つコレクション: まとまりの中に足すフィールドにも明示を求める', () => {
    const group = (fields: unknown[]) => ({ key: 'g', label: 'G', type: 'object', fields });
    const profile = schemaOf([{ id: '01900000-0000-7000-8000-000000000060', slug: 'profile', label: 'P', fields: [text('name'), endUser, group([text('a')])] }]);
    const added = validateSchemaForSave(profile, { collections: [{ id: '01900000-0000-7000-8000-000000000060', slug: 'profile', label: 'P', fields: [text('name'), endUser, group([text('a'), text('email')])] }] });
    expect(added.ok ? [] : added.issues.map((i) => i.path)).toEqual(['profile.g', 'profile.g.email']);
    const declared = { ...group([text('a'), text('email', { audience: 'none' })]), audience: 'public' };
    expect(validateSchemaForSave(profile, { collections: [{ id: '01900000-0000-7000-8000-000000000060', slug: 'profile', label: 'P', fields: [text('name'), endUser, declared] }] }).ok).toBe(true);
  });

  it('ゴミ箱から戻すコレクション: コレクションの中だけの問題は止めず、参照先のない参照（コレクションをまたぐ問題）は止める', () => {
    const item = { id: '01900000-0000-7000-8000-000000000034', slug: 'item', label: 'I', fields: [text('id'), { key: 'ref', label: 'R', type: 'reference', to: 'gone' }] };
    const result = validateSchemaForSave(schemaOf([]), { collections: [item] }, { restoring: item as never });
    expect(result.ok ? [] : result.issues.map((i) => ja(i.message))).toEqual(['コレクション I のフィールド R の参照先がスキーマにない']);
    const own = { id: '01900000-0000-7000-8000-000000000034', slug: 'item', label: 'I', fields: [text('id')] };
    expect(validateSchemaForSave(schemaOf([]), { collections: [own] }, { restoring: own as never }).ok).toBe(true);
  });

  it('壊れたまとまりの入力は例外でなく問題', () => {
    expect(validateSchemaForSave(prev, collection([{ key: 'g', label: 'G', type: 'object' }])).ok).toBe(false);
    expect(validateSchemaForSave(prev, collection([{ key: 'g', label: 'G', type: 'object', fields: [null] }])).ok).toBe(false);
  });

  it('コレクションのスラッグの変更だけなら問題なし', () => {
    const renamed = { collections: [{ id: '01900000-0000-7000-8000-000000000057', slug: 'article', label: '投稿', fields: [text('title'), text('memo', { audience: 'none' })] }] };
    expect(validateSchemaForSave(prev, renamed).ok).toBe(true);
  });
});

describe('見える範囲の変更とレジストリ', () => {
  const prev = schemaOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [text('title'), text('memo', { audience: 'none' })] }]);

  it('広げる変更は確認、狭める変更は記録だけ、宣言なしの旧いフィールドは読み替えで比べる', () => {
    const next = schemaOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [text('title', { audience: 'entitled' }), text('memo', { audience: 'public' })] }]);
    expect(diffSchema(prev, next).filter((c) => c.kind === 'audience-widened').map((c) => [c.path, c.level, c.value])).toEqual([['memo', 'confirm', 'public']]);
    expect(audienceAdditions(next, [])).toEqual([{ collection: '01900000-0000-7000-8000-000000000057', path: 'title', fieldType: 'text', audience: 'entitled' }]);
    expect(diffSchema(schemaOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [text('title'), text('memo', { audience: 'none' })] }]), prev).filter((c) => c.kind === 'audience-widened')).toEqual([]);
  });

  it('消して作り直した key と作り直したコレクションはレジストリと比べ、機密だった key の種類替えは禁止', () => {
    const registry = audienceAdditions(prev, []);
    expect(registry).toEqual([{ collection: '01900000-0000-7000-8000-000000000057', path: 'memo', fieldType: 'text', audience: 'none' }]);
    const removed = schemaOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [text('title')] }]);
    const readded = schemaOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [text('title'), text('memo')] }]);
    expect(diffSchema(removed, readded, { registry }).find((c) => c.kind === 'audience-widened')?.path).toBe('memo');
    expect(diffSchema(schemaOf([]), readded, { registry }).find((c) => c.kind === 'audience-widened')?.path).toBe('memo');
    const retyped = schemaOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [text('title'), { key: 'memo', label: 'メモ', type: 'number', audience: 'none' }] }]);
    expect(diffSchema(removed, retyped, { registry }).find((c) => c.kind === 'confidential-key-reused')?.level).toBe('forbidden');
  });

  it('非公開のコレクションを配信するコレクションに替えると広げる変更（確認）', () => {
    const before = schemaOf([{ id: '01900000-0000-7000-8000-000000000041', slug: 'memo', label: 'M', private: true, fields: [text('a', { audience: 'public' })] }]);
    const after = schemaOf([{ id: '01900000-0000-7000-8000-000000000041', slug: 'memo', label: 'M', fields: [text('a', { audience: 'public' })] }]);
    expect(diffSchema(before, after).filter((c) => c.kind === 'audience-widened').map((c) => [c.path, c.level])).toEqual([['a', 'confirm']]);
  });

  it('レジストリに足すのは、ないか狭くなったか機密で種類が替わったフィールドだけ', () => {
    const registry: AudienceHistoryEntry[] = [{ collection: '01900000-0000-7000-8000-000000000057', path: 'memo', fieldType: 'text', audience: 'none' }];
    expect(audienceAdditions(prev, registry)).toEqual([]);
    const next = schemaOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: '投稿', fields: [text('title'), { key: 'memo', label: 'メモ', type: 'long_text', audience: 'self' }, { ...endUser, self: true, audience: 'self' }] }]);
    expect(audienceAdditions(next, registry)).toEqual([
      { collection: '01900000-0000-7000-8000-000000000057', path: 'memo', fieldType: 'long_text', audience: 'self' },
      { collection: '01900000-0000-7000-8000-000000000057', path: 'guest', fieldType: 'end_user', audience: 'self' },
    ]);
  });
});

describe('値から作る値の見える範囲（保存の規則）', () => {
  const body = { key: 'body', label: '本文', type: 'rich_text', profile: { headings: [2], marks: [], components: [] } };
  const issuesOf = (collections: unknown[]) => ruleIssues(parseSchema({ collections })).map((i) => ja(i.message));

  it('計算のフィールドと決まる値は元より広くできない', () => {
    expect(issuesOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: 'P', fields: [{ ...body, audience: 'none' }, { key: 'excerpt', label: '抜粋', type: 'long_text', audience: 'public', computed: { kind: 'excerpt', from: 'body' } }] }])).toEqual([expect.stringContaining('フィールド excerpt: 計算の元 body')]);
    const kind = { key: 'kind', label: '種類', type: 'select', audience: 'none', options: [{ value: 'a', label: 'A' }] };
    expect(issuesOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: 'P', fields: [kind, { key: 'shown', label: '表示', type: 'select', audience: 'public', options: [{ value: 'x', label: 'X' }], derive: { from: 'kind', map: { a: 'x' }, otherwise: 'x' } }] }])).toEqual([expect.stringContaining('決まる値の元 kind')]);
  });

  it('条件 when の元は条件つきのフィールドより狭くできず、被参照の件数は元のコレクションの公開の参照だけ', () => {
    const kind = { key: 'kind', label: '種類', type: 'select', audience: 'none', options: [{ value: 'a', label: 'A' }] };
    expect(issuesOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: 'P', fields: [kind, { key: 'shown', label: '表示', type: 'text', audience: 'public', when: { key: 'kind', in: ['a'] } }] }])).toEqual([expect.stringContaining('条件の元 kind')]);
    const plan = { id: '01900000-0000-7000-8000-000000000055', slug: 'plan', label: 'Plan', counts: [{ key: 'posts', from: '01900000-0000-7000-8000-000000000057', field: 'plan' }], fields: [{ key: 'name', label: 'N', type: 'text', audience: 'public' }] };
    const post = { id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: 'P', fields: [{ key: 'plan', label: 'Plan', type: 'reference', to: '01900000-0000-7000-8000-000000000055', audience: 'none' }] };
    expect(issuesOf([plan, post])).toEqual([expect.stringContaining('被参照の件数 posts')]);
  });

  it('ページと OG の雛形の {key} は公開のフィールドだけ、参照先で固定は元より広くできない', () => {
    expect(issuesOf([{ id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: 'P', og: '/og/{code}.jpg', pages: [{ path: '/p/{_slug}' }], fields: [{ key: 'code', label: 'S', type: 'text', audience: 'none' }] }])).toEqual([expect.stringContaining('{code}')]);
    const target = { id: '01900000-0000-7000-8000-000000000055', slug: 'plan', label: 'Plan', fields: [{ key: 'tier', label: 'T', type: 'text', audience: 'none' }] };
    const post = { id: '01900000-0000-7000-8000-000000000057', slug: 'post', label: 'P', fields: [{ key: 'plan', label: 'Plan', type: 'reference', to: '01900000-0000-7000-8000-000000000055', audience: 'public' }, { key: 'badge', label: 'B', type: 'select', audience: 'public', options: [{ value: 'x', label: 'X' }], fixed_by: { ref: 'plan', key: 'tier', map: { gold: 'x' } } }] };
    expect(issuesOf([target, post])).toEqual([expect.stringContaining('フィールド badge: 参照先で固定の元')]);
  });
});
