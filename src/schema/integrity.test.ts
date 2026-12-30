import { fieldDefSchema } from './schema.ts';
import { ja } from './test/strict.ts';
import { describe, expect, it } from 'vitest';
import { diffSchema } from './changes.ts';
import { integrityProblems, LABEL_UNIQUE_KEY, labelUniqueOf, requestUniquesOf, storedUniqueDefsOf, transitionAllowed, transitionNeedsDistinct, transitionProblems, transitionTargets, uniqueDefsOf, uniqueDuplicatesOf, uniquePartOf, uniquesColumnOf, type TransitionField } from './integrity.ts';
import { isInputField, type Collection, type FieldDef } from './collection.ts';
import { parseSchema } from './schema.ts';

const ORDER: Collection = {
  id: '01900000-0000-7000-8000-000000000047', slug: 'order',
  label: '注文',
  title_field: 'code',
  fields: [
    { key: 'code', label: '番号', type: 'text' },
    { key: 'course', label: '講座', type: 'reference', to: '01900000-0000-7000-8000-000000000047' },
    { key: 'end_user', label: '人', type: 'end_user', on_delete: 'cascade', unique: true },
    { key: 'no', label: '注文番号', type: 'number', sequence: true },
  ],
  unique: [
    { key: 'code', fields: ['code'] },
    { key: 'enrollment', fields: ['course', 'end_user'] },
  ],
};

describe('一意の組', () => {
  it('エンドユーザーへの参照のフィールドの unique はフィールド ID の組', () => {
    expect(uniqueDefsOf(ORDER).map((d) => d.key)).toEqual(['code', 'enrollment', 'end_user', 'no']);
  });

  it('文字は NFKC・前後の空白・小文字で揃え、空は対象外', () => {
    const text: FieldDef = { key: 'code', label: '番号', type: 'text' };
    expect(uniquePartOf(text, ' ＡＢＣ　 1 ')).toBe('abc 1');
    expect(uniquePartOf(text, '  ')).toBeNull();
    expect(uniquePartOf({ key: 'n', label: '数', type: 'number' }, 3)).toBe('3');
    expect(uniquePartOf(text, 'abc​')).toBe('abc');
    expect(uniquePartOf(text, 'ABC', true)).toBe('ABC');
    expect(uniquePartOf({ key: 'at', label: '日時', type: 'datetime' }, '2026-01-01T09:00:00+09:00')).toBe('2026-01-01T00:00:00.000Z');
  });

  it('列 uniques は値のそろった組だけ、複数のフィールドは配列', () => {
    expect(uniquesColumnOf(ORDER, { code: 'A', course: 'c1', end_user: null })).toBe(JSON.stringify({ code: 'a', [LABEL_UNIQUE_KEY]: 'a' }));
    expect(JSON.parse(uniquesColumnOf(ORDER, { course: 'c1', end_user: 'p1' })!)).toEqual({ enrollment: '["c1","p1"]', end_user: 'p1' });
    expect(uniquesColumnOf(ORDER, {})).toBeNull();
  });

  it('表示名の組は表示名の項目だけの組で、一意の組（索引）に含めず、依頼の列 uniques は表示名の組だけ', () => {
    expect(labelUniqueOf(ORDER)).toEqual({ key: LABEL_UNIQUE_KEY, fields: ['code'] });
    expect(uniqueDefsOf(ORDER).map((d) => d.key)).not.toContain(LABEL_UNIQUE_KEY);
    expect(storedUniqueDefsOf(ORDER).at(-1)).toEqual(labelUniqueOf(ORDER));
    expect(requestUniquesOf(ORDER, ' Ａ　 b ')).toBe(JSON.stringify({ [LABEL_UNIQUE_KEY]: 'a b' }));
    expect(requestUniquesOf(ORDER, '  ')).toBeNull();
    expect(labelUniqueOf({ ...ORDER, fields: [{ key: 'n', label: '数', type: 'boolean' }] })).toBeNull();
  });

  it('重なるレコードを組ごとに返す', () => {
    const rows = [
      { id: 'a', values: { code: 'X' } },
      { id: 'b', values: { code: ' x ' } },
      { id: 'c', values: { code: 'y' } },
    ];
    expect(uniqueDuplicatesOf(ORDER, rows)).toEqual([{ collection: '01900000-0000-7000-8000-000000000047', key: 'code', ids: ['a', 'b'] }]);
  });

  it('宣言の誤り: ないフィールド、一意にできない種類、名前の重複、一覧でないコレクション', () => {
    const collection: Collection = {
      id: '01900000-0000-7000-8000-000000000073', slug: 't',
      label: 't',
      format: 'object',
      fields: [{ key: 'tags', label: '札', type: 'text', multiple: true }, { key: 'end_user', label: '人', type: 'end_user', on_delete: 'cascade', unique: true }],
      unique: [{ key: 'end_user', fields: ['tags'] }, { key: 'x', fields: ['nope'] }],
    };
    expect(integrityProblems(collection).map(ja)).toEqual([
      'コレクション t の一意の組は一覧のコレクションだけ',
      'コレクション t の一意の組 end_user の名前が重複（人への参照のフィールドの unique と連番はフィールド ID が名前）',
      expect.stringContaining('フィールド tags（text）は一意にできない'),
      'コレクション t の一意の組 x: フィールド nope が最上位にない',
    ]);
  });

  it('スキーマの検査を通り、組の追加は確認の変更', () => {
    const schema = parseSchema({ collections: [ORDER] });
    const before = parseSchema({ collections: [{ ...ORDER, unique: undefined }] });
    expect(diffSchema(before, schema).map((c) => [c.kind, c.level])).toEqual([['constraint-tightened', 'confirm']]);
    expect(diffSchema(schema, before).map((c) => [c.kind, c.level])).toEqual([['collection-changed', 'safe']]);
  });
});

