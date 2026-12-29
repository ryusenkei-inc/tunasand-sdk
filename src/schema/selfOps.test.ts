import { ja } from './test/strict.ts';
import { describe, expect, it } from 'vitest';
import type { CollectionSchema, Collection, FieldDef } from './collection.ts';
import { ownerFieldOf, selfWritableKeysOf, selfOpsOf, selfOpsProblems } from './selfOps.ts';
import { ruleIssues, validateSchemaForSave as validateForSave } from './schema.ts';

let fieldIdSeq = 0;
const newFieldId = () => `01900000-0000-7000-8000-${(++fieldIdSeq).toString(16).padStart(12, '0')}`;
const validateSchemaForSave = (prev: Parameters<typeof validateForSave>[0], input: unknown, options: Omit<Parameters<typeof validateForSave>[2], 'newFieldId'> = {}) => validateForSave(prev, input, { newFieldId, ...options });

const ME: FieldDef = { key: 'me', label: '本人', type: 'end_user', self: true, on_delete: 'cascade', audience: 'self' };

/** 受講の進捗の形（本人 × 教材で1行） */
const progress = (over: Partial<Collection> = {}, fields: readonly FieldDef[] = []): Collection => ({
  id: '01900000-0000-7000-8000-000000000061', slug: 'progress',
  label: '進捗',
  private: true,
  self_ops: ['read_self', 'create_self', 'update_self'],
  retention_days: 730,
  unique: [{ key: 'per_lesson', fields: ['me', 'lesson'] }],
  fields: [
    ME,
    { key: 'lesson', label: '教材', type: 'text', audience: 'self', self_writable: true },
    { key: 'done_at', label: '完了', type: 'datetime', audience: 'self', self_writable: true },
    { key: 'memo', label: 'スタッフのメモ', type: 'text', audience: 'none' },
    ...fields,
  ],
  ...over,
});

/** 送信者がエンドユーザーのフォーム */
const survey: Collection = { id: '01900000-0000-7000-8000-000000000015', slug: 'answer', label: '回答', private: true, form: { submitter: 'end_user', fields: [{ key: 'q1' }] }, fields: [{ key: 'who', label: '回答者', type: 'end_user' }, { key: 'q1', label: '設問', type: 'text', audience: 'self' }, { key: 'memo', label: 'メモ', type: 'text', audience: 'none' }] };

const issuesOf = (collection: Collection) => ruleIssues({ collections: [collection] }).map((i) => ja(i.message));

describe('人の操作の読み替え（selfOpsOf・selfWritableKeysOf・ownerFieldOf）', () => {
  it('宣言したコレクション: サイトの名乗りで宣言の操作だけ。作成はフラグのフィールド、更新は一意の組のフィールドを除く', () => {
    expect(selfOpsOf(progress(), 'site')).toEqual(['read_self', 'create_self', 'update_self']);
    expect(selfWritableKeysOf(progress(), 'site', 'create')).toEqual(['lesson', 'done_at']);
    expect(selfWritableKeysOf(progress(), 'site', 'update')).toEqual(['done_at']);
    expect(ownerFieldOf(progress(), 'site')?.key).toBe('me');
  });

  it('宣言にない書き込みの種類では書けない', () => {
    const readOnly = progress({ self_ops: ['read_self', 'create_self'] });
    expect(selfWritableKeysOf(readOnly, 'site', 'update')).toEqual([]);
  });

  it('宣言したコレクション: ID トークンの本人は何も受けない（エンドポイントから宣言のコレクションに書かせない）', () => {
    expect(selfOpsOf(progress(), 'id_token')).toEqual([]);
    expect(selfWritableKeysOf(progress(), 'id_token', 'create')).toEqual([]);
    expect(ownerFieldOf(progress(), 'id_token')).toBeNull();
  });

  it('フォーム: ID トークンだけ submit で書けるのは宣言の項目、サイトの名乗りは何も受けない（read_self も宣言が要る）', () => {
    expect(selfOpsOf(survey, 'id_token')).toEqual(['submit']);
    expect(selfWritableKeysOf(survey, 'id_token', 'create')).toEqual(['q1']);
    expect(selfWritableKeysOf(survey, 'id_token', 'update')).toEqual([]);
    expect(ownerFieldOf(survey, 'id_token')?.key).toBe('who');
    expect(selfOpsOf(survey, 'site')).toEqual([]);
  });

  it('フォームの宣言のないコレクションと、送信者が anyone のフォームは、ID トークンの submit を受けない', () => {
    const { form: _form, ...undeclared } = survey;
    expect(selfOpsOf(undeclared, 'id_token')).toEqual([]);
    expect(selfOpsOf({ ...survey, form: { submitter: 'anyone', fields: [{ key: 'q1' }] } }, 'id_token')).toEqual([]);
  });

  it('宣言の条件を満たさないコレクション（保存を通らない旧い値）は何も受けない', () => {
    expect(selfOpsOf(progress({ private: false }), 'site')).toEqual([]);
  });

  it('本人が2人のコレクションは read_self の宣言でも受けない（DM は後のマイルストーン）', () => {
    const dm = progress({ self_ops: ['read_self'], unique: [] }, [{ key: 'you', label: '相手', type: 'end_user', self: true, on_delete: 'cascade', audience: 'self' }]);
    expect(selfOpsOf(dm, 'site')).toEqual([]);
  });
});

