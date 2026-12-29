import { describe, expect, it } from 'vitest';
import type { Collection, FieldDef } from './collection.ts';
import { diffSchema } from './changes.ts';
import { type FormDef, formBotChallengeOf, formLeadOf, formProblems, isFormInputField, managedValues } from './forms.ts';
import { ruleIssues } from './schema.ts';

const FIELDS: readonly FieldDef[] = [
  { key: 'kind', label: 'ご用件', type: 'select', required: 'save', options: [{ value: 'report', label: '報告' }, { value: 'other', label: 'その他' }], audience: 'none' },
  { key: 'url', label: 'URL', type: 'url', audience: 'none' },
  { key: 'message', label: '本文', type: 'long_text', required: 'save', audience: 'none' },
  { key: 'status', label: '状態', type: 'select', required: 'save', initial: 'open', options: [{ value: 'open', label: '未対応' }, { value: 'done', label: '対応済み' }], audience: 'none' },
  { key: 'handled_at', label: '対応日時', type: 'datetime', managed: 'form_handled_at', audience: 'none' },
];
const FORM: FormDef = {
  submitter: 'anyone',
  fields: [{ key: 'kind' }, { key: 'url', required_when: { key: 'kind', in: ['report'] }, hosts: { site: true, exact: ['example.jp'], subdomains_of: ['example.com'] } }, { key: 'message' }],
  handled: { field: 'status', done: ['done'], retention_days: 365 },
};
const inquiry = (over: Partial<Collection> = {}): Collection => ({ id: '01900000-0000-7000-8000-000000000071', slug: 'inquiry', label: 'お問い合わせ', private: true, fields: FIELDS, form: FORM, ...over });
const withForm = (over: Partial<FormDef>) => inquiry({ form: { ...FORM, ...over } });

const WHO: FieldDef = { key: 'who', label: '回答者', type: 'end_user', self: true, on_delete: 'cascade', audience: 'self' };
const VERSION: FieldDef = { key: 'asked', label: '設問の版', type: 'text', managed: 'form_version', audience: 'none' };
const survey = (over: Partial<Collection> = {}): Collection => ({
  id: '01900000-0000-7000-8000-000000000072',
  slug: 'answer',
  label: '回答',
  private: true,
  fields: [WHO, { key: 'q1', label: '設問', type: 'text', required: 'save', audience: 'self' }, VERSION],
  form: { submitter: 'end_user', fields: [{ key: 'q1' }] },
  ...over,
});

const codes = (collection: Collection) => formProblems(collection).length;