describe('連番', () => {
  it('入力の対象外で、必須とまとまりの中は拒む', () => {
    expect(isInputField(ORDER.fields[3]!)).toBe(false);
    const collection: Collection = {
      id: '01900000-0000-7000-8000-000000000073', slug: 't',
      label: 't',
      fields: [{ key: 'no', label: '番号', type: 'number', sequence: true, required: 'save' }, { key: 'g', label: 'まとまり', type: 'object', fields: [{ key: 'n', label: '番号', type: 'number', sequence: true }] }],
    };
    expect(integrityProblems(collection).map(ja)).toEqual(['コレクション t のフィールド no: 連番は必須・計算・条件を持たない（作成のときに振る）', 'コレクション t のフィールド g.n: 連番はまとまりの中に置かない']);
  });
});

describe('遷移', () => {
  const STATUS: FieldDef = {
    key: 'status',
    label: '状態',
    type: 'select',
    options: [
      { value: 'applied', label: '申込' },
      { value: 'enrolled', label: '受講中' },
      { value: 'cancelled', label: '取り消し' },
    ],
    transitions: [
      { from: ['applied'], to: 'enrolled', by: { roles: ['staff'], apps: ['payments'] } },
      { from: ['applied', 'enrolled'], to: 'cancelled', by: { self: true, roles: ['staff'] } },
      { from: [null], to: 'enrolled', by: { roles: ['admin'] } },
      { from: [null], to: 'applied' },
    ],
  };
  const field = STATUS as TransitionField;

  it('宣言の遷移と移せる者だけを許し、変わらない値は常に許し、作成は from の null の遷移だけを許すこと', () => {
    expect(transitionAllowed(field, 'applied', 'enrolled', { kind: 'account', role: 'staff', permissions: [] })).toBe(true);
    expect(transitionAllowed(field, 'applied', 'enrolled', { kind: 'app', app: 'payments', permissions: [] })).toBe(true);
    expect(transitionAllowed(field, 'applied', 'enrolled', { kind: 'self' })).toBe(false);
    expect(transitionAllowed(field, 'cancelled', 'applied', { kind: 'account', role: 'staff', permissions: [] })).toBe(false);
    expect(transitionAllowed(field, 'enrolled', 'enrolled', { kind: 'self' })).toBe(true);
    expect(transitionAllowed(field, null, 'applied', { kind: 'self' })).toBe(true);
    expect(transitionAllowed(field, null, 'enrolled', { kind: 'account', role: 'staff', permissions: [] })).toBe(false);
    expect(transitionAllowed(field, null, 'cancelled', { kind: 'self' })).toBe(false);
    expect(transitionAllowed(field, 'cancelled', 'applied', { kind: 'system' })).toBe(true);
    expect(transitionTargets(field, 'applied', { kind: 'self' })).toEqual(['cancelled']);
  });

  it('状態の項目は選択肢に分類が要り、by のない遷移は誰でも移せる（遷移のない移り先は拒む）', () => {
    const task = (category: unknown) => ({ collections: [{ id: '01900000-0000-7000-8000-000000000074', slug: 'task', label: '作業', fields: [{ key: 'state', label: '状態', type: 'status', options: [{ value: 'open', label: '未着手', category }, { value: 'done', label: '完了', category: 'done' }], transitions: [{ from: [null], to: 'open' }, { from: ['open'], to: 'done' }] }] }] });
    const fieldOf = (category: unknown) => task(category).collections[0]!.fields[0];
    expect([fieldDefSchema.safeParse(fieldOf(undefined)).success, fieldDefSchema.safeParse(fieldOf('waiting')).success, fieldDefSchema.safeParse(fieldOf('todo')).success]).toEqual([false, false, true]);
    const state = parseSchema(task('todo')).collections[0]!.fields[0] as TransitionField;
    expect(transitionAllowed(state, 'open', 'done', { kind: 'self' })).toBe(true);
    expect(transitionAllowed(state, 'done', 'open', { kind: 'account', role: 'admin', permissions: [] })).toBe(false);
    expect(transitionProblems(parseSchema(task('todo')).collections[0]!)).toEqual([]);
  });

  it('distinct: 主体の指定がなくても移せる者に数え、許す遷移のすべてが distinct のときだけ別の主体の確認が要る。作成の遷移には指定できない', () => {
    const distinct: TransitionField = { ...field, transitions: [{ from: [null], to: 'applied' }, { from: ['applied'], to: 'enrolled', by: { distinct: true } }, { from: ['applied'], to: 'cancelled', by: { roles: ['staff'], distinct: true } }, { from: ['applied'], to: 'cancelled', by: { self: true } }] };
    const staff = { kind: 'account', role: 'staff', permissions: [] } as const;
    expect(transitionAllowed(distinct, 'applied', 'enrolled', staff)).toBe(true);
    expect(transitionNeedsDistinct(distinct, 'applied', 'enrolled', staff)).toBe(true);
    expect(transitionNeedsDistinct(distinct, 'applied', 'cancelled', staff)).toBe(true);
    expect(transitionNeedsDistinct(distinct, 'applied', 'cancelled', { kind: 'self' })).toBe(false);
    expect(transitionNeedsDistinct(distinct, 'applied', 'enrolled', { kind: 'system' })).toBe(false);
    expect(transitionProblems({ id: '01900000-0000-7000-8000-000000000073', slug: 't', label: 't', fields: [distinct] })).toEqual([]);
    const created: Collection = { id: '01900000-0000-7000-8000-000000000073', slug: 't', label: 't', fields: [{ ...field, transitions: [{ from: [null], to: 'applied', by: { distinct: true } }] }] };
    expect(transitionProblems(created).map(ja)).toEqual(['コレクション t のフィールド status の遷移 1: 作成の遷移に distinct は指定できない']);
  });

  it('permissions: アプリが定義する権限を持つ主体だけが移せる。名前は @app:<アプリの ID>:<key> の形', () => {
    const approve = '@app:01900000-0000-7000-8000-000000000090:approve';
    const gated: TransitionField = { ...field, transitions: [{ from: [null], to: 'applied' }, { from: ['applied'], to: 'enrolled', by: { permissions: [approve] } }] };
    expect(transitionAllowed(gated, 'applied', 'enrolled', { kind: 'account', role: 'staff', permissions: [approve] })).toBe(true);
    expect(transitionAllowed(gated, 'applied', 'enrolled', { kind: 'account', role: 'staff', permissions: [] })).toBe(false);
    expect(transitionAllowed(gated, 'applied', 'enrolled', { kind: 'app', app: '01900000-0000-7000-8000-000000000090', permissions: [approve] })).toBe(true);
    expect(transitionAllowed(gated, 'applied', 'enrolled', { kind: 'self' })).toBe(false);
    expect(transitionProblems({ id: '01900000-0000-7000-8000-000000000073', slug: 't', label: 't', fields: [gated] })).toEqual([]);
    const bad: Collection = { id: '01900000-0000-7000-8000-000000000073', slug: 't', label: 't', fields: [{ ...field, transitions: [{ from: [null], to: 'applied' }, { from: ['applied'], to: 'enrolled', by: { permissions: ['approve'] } }] }] };
    expect(transitionProblems(bad).map(ja)).toEqual(['コレクション t のフィールド status の遷移 2: 権限 approve がアプリが定義する権限の名前（@app:アプリの ID:キー）の形でない']);
  });

  it('fields: レコードのアカウントの項目が指す主体だけが移せ、項目は最上位のアカウントの項目であること', () => {
    const byField: TransitionField = { ...field, transitions: [{ from: [null], to: 'applied' }, { from: ['applied'], to: 'enrolled', by: { fields: ['approver'], distinct: true } }] };
    expect(transitionAllowed(byField, 'applied', 'enrolled', { kind: 'account', role: 'staff', permissions: [], fields: ['approver'] })).toBe(true);
    expect(transitionAllowed(byField, 'applied', 'enrolled', { kind: 'account', role: 'staff', permissions: [], fields: ['owner'] })).toBe(false);
    expect(transitionAllowed(byField, 'applied', 'enrolled', { kind: 'account', role: 'admin', permissions: [] })).toBe(false);
    expect(transitionAllowed(byField, 'applied', 'enrolled', { kind: 'self' })).toBe(false);
    const fields: FieldDef[] = [{ key: 'approver', label: '承認者', type: 'account' }, { key: 'note', label: 'メモ', type: 'text' }, byField];
    expect(transitionProblems({ id: '01900000-0000-7000-8000-000000000073', slug: 't', label: 't', fields })).toEqual([]);
    const bad: Collection = { id: '01900000-0000-7000-8000-000000000073', slug: 't', label: 't', fields: [fields[1]!, { ...field, transitions: [{ from: [null], to: 'applied' }, { from: ['applied'], to: 'enrolled', by: { fields: ['note'] } }] }] };
    expect(transitionProblems(bad).map(ja)).toEqual(['コレクション t のフィールド status の遷移 2: by.fields の note が最上位のアカウントの項目でない']);
  });

  it('作成の遷移のない保存した版の項目は、読み込みで初期値への作成の遷移を先頭に持つこと', () => {
    const stored = { collections: [{ id: '01900000-0000-7000-8000-000000000073', slug: 't', label: 't', fields: [{ ...STATUS, initial: 'enrolled', transitions: [{ from: ['applied'], to: 'enrolled' }] }] }] };
    const read = parseSchema(stored).collections[0]!.fields[0] as TransitionField;
    expect(read.transitions).toEqual([{ from: [null], to: 'enrolled' }, { from: ['applied'], to: 'enrolled' }]);
    expect(transitionProblems(parseSchema(stored).collections[0]!)).toEqual([]);
    const current = parseSchema({ collections: [{ ...stored.collections[0]!, fields: [STATUS] }] });
    expect((current.collections[0]!.fields[0] as TransitionField).transitions).toBe(STATUS.type === 'select' ? STATUS.transitions : undefined);
  });

  it('宣言の誤りと、遷移の変更は確認の変更', () => {
    const bad: Collection = { id: '01900000-0000-7000-8000-000000000073', slug: 't', label: 't', fields: [{ ...field, transitions: [{ from: ['nope'], to: 'gone', by: {} }] }] };
    expect(transitionProblems(bad).map(ja)).toEqual(['コレクション t のフィールド status: 初期値 applied へ移る作成の遷移（from に null）がない', 'コレクション t のフィールド status の遷移 1: 移る先 gone が選択肢にない', 'コレクション t のフィールド status の遷移 1: 移る前の値 nope が選択肢にない', 'コレクション t のフィールド status の遷移 1: 移せる者がない']);
    const plain = parseSchema({ collections: [{ id: '01900000-0000-7000-8000-000000000073', slug: 't', label: 't', fields: [{ ...STATUS, transitions: undefined }] }] });
    const next = parseSchema({ collections: [{ id: '01900000-0000-7000-8000-000000000073', slug: 't', label: 't', fields: [STATUS] }] });
    expect(diffSchema(plain, next).map((c) => [c.kind, c.level])).toEqual([['constraint-tightened', 'confirm'], ['field-changed', 'safe']]);
  });
});
