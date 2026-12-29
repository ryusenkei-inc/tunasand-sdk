import { describe, expect, it } from 'vitest';
import { MAX_CASCADE_DEPTH, parseSchema, ruleIssues, undeclaredDeleteProblems, validateSchemaForSave } from './schema.ts';
import { ja, strictSchema } from './test/strict.ts';

describe('parseSchema の予約の名前とまとまりの中の宣言', () => {
  const collection = (fields: unknown[], extra: Record<string, unknown> = {}) => ({ collections: [{ id: '01900000-0000-7000-8000-000000000044', slug: 'note', label: 'ノート', fields, ...extra }] });
  const text = (key: string) => ({ key, label: key, type: 'text' });

  it('公開の管理の旧い名前 publishing は、どの値でも拒む（捨てると下書きが公開される）', () => {
    for (const publishing of ['none', 'draft', 'review']) expect(() => strictSchema(collection([text('title')], { publishing }))).toThrow('publication に改める');
  });

  it('システムの値は_つきのため、id、status、or などの名前も項目と被参照の件数の key に使えること', () => {
    for (const key of ['id', 'slug', 'updated_at', 'created_at', 'created_by', 'uses', 'owned', 'or', 'and', 'not']) expect(strictSchema(collection([text(key)])).collections[0]!.fields[0]!.key).toBe(key);
    expect(strictSchema(collection([text('status')], { publication: true })).collections[0]!.fields[0]!.key).toBe('status');
    const self = { key: 'parent', label: '親', type: 'reference', to: '01900000-0000-7000-8000-000000000044' };
    expect(strictSchema(collection([self], { counts: [{ key: 'id', from: '01900000-0000-7000-8000-000000000044', field: 'parent' }] })).collections[0]!.counts).toHaveLength(1);
  });

  it('参照先がスキーマにない参照の項目は、コレクションとフィールドの表示名で拒む（内部の名前を画面に出さない）', () => {
    const missing = { key: 'student', label: '受講する人', type: 'reference', to: 'student' };
    expect(() => strictSchema(collection([missing]))).toThrow('コレクション ノート のフィールド 受講する人 の参照先がスキーマにない');
    expect(() => strictSchema(collection([{ key: 'box', label: '箱', type: 'object', fields: [missing] }]))).toThrow('のフィールド 受講する人 の参照先');
  });

  it('まとまりの中の決まる値・参照先で固定は拒否', () => {
    const select = { key: 'kind', label: '種類', type: 'select', options: [{ value: 'a', label: 'A' }] };
    const derived = { ...select, key: 'auto', derive: { from: 'kind', map: { a: 'a' }, otherwise: 'a' } };
    expect(() => strictSchema(collection([{ key: 'box', label: '箱', type: 'object', fields: [select, derived] }]))).toThrow(/box\.auto/);
    expect(strictSchema(collection([select, derived])).collections[0]!.fields).toHaveLength(2);
  });
});