describe('フォームの宣言の検査', () => {
  it('匿名のフォームと、1回だけの本人のフォームの宣言を受け付ける', () => {
    for (const c of [inquiry(), survey()]) {
      expect(formProblems(c)).toEqual([]);
      expect(ruleIssues({ collections: [c] })).toEqual([]);
    }
  });

  it.each<[string, Collection]>([
    ['配信するコレクション', inquiry({ private: false })],
    ['オブジェクト形式', inquiry({ format: 'object' })],
    ['人の操作 selfOps と同時', survey({ self_ops: ['read_self'] })],
    ['配信する見える範囲のフィールド', inquiry({ fields: FIELDS.map((f) => (f.key === 'message' ? { ...f, audience: 'public' } : f)) })],
    ['まとまりの中の配信する見える範囲', inquiry({ fields: [...FIELDS, { key: 'g', label: '組', type: 'object', audience: 'none', fields: [{ key: 'a', label: 'A', type: 'text', audience: 'entitled' }] }] })],
    ['本人のフォームにエンドユーザーへの参照が2つ', survey({ fields: [...survey().fields, { ...WHO, key: 'who2' }] })],
    ['フォームにない必須のフィールド', withForm({ fields: [{ key: 'kind' }] })],
    ['ないフィールド', withForm({ fields: [...FORM.fields, { key: 'none' }] })],
    ['重複', withForm({ fields: [...FORM.fields, { key: 'kind' }] })],
    ['フォームの外のフィールドを見る requiredWhen', withForm({ fields: [{ key: 'kind' }, { key: 'url', required_when: { key: 'status', in: ['done'] } }, { key: 'message' }] })],
    ['選択肢にない値の requiredWhen', withForm({ fields: [{ key: 'kind' }, { key: 'url', required_when: { key: 'kind', in: ['none'] } }, { key: 'message' }] })],
    ['URL でないフィールドの hosts', withForm({ fields: [{ key: 'kind' }, { key: 'message', hosts: { site: true } }] })],
    ['ホスト名でない hosts', withForm({ fields: [{ key: 'kind' }, { key: 'message' }, { key: 'url', hosts: { exact: ['https://example.jp'] } }] })],
    ['空の hosts', withForm({ fields: [{ key: 'kind' }, { key: 'message' }, { key: 'url', hosts: {} }] })],
    ['送信者が書ける対応の状態', withForm({ fields: [...FORM.fields, { key: 'status' }] })],
    ['初期値を含む対応済みの値', withForm({ handled: { field: 'status', done: ['open'] } })],
    ['対応日時のフィールドがない', inquiry({ fields: FIELDS.filter((f) => f.key !== 'handled_at') })],
    ['仕組みが決める値を送信者が書ける', survey({ form: { submitter: 'end_user', fields: [{ key: 'q1' }, { key: 'asked' }] } })],
    ['対応する宣言のない印', inquiry({ fields: [...FIELDS, VERSION] })],
    ['印の種類の違い', survey({ fields: [WHO, { key: 'q1', label: '設問', type: 'text', audience: 'self' }, { ...VERSION, type: 'long_text' } as FieldDef] })],
    ['印の重複', survey({ fields: [...survey().fields, { ...VERSION, key: 'asked2' }] })],
    ['フォームのないコレクションの印', { ...survey(), form: undefined }],
  ])('%s を拒む', (_name, collection) => {
    expect(codes(collection)).toBeGreaterThan(0);
  });

  it('転送だけの旧い設定など、宣言にないキーは拒む（黙って捨てない）', () => {
    const form = { ...FORM, forwardOnly: true } as FormDef;
    expect(ruleIssues({ collections: [inquiry({ form })] }).length).toBeGreaterThan(0);
  });

  it('送信者が書けるのは1つの値の文字・連絡先・選択肢だけ', () => {
    const text: FieldDef = { key: 'a', label: 'A', type: 'text' };
    expect(isFormInputField(text)).toBe(true);
    for (const f of [{ ...text, admin_only: true }, { ...text, multiple: true }, { ...text, managed: 'form_version' as const }, { ...text, when: { key: 'b', in: ['x'] } }, { key: 'a', label: 'A', type: 'boolean' } as const, WHO]) expect(isFormInputField(f)).toBe(false);
  });
});

describe('仕組みが決める値', () => {
  const NOW = '2026-12-01T00:00:00.000Z';
  it('対応日時: 対応済みになった保存の時刻、対応済みのままなら前の値、戻せば空（入力の値は使わない）', () => {
    const at = (previous: object, next: object) => managedValues(inquiry(), { ...previous }, { ...next }, NOW).handled_at;
    expect(at({}, { status: 'open', handled_at: 'x' })).toBeNull();
    expect(at({ status: 'open' }, { status: 'done', handled_at: 'x' })).toBe(NOW);
    expect(at({ status: 'done', handled_at: 'before' }, { status: 'done', handled_at: 'x' })).toBe('before');
    expect(at({ status: 'done', handled_at: 'before' }, { status: 'open' })).toBeNull();
  });

  it('設問の版: 保存では保存済みのまま（作成は空）', () => {
    expect(managedValues(survey(), {}, { asked: 'x' }, NOW)).toEqual({ asked: null });
    expect(managedValues(survey(), { asked: 'v1' }, { asked: 'x' }, NOW)).toEqual({ asked: 'v1' });
  });
});