describe('人の操作の宣言の検査（ruleIssues）', () => {
  it('正しい宣言は通る', () => {
    expect(issuesOf(progress())).toEqual([]);
  });

  it('配信するコレクションの self_ops を拒む', () => {
    expect(issuesOf(progress({ private: false }))).toContainEqual(expect.stringContaining('self_ops は非公開のコレクションだけ'));
  });

  it('本人のエンドユーザーへの参照のフィールドが2つのコレクションの self_ops を拒む（DM の送信は後）', () => {
    const two = progress({}, [{ key: 'you', label: '相手', type: 'end_user', self: true, on_delete: 'cascade', audience: 'self' }]);
    expect(issuesOf(two)).toContainEqual(expect.stringContaining('ちょうど1つ'));
  });

  it('本人のエンドユーザーへの参照のフィールドの on_delete が clear のコレクションの self_ops を拒む', () => {
    const collection = progress({ fields: [{ ...ME, on_delete: 'clear' }, ...progress().fields.slice(1)] as FieldDef[] });
    expect(selfOpsProblems(collection).map(ja)).toContainEqual(expect.stringContaining('cascade か anonymize'));
  });

  it('本人のエンドユーザーへの参照のフィールドを含まない一意の組のコレクションの self_ops を拒む', () => {
    expect(issuesOf(progress({ unique: [{ key: 'by_lesson', fields: ['lesson'] }] }))).toContainEqual(expect.stringContaining('一意の組 by_lesson は本人への参照のフィールド me を含む'));
  });

  it('スタッフ・エンドユーザーへの参照のフィールド・連番・管理者だけのフィールドとまとまりへの self_writable を拒む', () => {
    const collection = progress({}, [
      { key: 'staff_note', label: 'メモ2', type: 'text', audience: 'none', self_writable: true },
      { key: 'seq', label: '番号', type: 'number', sequence: true, audience: 'self', self_writable: true },
      { key: 'admin_note', label: '管理', type: 'text', audience: 'self', admin_only: true, self_writable: true },
      { key: 'g', label: 'まとまり', type: 'object', audience: 'self', self_writable: true, fields: [{ key: 'hidden', label: '中', type: 'text', audience: 'none' }] },
    ]);
    const msgs = issuesOf({ ...collection, fields: collection.fields.map((f) => (f.key === 'me' ? { ...f, self_writable: true } : f)) as FieldDef[] });
    expect(msgs).toContainEqual(expect.stringContaining('フィールド staff_note: メンバーだけのフィールドに'));
    expect(msgs).toContainEqual(expect.stringContaining('フィールド seq: 連番のフィールドに'));
    expect(msgs).toContainEqual(expect.stringContaining('フィールド me: 人への参照のフィールドに'));
    expect(msgs).toContainEqual(expect.stringContaining('フィールド admin_note: 管理者だけのフィールドに'));
    expect(msgs).toContainEqual(expect.stringContaining('フィールド g: まとまりに'));
  });

  it('ファイルと本文のフィールドへの self_writable を拒む（ほかの実体を本人のレコードに結ばせない）', () => {
    const collection = progress({}, [
      { key: 'photo', label: '写真', type: 'file', audience: 'self', self_writable: true },
      { key: 'note', label: '本文', type: 'rich_text', audience: 'self', self_writable: true, profile: { headings: [], marks: [], components: [] } },
    ]);
    const msgs = issuesOf(collection);
    expect(msgs).toContainEqual(expect.stringContaining('フィールド photo: ファイルのフィールドに'));
    expect(msgs).toContainEqual(expect.stringContaining('フィールド note: 本文のフィールドに'));
  });

  it('公開の管理か公開のフィールドを持つコレクションの self_ops を拒む（本人のレコードは公開の状態によらず本人に見せる）', () => {
    expect(selfOpsProblems(progress({ publication: true })).map(ja)).toContainEqual(expect.stringContaining('公開の管理'));
    expect(selfOpsProblems(progress({}, [{ key: 'published', label: '公開', type: 'boolean', audience: 'self' }])).map(ja)).toContainEqual(expect.stringContaining('公開の管理'));
  });

  it('オブジェクト形式のコレクションの self_ops を拒む', () => {
    expect(selfOpsProblems(progress({ format: 'object' })).map(ja)).toContainEqual(expect.stringContaining('一覧のコレクションだけ'));
    expect(selfOpsOf(progress({ format: 'object' }), 'site')).toEqual([]);
  });

  it('create_self も update_self も受けないコレクションの self_writable を拒む', () => {
    expect(issuesOf(progress({ self_ops: ['read_self', 'delete_self'] }))).toContainEqual(expect.stringContaining('create_self か update_self を受けるコレクションだけ'));
  });
});