describe('parseSchema の表示名のフィールド', () => {
  const body = { key: 'body', label: '本文', type: 'rich_text', profile: { headings: [2], marks: [], components: [] } };
  const fields = [
    { key: 'kicker', label: '見出しの上', type: 'text' },
    { key: 'title', label: 'タイトル', type: 'text' },
    { key: 'tags', label: 'タグ', type: 'text', multiple: true },
    { key: 'clip', label: '動画', type: 'file', accept: ['video'] },
    { key: 'cover', label: '表紙', type: 'file', accept: ['image'] },
    { key: 'lead', label: 'リード', type: 'long_text' },
    { key: 'on', label: '日付', type: 'date' },
    { key: 'box', label: '箱', type: 'object', fields: [{ key: 'inner', label: '中', type: 'text' }] },
    body,
  ];
  const schemaOf = (title_field: string) => ({ collections: [{ id: '01900000-0000-7000-8000-000000000044', slug: 'note', label: 'ノート', title_field, fields }] });

  it('最上位の入力する1つの文字のフィールドを指す表示名のフィールドを保持すること', () => {
    expect(strictSchema(schemaOf('title')).collections[0]!.title_field).toBe('title');
  });

  it('ないフィールド・まとまりの中・文字でないフィールド・複数のフィールドを指す表示名のフィールドは拒否すること', () => {
    expect(() => strictSchema(schemaOf('missing'))).toThrow(/表示名のフィールド: フィールド missing が最上位にない/);
    expect(() => strictSchema(schemaOf('inner'))).toThrow(/最上位にない/);
    expect(() => strictSchema(schemaOf('tags'))).toThrow(/表示名のフィールド: フィールド tags（text）は入力する1つの文字のフィールドでない/);
    expect(() => strictSchema(schemaOf('on'))).toThrow(/フィールド on（date）/);
  });

  it('最上位の1つの画像のフィールドを指すサムネイルのフィールドを保持し、ほかは拒否すること', () => {
    const withImage = (image_field: string) => ({ collections: [{ ...schemaOf('title').collections[0]!, image_field }] });
    expect(strictSchema(withImage('cover')).collections[0]!.image_field).toBe('cover');
    expect(() => strictSchema(withImage('missing'))).toThrow(/サムネイルのフィールド: フィールド missing が最上位にない/);
    expect(() => strictSchema(withImage('clip'))).toThrow(/サムネイルのフィールド: フィールド clip（file）は1つの画像のフィールドでない/);
    expect(() => strictSchema(withImage('title'))).toThrow(/フィールド title（text）/);
  });
});

describe('parseSchema の本文の部品の宣言', () => {
  const body = (components: string[]) => ({ key: 'body', label: '本文', type: 'rich_text', profile: { headings: [2], marks: [], components } });
  const judge = { name: 'Judge', label: '判定', props: { type: 'object', properties: {} } };

  it('宣言を保持し、本文のフィールドの部品はコアの部品か宣言にある名前だけ', () => {
    expect(strictSchema({ components: [judge], collections: [{ id: '01900000-0000-7000-8000-000000000044', slug: 'note', label: 'ノート', fields: [body(['Judge', 'gallery'])] }] }).components).toEqual([judge]);
    expect(() => strictSchema({ collections: [{ id: '01900000-0000-7000-8000-000000000044', slug: 'note', label: 'ノート', fields: [body(['Judge'])] }] })).toThrow('コレクション note の本文のフィールド body の部品 Judge がコアの部品にも宣言 components にもない');
    expect(() => strictSchema({ components: [{ ...judge, name: 'gallery' }], collections: [] })).toThrow('コアの部品・予約の名前と重複');
  });
});

describe('parseSchema の名前のついた装飾の一覧', () => {
  const ID = '01900000-0000-7000-8000-000000000044';
  const ROSE = { name: 'is-rose', label: 'ローズ' };
  const MUTED = { name: 'is-muted', label: 'グレー' };
  const body = (key: string, styles: unknown) => ({ key, label: '本文', type: 'rich_text', profile: { headings: [2], marks: [], components: [], text_style: { styles } } });
  const schemaOf = (fields: unknown[], text_styles?: unknown) => ({ ...(text_styles !== undefined && { text_styles }), collections: [{ id: ID, slug: 'note', label: 'ノート', fields }] });

  it('一覧はスキーマに1つ、項目は使えるか（true）だけ', () => {
    expect(strictSchema(schemaOf([body('body', true)], [ROSE])).text_styles).toEqual([ROSE]);
    expect(() => strictSchema(schemaOf([], [ROSE, ROSE]))).toThrow('名前のついた装飾 is-rose が text_styles に重複');
  });

  it('項目ごとの一覧（旧い形）: 読み込みでスキーマの一覧に移し、保存の検査は拒否', () => {
    const old = schemaOf([body('body', [ROSE, MUTED]), body('lead', [ROSE])], [MUTED]);
    const read = parseSchema(old);
    expect(read.text_styles).toEqual([MUTED, ROSE]);
    expect(read.collections[0]!.fields.map((f) => (f as { profile: { text_style: unknown } }).profile.text_style)).toEqual([{ styles: true }, { styles: true }]);
    expect(ruleIssues(old as never).map((i) => ja(i.message))).toEqual(['body', 'lead'].map((f) => `コレクション note の本文のフィールド ${f} の装飾の一覧: 一覧はスキーマの text_styles に置き、フィールドの text_style.styles は true にする`));
    const current = schemaOf([body('body', true)], [ROSE]);
    expect(parseSchema(current)).toBe(current);
  });
});