describe('スキーマの変更', () => {
  const kinds = (p: Collection, n: Collection) => diffSchema({ collections: [p] }, { collections: [n] }).map((c) => [c.kind, c.level]);
  it('足す、送信者を変える、書けるフィールドを足すのは確認、外すのはそのまま反映、残す日数を縮めるのは確認', () => {
    const { form: _form, ...closed } = inquiry();
    expect(kinds({ ...closed, fields: FIELDS.slice(0, 4) }, { ...closed, fields: FIELDS.slice(0, 4), form: { submitter: 'anyone', fields: [{ key: 'kind' }] } })).toEqual([['form-opened', 'confirm']]);
    expect(kinds(inquiry(), withForm({ submitter: 'end_user' }))).toEqual([['form-opened', 'confirm']]);
    expect(kinds(withForm({ fields: [{ key: 'kind' }, { key: 'message' }] }), inquiry())).toEqual([['form-opened', 'confirm']]);
    expect(kinds(inquiry(), withForm({ fields: [{ key: 'kind' }, { key: 'message' }] }))).toEqual([['collection-changed', 'safe']]);
    expect(kinds(inquiry(), withForm({ handled: { field: 'status', done: ['done'], retention_days: 30 } }))).toEqual([['retention-shortened', 'confirm']]);
    expect(kinds(inquiry(), withForm({ handled: { field: 'status', done: ['done'] } }))).toEqual([['collection-changed', 'safe']]);
  });
  it('ボット対策の検証を外すのは確認、付けるのはそのまま反映', () => {
    const removed = diffSchema({ collections: [inquiry()] }, { collections: [withForm({ bot_challenge: false })] });
    expect(removed.map((c) => [c.kind, c.level, c.code])).toEqual([['form-opened', 'confirm', 'collection_form_bot_challenge_removed']]);
    expect(kinds(withForm({ bot_challenge: false }), inquiry())).toEqual([['collection-changed', 'safe']]);
    expect(kinds(inquiry(), withForm({ bot_challenge: true }))).toEqual([['collection-changed', 'safe']]);
  });
});

describe('ボット対策の検証', () => {
  it('匿名の送信を受けるフォームは既定で必須、false だけが外す。end_user のフォームは要らず、書くと誤り', () => {
    expect(formBotChallengeOf(inquiry())).toBe(true);
    expect(formBotChallengeOf(withForm({ bot_challenge: true }))).toBe(true);
    expect(formBotChallengeOf(withForm({ bot_challenge: false }))).toBe(false);
    expect(formBotChallengeOf(survey())).toBe(false);
    expect(formProblems(withForm({ bot_challenge: false }))).toEqual([]);
    expect(formProblems(survey({ form: { submitter: 'end_user', fields: [{ key: 'q1' }], bot_challenge: true } }))).toHaveLength(1);
  });
});

describe('匿名の送信から作る未確認の人', () => {
  const EMAIL: FieldDef = { key: 'email', label: 'メールアドレス', type: 'email', audience: 'none' };
  const LEAD_WHO: FieldDef = { key: 'who', label: '回答者', type: 'end_user', audience: 'none' };
  const lead = (over: Partial<FormDef> = {}, fields: readonly FieldDef[] = [...FIELDS, EMAIL, LEAD_WHO]) => inquiry({ fields, form: { ...FORM, fields: [...FORM.fields, { key: 'email' }], ...over } });

  it('人のフィールドと送信者が書けるメールアドレスのフィールドが1つずつで、検証の要る匿名のフォームだけが人を作ること', () => {
    expect(formLeadOf(lead())).toEqual({ endUser: LEAD_WHO, email: EMAIL });
    expect(formLeadOf(lead({ create_end_user: false }))).toBeNull();
    expect(formLeadOf(lead({ bot_challenge: false }))).toBeNull();
    expect(formLeadOf(lead({}, [...FIELDS, EMAIL]))).toBeNull();
    expect(formLeadOf(lead({}, [...FIELDS, EMAIL, LEAD_WHO, { ...LEAD_WHO, key: 'agent' }]))).toBeNull();
    expect(formLeadOf(inquiry({ fields: [...FIELDS, EMAIL, LEAD_WHO] }))).toBeNull();
    expect(formLeadOf(survey())).toBeNull();
  });

  it('create_end_user を end_user のフォームに書くと誤りであること', () => {
    expect(formProblems(lead({ create_end_user: false }))).toEqual([]);
    expect(formProblems(survey({ form: { submitter: 'end_user', fields: [{ key: 'q1' }], create_end_user: true } }))).toHaveLength(1);
  });

  it('confirm_email は送信者が anyone のフォームに書け、end_user のフォームに書くと誤りであること', () => {
    expect(formProblems(lead({ confirm_email: true }))).toEqual([]);
    expect(formProblems(survey({ form: { submitter: 'end_user', fields: [{ key: 'q1' }], confirm_email: false } }))).toHaveLength(1);
  });
});