describe('保持の日数の必須（validateSchemaForSave）', () => {
  const save = (prev: CollectionSchema, next: Collection) => validateSchemaForSave(prev, { collections: [next] });
  const { retention_days: _r, ...noRetention } = progress();

  it('self_ops を持つコレクションを足す保存に retention_days がなければ拒む', () => {
    expect(save({ collections: [] }, noRetention as Collection)).toEqual({ ok: false, issues: [{ path: '', message: expect.stringContaining('retention_days_undeclared') }] });
    expect(save({ collections: [] }, progress())).toMatchObject({ ok: true });
  });

  it('self_ops を足す保存に retention_days がなければ拒む', () => {
    const { self_ops: _p, ...plain } = noRetention as Collection;
    const before: Collection = { ...plain, fields: plain.fields.map(({ self_writable: _w, ...f }) => f as FieldDef) };
    expect(save({ collections: [before] }, noRetention as Collection)).toEqual({ ok: false, issues: [{ path: '', message: expect.stringContaining('retention_days_undeclared') }] });
  });

  it('宣言のないアンケートを足す保存と、設問だけを直す保存は止めない（本人のコレクションの全部への必須は画面のマイルストーン P4）', () => {
    expect(save({ collections: [] }, { ...survey, fields: survey.fields.map((f) => (f.type === 'end_user' ? { ...f, self: true, on_delete: 'cascade', audience: 'self' } : f)) as FieldDef[] })).toMatchObject({ ok: true });
    const edited: Collection = { ...survey, fields: survey.fields.map((f) => (f.key === 'q1' ? { ...f, label: '設問（改）' } : f)) };
    expect(save({ collections: [survey] }, edited)).toEqual({ ok: true, stored: expect.anything() });
  });
});