describe('parseSchema のエンドユーザーの出し分けの宣言', () => {
  const course = { id: '01900000-0000-7000-8000-000000000028', slug: 'course', label: 'コース', fields: [{ key: 'name', label: '名前', type: 'text' }] };
  const lesson = (fields: unknown[], entitlement?: string) => ({ collections: [course, { id: '01900000-0000-7000-8000-000000000035', slug: 'lesson', label: '教材', ...(entitlement && { entitlement }), fields }] });
  const ref = { key: 'courses', label: 'コース', type: 'reference', to: '01900000-0000-7000-8000-000000000028', multiple: true };

  it('最上位のアクセス権のフィールドと、参照のフィールドを指す必要な権利を保持', () => {
    const parsed = strictSchema(lesson([ref, { key: 'video', label: '動画', type: 'text', audience: 'entitled' }], 'courses')).collections[1]!;
    expect(parsed.entitlement).toBe('courses');
    expect(parsed.fields[1]).toEqual({ key: 'video', label: '動画', type: 'text', audience: 'entitled' });
  });

  it('旧い名前 grant は黙って捨てずに拒む（捨てると要る権利のないコレクションとして保存され、エンドユーザーの出し分けが外れる）', () => {
    expect(() => strictSchema({ collections: [course, { id: '01900000-0000-7000-8000-000000000035', slug: 'lesson', label: '教材', grant: 'courses', fields: [ref] }] })).toThrow('entitlement に改名');
  });

  it('参照でないフィールドとスタッフの参照を指す必要な権利は拒否', () => {
    expect(() => strictSchema(lesson([{ key: 'title', label: '題', type: 'text' }], 'title'))).toThrow('コレクション lesson の必要な権利 title: 最上位の公開かアクセス権の参照のフィールドでない');
    expect(() => strictSchema(lesson([{ ...ref, audience: 'none' }], 'courses'))).toThrow('必要な権利 courses');
    expect(() => strictSchema(lesson([ref], 'missing'))).toThrow('必要な権利 missing');
  });

  it('非公開のコレクションは公開の管理なし・リスト形式・ページなし・必要な権利なしだけ', () => {
    const endUser = (extra: Record<string, unknown>) => ({ collections: [course, { id: '01900000-0000-7000-8000-000000000029', slug: 'end_user', label: '人', private: true, fields: [{ key: 'name', label: '名前', type: 'text' }, ref], ...extra }] });
    expect(strictSchema(endUser({})).collections[1]!.private).toBe(true);
    expect(() => strictSchema(endUser({ publication: true }))).toThrow('コレクション end_user は非公開のコレクション: 公開の管理なしにする');
    expect(() => strictSchema(endUser({ format: 'object' }))).toThrow('コレクション end_user は非公開のコレクション: オブジェクト形式にしない');
    expect(() => strictSchema(endUser({ entitlement: 'courses' }))).toThrow('コレクション end_user は非公開のコレクション: 必要な権利を付けない');
  });
});

describe('parseSchema の提供の範囲', () => {
  const collection = (fields: unknown[]) => ({ collections: [{ id: '01900000-0000-7000-8000-000000000020', slug: 'booking', label: '予約', fields }] });
  const endUser = (extra: Record<string, unknown> = {}) => ({ key: 'guest', label: '客', type: 'end_user', ...extra });

  it('提供の範囲を書き込む: 宣言は宣言のまま、エンドユーザーへの参照のフィールドは none、ほかは public、まとまりの中は宣言だけ', () => {
    const [f] = strictSchema(collection([{ key: 'g', label: 'G', type: 'object', fields: [{ key: 'a', label: 'A', type: 'text', audience: 'none' }, { key: 'b', label: 'B', type: 'text' }] }])).collections[0]!.fields;
    expect(f).toEqual({ key: 'g', label: 'G', type: 'object', audience: 'public', fields: [{ key: 'a', label: 'A', type: 'text', audience: 'none' }, { key: 'b', label: 'B', type: 'text' }] });
    const fields = strictSchema(collection([endUser(), { key: 'memo', label: 'メモ', type: 'text', audience: 'none' }])).collections[0]!.fields;
    expect(fields.map((x) => x.audience)).toEqual(['none', 'none']);
  });

  it('本人のフラグと本人のフィールド', () => {
    const fields = strictSchema(collection([endUser({ self: true, audience: 'self' }), { key: 'note', label: '要望', type: 'long_text', audience: 'self' }])).collections[0]!.fields;
    expect(fields.map((x) => x.audience)).toEqual(['self', 'self']);
    expect(() => strictSchema(collection([endUser(), { key: 'note', label: '要望', type: 'long_text', audience: 'self' }]))).toThrow('本人のフラグ self を付けた人への参照のフィールドが要る');
    expect(() => strictSchema(collection([endUser({ audience: 'public' })]))).toThrow('人への参照のフィールドの提供の範囲は本人かメンバー');
  });

  it('まとまりの中は外側と同じかスタッフ', () => {
    expect(() => strictSchema(collection([{ key: 'g', label: 'G', type: 'object', audience: 'none', fields: [{ key: 'a', label: 'A', type: 'text', audience: 'public' }] }]))).toThrow('フィールド g.a: まとまりの中の提供の範囲は外側と同じかメンバー');
    expect(() => strictSchema(collection([{ key: 'g', label: 'G', type: 'object', fields: [{ key: 'a', label: 'A', type: 'text', audience: 'entitled' }] }]))).toThrow('フィールド g.a');
  });
});

describe('parseSchema の指す先が消えたときの扱い on_delete', () => {
  const text = (key: string, extra: Record<string, unknown> = {}) => ({ key, label: key, type: 'text', ...extra });
  const endUser = (extra: Record<string, unknown> = {}) => ({ key: 'end_user', label: '人', type: 'end_user', on_delete: 'cascade', ...extra });
  // 試験の名前（id の欄）はスラッグにし、id は名前ごとの UUID
  const ids = new Map<string, string>();
  const testCollectionId = (name: string): string => ids.get(name) ?? ids.set(name, crypto.randomUUID()).get(name)!;
  const ref = (to: string, extra: Record<string, unknown> = {}) => ({ key: `to_${to}`, label: to, type: 'reference', to: testCollectionId(to), ...extra });
  const schemaOf = (...collections: { id: string; slug?: string; fields: unknown[] }[]) => ({ collections: collections.map((t) => ({ label: t.id, slug: t.id, ...t, id: testCollectionId(t.id) })) });

  it('エンドユーザーへの参照のフィールドの宣言と anonymize のフィールドを保持し、宣言のない旧い版は宣言なしのまま読む', () => {
    const parsed = strictSchema(schemaOf({ id: 'review', fields: [text('name'), text('stripe', { external_id: true }), endUser({ on_delete: 'anonymize', anonymize: ['name'] })] }));
    expect(parsed.collections[0]!.fields[2]).toMatchObject({ on_delete: 'anonymize', anonymize: ['name'] });
    expect(parsed.collections[0]!.fields[1]).toMatchObject({ external_id: true });
    expect(strictSchema(schemaOf({ id: 'profile', fields: [{ key: 'end_user', label: '人', type: 'end_user' }] })).collections[0]!.fields[0]).not.toHaveProperty('on_delete');
  });

  it('エンドユーザーへの参照のフィールドに restrict、必須項目に clear・anonymize、anonymize の誤りは拒否', () => {
    expect(() => strictSchema(schemaOf({ id: 'a', fields: [endUser({ on_delete: 'restrict' })] }))).toThrow('人への参照のフィールドに restrict は使えない');
    expect(() => strictSchema(schemaOf({ id: 'a', fields: [endUser({ on_delete: 'clear', required: 'save' })] }))).toThrow('必須項目に on_delete clear は使えない');
    expect(() => strictSchema(schemaOf({ id: 'b', fields: [text('t')] }, { id: 'a', fields: [ref('b', { on_delete: 'anonymize', required: 'submit' })] }))).toThrow('必須項目に on_delete anonymize は使えない');
    expect(() => strictSchema(schemaOf({ id: 'a', fields: [text('name'), endUser({ anonymize: ['name'] })] }))).toThrow('on_delete が anonymize のときだけ');
    expect(() => strictSchema(schemaOf({ id: 'a', fields: [endUser({ on_delete: 'anonymize', anonymize: ['nope'] })] }))).toThrow('anonymize のフィールド nope が同じコレクションの最上位にない');
    expect(() => strictSchema(schemaOf({ id: 'a', fields: [text('name', { required: 'save' }), endUser({ on_delete: 'anonymize', anonymize: ['name'] })] }))).toThrow('anonymize のフィールド name は必須項目');
  });

  it('まとまりの中の参照の on_delete は最上位と同じ規則（anonymize の項目は最上位、cascade の循環にも数える）', () => {
    const box = (...fields: unknown[]) => ({ key: 'box', label: '箱', type: 'object', multiple: true, fields });
    const parsed = strictSchema(schemaOf({ id: 'b', fields: [text('t')] }, { id: 'a', fields: [text('name'), box(ref('b', { on_delete: 'anonymize', anonymize: ['name'] }))] }));
    expect(parsed.collections[1]!.fields[1]).toMatchObject({ fields: [{ on_delete: 'anonymize', anonymize: ['name'] }] });
    expect(() => strictSchema(schemaOf({ id: 'b', fields: [text('t')] }, { id: 'a', fields: [box(ref('b', { on_delete: 'clear', required: 'save' }))] }))).toThrow('フィールド box.to_b: 必須項目に on_delete clear は使えない');
    expect(() => strictSchema(schemaOf({ id: 'b', fields: [text('t')] }, { id: 'a', fields: [box(ref('b', { on_delete: 'anonymize', anonymize: ['nope'] }))] }))).toThrow('anonymize のフィールド nope が同じコレクションの最上位にない');
    expect(() => strictSchema(schemaOf({ id: 'a', fields: [ref('b', { on_delete: 'cascade' })] }, { id: 'b', fields: [box(ref('a', { on_delete: 'cascade' }))] }))).toThrow(/循環: a → b → a|循環: b → a → b/);
  });

  it('cascade の循環と深さの上限を拒否', () => {
    expect(() => strictSchema(schemaOf({ id: 'comment', fields: [ref('comment', { on_delete: 'cascade' })] }))).toThrow('on_delete cascade が循環: comment → comment');
    expect(() => strictSchema(schemaOf({ id: 'a', fields: [ref('b', { on_delete: 'cascade' })] }, { id: 'b', fields: [ref('a', { on_delete: 'cascade' })] }))).toThrow(/循環: a → b → a|循環: b → a → b/);
    const chain = (n: number) => schemaOf({ id: 't1', fields: [endUser()] }, ...Array.from({ length: n - 1 }, (_, i) => ({ id: `t${i + 2}`, fields: [ref(`t${i + 1}`, { on_delete: 'cascade' })] })));
    expect(strictSchema(chain(MAX_CASCADE_DEPTH)).collections).toHaveLength(MAX_CASCADE_DEPTH);
    expect(() => strictSchema(chain(MAX_CASCADE_DEPTH + 1))).toThrow(`深さ ${MAX_CASCADE_DEPTH + 1} が上限`);
  });

  it('追加の依頼は複数の参照の項目だけ（単数の参照は拒否）', () => {
    const tag = { id: 'tag', fields: [{ key: 'label', label: '名前', type: 'text' }] };
    expect(() => strictSchema(schemaOf(tag, { id: 'post', fields: [ref('tag', { requests: true })] }))).toThrow('追加の依頼は複数の参照の項目だけに付けられる');
    expect(() => strictSchema(schemaOf(tag, { id: 'post', fields: [ref('tag', { requests: true, multiple: true })] }))).not.toThrow();
  });

  it('人から cascade でたどれるコレクションを restrict で指す参照を拒否（たどれないコレクションは可）', () => {
    const profile = { id: 'profile', fields: [endUser()] };
    expect(() => strictSchema(schemaOf(profile, { id: 'post', fields: [ref('profile', { on_delete: 'restrict' })] }))).toThrow('人から cascade でたどれるコレクション profile を restrict で指せない');
    expect(() => strictSchema(schemaOf(profile, { id: 'like', fields: [ref('profile', { on_delete: 'cascade' })] }, { id: 'post', fields: [ref('like', { on_delete: 'restrict' })] }))).toThrow('コレクション like を restrict で指せない');
    expect(strictSchema(schemaOf({ id: 'course', fields: [text('t')] }, { id: 'episode', fields: [ref('course', { on_delete: 'restrict' })] })).collections).toHaveLength(2);
  });

  it('読み込みの経路は保存済みの版がすでに持ちうる形を拒まない（宣言のないエンドユーザーへの参照のフィールド、オブジェクト形式のコレクションのエンドユーザーへの参照のフィールド）', () => {
    const stored = { collections: [{ id: '01900000-0000-7000-8000-000000000079', slug: 'top', label: 'T', format: 'object', fields: [{ key: 'owner', label: '持ち主', type: 'end_user' }] }, { id: '01900000-0000-7000-8000-000000000015', slug: 'answer', label: 'A', fields: [{ key: 'end_user', label: '人', type: 'end_user', unique: true }] }] };
    expect(strictSchema(stored).collections).toHaveLength(2);
  });

  it('参照の cascade でたどるコレクションの本人のエンドユーザーへの参照のフィールド、オブジェクト形式のコレクションのエンドユーザーへの参照のフィールド（保存の経路）、件数の下限のある参照の clear を拒否', () => {
    const lesson = { id: 'lesson', fields: [endUser({ key: 'organizer' })] };
    expect(() => strictSchema(schemaOf(lesson, { id: 'enrollment', fields: [ref('lesson', { on_delete: 'cascade' }), endUser({ key: 'student', self: true, audience: 'self' })] }))).toThrow('参照の cascade でたどるコレクションに本人への参照のフィールドは置けない');
    expect(strictSchema(schemaOf(lesson, { id: 'enrollment', fields: [ref('lesson', { on_delete: 'clear' }), endUser({ key: 'student', self: true, audience: 'self' })] })).collections).toHaveLength(2);
    const top = strictSchema({ collections: [{ id: '01900000-0000-7000-8000-000000000079', slug: 'top', label: 'T', format: 'object', fields: [endUser()] }] });
    expect(undeclaredDeleteProblems(top, { collections: [] }).map(ja)).toEqual(['コレクション top のフィールド end_user: オブジェクト形式のコレクションに人への参照のフィールドを置かない（バージョン履歴を人の削除で扱えないため）']);
    expect(undeclaredDeleteProblems(top, top).map(ja)).toEqual([]);
    expect(() => strictSchema(schemaOf({ id: 'b', fields: [text('t')] }, { id: 'a', fields: [ref('b', { multiple: true, min_items: 1, on_delete: 'clear' })] }))).toThrow('件数の下限のある参照に on_delete clear は使えない');
  });

  it('保存の経路の宣言の必須: エンドユーザーへの参照のフィールドの宣言なしと、たどれるコレクションを指す宣言のない参照', () => {
    const json = schemaOf({ id: 'answer', fields: [{ key: 'end_user', label: '人', type: 'end_user' }] }, { id: 'profile', fields: [endUser()] }, { id: 'post', fields: [ref('profile'), { key: 'box', label: '箱', type: 'object', fields: [ref('profile')] }] });
    expect(undeclaredDeleteProblems(strictSchema(json), { collections: [] }).map(ja)).toEqual([
      'コレクション answer のフィールド end_user: 人への参照のフィールドは on_delete（cascade・anonymize・clear）を宣言する',
      'コレクション post のフィールド to_profile: 人から cascade でたどれるコレクション profile を指す参照は on_delete を宣言する',
      'コレクション post のフィールド box.to_profile: 人から cascade でたどれるコレクション profile を指す参照は on_delete を宣言する',
    ]);
    const declared = schemaOf({ id: 'profile', fields: [endUser({ on_delete: 'clear' })] }, { id: 'post', fields: [ref('profile')] });
    expect(undeclaredDeleteProblems(strictSchema(declared), { collections: [] }).map(ja)).toEqual([]);
    const old = strictSchema(schemaOf({ id: 'answer', fields: [{ key: 'end_user', label: '人', type: 'end_user' }] }));
    expect(undeclaredDeleteProblems(old, old).map(ja)).toEqual([]);
    const relabeled = strictSchema(schemaOf({ id: 'answer', fields: [{ key: 'end_user', label: '回答した人', type: 'end_user' }] }));
    expect(undeclaredDeleteProblems(relabeled, old).map(ja)).toEqual(['コレクション answer のフィールド end_user: 人への参照のフィールドは on_delete（cascade・anonymize・clear）を宣言する']);
  });

  it('保存の経路の宣言の必須: コレクションを object に変えたコレクションのエンドユーザーへの参照のフィールドは変えたとみなし、スラッグの変更だけでは宣言を求めない', () => {
    const list = strictSchema({ collections: [{ id: '01900000-0000-7000-8000-000000000079', slug: 'top', label: 'T', fields: [endUser({ on_delete: 'clear' })] }] });
    const object = strictSchema({ collections: [{ id: '01900000-0000-7000-8000-000000000079', slug: 'top', label: 'T', format: 'object', fields: [endUser({ on_delete: 'clear' })] }] });
    expect(undeclaredDeleteProblems(object, list).map(ja)).toEqual(['コレクション top のフィールド end_user: オブジェクト形式のコレクションに人への参照のフィールドを置かない（バージョン履歴を人の削除で扱えないため）']);
    const old = strictSchema(schemaOf({ id: 'answer', fields: [{ key: 'end_user', label: '人', type: 'end_user' }] }));
    expect(undeclaredDeleteProblems(strictSchema(schemaOf({ id: 'answer', slug: 'reply', fields: [{ key: 'end_user', label: '人', type: 'end_user' }] })), old).map(ja)).toEqual([]);
    expect(undeclaredDeleteProblems(strictSchema(schemaOf({ id: 'reply', fields: [{ key: 'end_user', label: '人', type: 'end_user' }] })), old).map(ja)).toHaveLength(1);
  });
});

describe('保存の表示名のフィールドの推測', () => {
  const newFieldId = (() => {
    let n = 0;
    return () => `01900000-0000-7000-8000-${(++n).toString(16).padStart(12, '0')}`;
  })();
  const note = (extra: Record<string, unknown> = {}) => ({ id: '01900000-0000-7000-8000-000000000044', slug: 'note', label: 'ノート', fields: [{ key: 'count', label: '数', type: 'number', audience: 'public' }, { key: 'name', label: '名前', type: 'text', audience: 'public' }, { key: 'photo', label: '写真', type: 'file', accept: ['image'], audience: 'public' }], ...extra });

  it('新しいコレクションに title_field と image_field がなければ推測を書いて保存すること', () => {
    const saved = validateSchemaForSave({ collections: [] }, { collections: [note()] }, { newFieldId });
    expect(saved.ok && saved.stored.collections[0]!.title_field).toBe('name');
    expect(saved.ok && saved.stored.collections[0]!.image_field).toBe('photo');
  });

  it('今の版にあるコレクションと、title_field のある新しいコレクションには推測を書かないこと', () => {
    const prev = validateSchemaForSave({ collections: [] }, { collections: [note({ title_field: 'name' })] }, { newFieldId });
    if (!prev.ok) throw new Error('prev');
    const { title_field: _omit, image_field: _none, ...without } = prev.stored.collections[0]!;
    const saved = validateSchemaForSave(prev.stored, { collections: [without] }, { newFieldId });
    expect(saved.ok && 'title_field' in saved.stored.collections[0]!).toBe(false);
    expect(saved.ok && 'image_field' in saved.stored.collections[0]!).toBe(false);
  });
});
