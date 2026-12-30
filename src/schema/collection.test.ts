import { describe, expect, it } from 'vitest';
import { appliesTo, checkFields, fieldsFor } from './check.ts';
import { autoSlugOf, DEFAULT_AUTO_SLUG, defaultPiiOf, editsSlug, initialValueOf, isPublishable, isListCollection, isSingleton, optionLabelOf, optionsOf, hasPublication, requestReferencesOf, toneOf, titleFieldOf, titleFieldGuessOf, withDisplayFields, bodyFieldOf, imageFieldOf, imageFieldGuessOf, type Collection } from './collection.ts';
import { FILES_COLLECTION, isFilesCollection } from './filesCollection.ts';
import { deliveredFields, emptyValues, pickValues, referencedIds } from './values.ts';
import { validateSchemaForSave } from './schema.ts';
import { jaProblems, strictSchema } from './test/strict.ts';

const ARTICLE: Collection = {
  id: '01900000-0000-7000-8000-000000000001', slug: 'article',
  label: '記事',
  fields: [
    { key: 'theme', label: 'テーマ', type: 'text', required: 'submit' },
    { key: 'lead', label: 'リード', type: 'long_text', max_length: 10 },
    { key: 'tone', label: '調子', type: 'select', options: [{ value: 'calm', label: '穏やか' }] },
    { key: 'code', label: '管理番号', type: 'text', required: 'save' },
  ],
};

describe('checkFields', () => {
  it('提出の必須は保存では空でよく、提出で未入力', () => {
    expect(jaProblems(checkFields(ARTICLE, { code: 'A1' }, 'save'))).toEqual([]);
    expect(jaProblems(checkFields(ARTICLE, { code: 'A1', theme: ' ' }, 'submit'))).toEqual([{ path: 'theme', message: 'テーマが未入力' }]);
  });

  it('保存の必須・字数・選択肢', () => {
    expect(jaProblems(checkFields(ARTICLE, { lead: '12345678901', tone: 'loud' }, 'save'))).toEqual([
      { path: 'lead', message: 'リードは10字まで' },
      { path: 'tone', message: '調子の選択肢にない値' },
      { path: 'code', message: '管理番号が未入力' },
    ]);
  });
});

describe('値の条件', () => {
  const T: Collection = {
    id: '01900000-0000-7000-8000-000000000073', slug: 't',
    label: 'T',
    fields: [
      { key: 'code', label: '番号', type: 'text', min_length: 2, pattern: '[A-Z]+' },
      { key: 'n', label: '数', type: 'number', min: 1, max: 5 },
      { key: 'refs', label: '参照', type: 'reference', to: '01900000-0000-7000-8000-000000000085', multiple: true, max_items: 2 },
    ],
  };
  it('文字数の下限・形式・数値の範囲・件数の上限', () => {
    expect(jaProblems(checkFields(T, { code: 'A', n: 0, refs: ['a', 'b', 'c'] }, 'save'))).toEqual([
      { path: 'code', message: '番号は2字以上' },
      { path: 'n', message: '数は1以上' },
      { path: 'refs', message: '参照は2件まで' },
    ]);
    expect(jaProblems(checkFields(T, { code: 'ab', n: 5, refs: ['a'] }, 'save'))).toEqual([{ path: 'code', message: '番号の形式が違う' }]);
    expect(jaProblems(checkFields(T, { code: 'AB', n: 5, refs: ['a', 'b'] }, 'save'))).toEqual([]);
  });

  it('不正な正規表現は parseSchema で拒否', () => {
    expect(() => strictSchema({ collections: [{ id: '01900000-0000-7000-8000-000000000073', slug: 't', label: 'T', fields: [{ key: 'c', label: 'C', type: 'text', pattern: '(' }] }] })).toThrow();
  });
});

describe('配信の補助', () => {
  it('files のコレクション: 一覧・オブジェクト形式のコレクションではない', () => {
    expect([isFilesCollection(FILES_COLLECTION), isFilesCollection(ARTICLE)]).toEqual([true, false]);
    expect([isListCollection(FILES_COLLECTION), isSingleton({ ...FILES_COLLECTION, format: 'object' })]).toEqual([false, false]);
  });

  it('配信する項目: 非公開の項目をまとまりの中も除外', () => {
    const fields: Collection['fields'] = [{ key: 'a', label: 'A', type: 'text', audience: 'none' }, { key: 'g', label: 'G', type: 'object', fields: [{ key: 'b', label: 'B', type: 'text' }, { key: 'c', label: 'C', type: 'text', audience: 'none' }] }];
    expect(deliveredFields({ fields })).toEqual([{ key: 'g', label: 'G', type: 'object', fields: [{ key: 'b', label: 'B', type: 'text' }] }]);
  });

  it('文字の配列: 要素ごとに文字列と字数を検査', () => {
    const collection: Collection = { id: '01900000-0000-7000-8000-000000000083', slug: 'w', label: 'W', fields: [{ key: 'profile', label: '紹介', type: 'long_text', multiple: true, max_length: 3 }] };
    expect(jaProblems(checkFields(collection, { profile: ['あ', 'いう'] }, 'save'))).toEqual([]);
    expect(jaProblems(checkFields(collection, { profile: ['あ', 1] }, 'save'))).toEqual([{ path: 'profile', message: '紹介は文字列' }]);
    expect(jaProblems(checkFields(collection, { profile: ['あいうえ'] }, 'save'))).toEqual([{ path: 'profile', message: '紹介は3字まで' }]);
  });
});

const PAGE: Collection = {
  id: '01900000-0000-7000-8000-000000000049', slug: 'page',
  label: 'ページ',
  format: 'object',
  fields: [
    { key: 'picks', label: '掲載', type: 'reference', to: '01900000-0000-7000-8000-000000000001', multiple: true, required: 'save' },
    { key: 'owner', label: '運営者', type: 'object', fields: [{ key: 'name', label: '名前', type: 'text', required: 'save' }, { key: 'pick', label: '代表', type: 'reference', to: '01900000-0000-7000-8000-000000000001' }] },
    { key: 'rows', label: 'レコード', type: 'object', multiple: true, fields: [{ key: 'note', label: '内容', type: 'text', required: 'save' }] },
  ],
};

describe('まとまり・参照・オブジェクト形式のコレクション', () => {
  it('まとまりの中の必須は key と行の番号の path', () => {
    expect(jaProblems(checkFields(PAGE, { picks: ['a1'], owner: { name: ' ', pick: 'a1' }, rows: [{ note: '01900000-0000-7000-8000-000000000085' }, { note: '' }] }, 'save'))).toEqual([
      { path: 'owner.name', message: '名前が未入力' },
      { path: 'rows.1.note', message: '内容が未入力' },
    ]);
    // 必須でないまとまりの中がすべて空（省略）: 中の必須は問わない
    expect(jaProblems(checkFields(PAGE, { picks: ['a1'], owner: { name: null, pick: null }, rows: [] }, 'save'))).toEqual([]);
    expect(checkFields(PAGE, { picks: 'a1', rows: {} }, 'save').map((p) => p.path)).toEqual(['picks', 'rows']);
  });

  it('参照している ID はまとまりの中も含めて to のコレクションだけ', () => {
    expect(referencedIds(PAGE.fields, { picks: ['a1', 'a2'], owner: { name: '01900000-0000-7000-8000-000000000085', pick: 'a3' } }, '01900000-0000-7000-8000-000000000001').map((r) => r.id)).toEqual(['a1', 'a2', 'a3']);
    expect(referencedIds(PAGE.fields, { picks: ['a1'] }, '01900000-0000-7000-8000-000000000002')).toEqual([]);
  });

  it('空の値と入力の整形: 定義にない key を除き、空の文字は null', () => {
    expect(emptyValues(PAGE.fields)).toEqual({ picks: [], owner: { name: null, pick: null }, rows: [] });
    expect(pickValues(PAGE.fields, { picks: ['a1'], owner: { name: ' 名 ', extra: 1 }, rows: [{ note: '' }], other: '01900000-0000-7000-8000-000000000085' })).toEqual({ picks: ['a1'], owner: { name: '名', pick: null }, rows: [{ note: null }] });
  });

  it('オブジェクト形式のコレクションは一覧のコレクションに含めない', () => {
    expect([isSingleton(PAGE), isListCollection(PAGE), isListCollection({ ...PAGE, format: 'list' })]).toEqual([true, false, true]);
  });

  it('編集の機能: 公開の管理がある一覧のコレクションだけ', () => {
    const list = { ...PAGE, format: 'list' as const };
    expect([isPublishable(list), isPublishable({ ...list, publication: true }), isPublishable({ ...list, publication: true }), isPublishable({ ...PAGE, publication: true })]).toEqual([false, true, true, false]);
  });

  it('公開の管理の既定はなし', () => {
    expect([PAGE, { ...PAGE, publication: false }, { ...PAGE, publication: true }].map(hasPublication)).toEqual([false, false, true]);
  });
});

const KINDS = [{ value: 'series', label: '連載' }, { value: 'event', label: 'イベント' }];
const COLLECTION: Collection = {
  id: '01900000-0000-7000-8000-000000000002', slug: 'collection',
  label: '企画',
  fields: [
    { key: 'kind', label: '種類', type: 'select', required: 'save', options: KINDS },
    { key: 'start', label: '開始日', type: 'date', required: 'save', when: { key: 'kind', in: ['series'] } },
    { key: 'announced', label: '告知日', type: 'date', required: 'save', when: { key: 'kind', in: ['event'] } },
  ],
};

describe('条件 when', () => {
  it('同じ階層の選択肢の値で当てはまる項目を限定', () => {
    expect(fieldsFor(COLLECTION.fields, { kind: 'event' }).map((f) => f.key)).toEqual(['kind', 'announced']);
    expect(appliesTo(COLLECTION.fields[1]!, { kind: 'series' })).toBe(true);
    expect(appliesTo(COLLECTION.fields[1]!, {})).toBe(false);
  });

  it('当てはまらない項目は必須・形を検査しない', () => {
    expect(jaProblems(checkFields(COLLECTION, { kind: 'event' }, 'save'))).toEqual([{ path: 'announced', message: '告知日が未入力' }]);
    expect(jaProblems(checkFields(COLLECTION, { kind: 'series', start: '2026-11-01', announced: 1 }, 'save'))).toEqual([]);
  });

  it('定義の検査: 条件は同じ階層の選択肢の項目と値を指す', () => {
    expect(strictSchema({ collections: [COLLECTION] }).collections[0]!.fields[1]!.when).toEqual({ key: 'kind', in: ['series'] });
    const broken = (when: unknown) => ({ collections: [{ ...COLLECTION, fields: [COLLECTION.fields[0], { key: 'x', label: 'x', type: 'text', when }] }] });
    expect(() => strictSchema(broken({ key: 'kind', in: ['special'] }))).toThrow();
    expect(() => strictSchema(broken({ key: 'missing', in: ['series'] }))).toThrow();
  });
});

describe('parseSchema', () => {
  it('形の合う定義を受け付け、key の重複・不正な key は拒否', () => {
    expect(strictSchema({ collections: [ARTICLE] }).collections[0]!.fields).toHaveLength(4);
    expect(() => strictSchema({ collections: [{ ...ARTICLE, fields: [ARTICLE.fields[0], ARTICLE.fields[0]] }] })).toThrow();
    expect(() => strictSchema({ collections: [{ ...ARTICLE, fields: [{ key: 'Bad-Key', label: 'x', type: 'text' }] }] })).toThrow();
    expect(strictSchema({ collections: [PAGE, ARTICLE] }).collections[0]!.format).toBe('object');
    expect(() => strictSchema({ collections: [PAGE] })).toThrow();
  });
});

describe('optionsOf・optionLabelOf', () => {
  const OPTIONS: Collection = {
    id: '01900000-0000-7000-8000-000000000005', slug: 'writer',
    label: 'ライター',
    fields: [
      { key: 'kind', label: '種類', type: 'select', options: [{ value: 'essay', label: 'エッセイ' }] },
      { key: 'tone', label: '調子', type: 'select', options: [{ value: 'calm', label: '穏やか' }] },
      { key: 'links', label: 'リンク', type: 'object', multiple: true, fields: [{ key: 'kind', label: '種類', type: 'select', options: [{ value: '01900000-0000-7000-8000-000000000085', label: 'X' }] }] },
      { key: 'name', label: '名前', type: 'text' },
    ],
  };

  it('最上位の項目・まとまりの中の項目の選択肢', () => {
    expect(optionsOf(OPTIONS, 'kind')).toEqual([{ value: 'essay', label: 'エッセイ' }]);
    expect(optionsOf(OPTIONS, 'tone')).toEqual([{ value: 'calm', label: '穏やか' }]);
    expect(optionsOf(OPTIONS, 'links.kind')).toEqual([{ value: '01900000-0000-7000-8000-000000000085', label: 'X' }]);
  });

  it('選択肢の項目でない・ない項目は空', () => {
    expect(optionsOf(OPTIONS, 'name')).toEqual([]);
    expect(optionsOf(OPTIONS, 'links')).toEqual([]);
    expect(optionsOf(OPTIONS, 'tone.kind')).toEqual([]);
    expect(optionsOf(OPTIONS, 'missing')).toEqual([]);
  });

  it('表示名、選択肢にない値は値のまま', () => {
    expect(optionLabelOf(OPTIONS, 'links.kind', '01900000-0000-7000-8000-000000000085')).toBe('X');
    expect(optionLabelOf(OPTIONS, 'kind', 'other')).toBe('other');
  });
});

describe('表示名・サムネ・汎用のコレクションへの参照', () => {
  const POST: Collection = {
    id: '01900000-0000-7000-8000-000000000057', slug: 'post',
    label: '投稿',
    fields: [
      { key: 'kind', label: '種類', type: 'select', options: [{ value: 'a', label: 'A' }] },
      { key: 'aliases', label: '別名', type: 'text', multiple: true },
      { key: 'name', label: '名前', type: 'text' },
      { key: 'gallery', label: 'ギャラリー', type: 'file', multiple: true },
      { key: 'clip', label: '動画', type: 'file', accept: ['video'] },
      { key: 'cover', label: '表紙', type: 'file', accept: ['image'] },
      { key: 'tags', label: 'タグ', type: 'reference', to: '01900000-0000-7000-8000-000000000075', multiple: true },
      { key: 'author', label: '筆者', type: 'reference', to: '01900000-0000-7000-8000-000000000005' },
      { key: 'areas', label: '分野', type: 'reference', to: '01900000-0000-7000-8000-000000000017', multiple: true },
    ],
  };

  it('表示名のフィールドは title_field の項目で、推測しないこと', () => {
    expect(titleFieldOf(POST)).toBeNull();
    expect(titleFieldOf({ ...POST, title_field: 'name' })?.key).toBe('name');
    expect(titleFieldOf({ ...POST, title_field: 'missing' })).toBeNull();
    expect(titleFieldOf({ ...POST, title_field: 'aliases' })).toBeNull();
  });

  it('表示名のフィールドの推測は機械の識別子とアプリが書く項目を除いた最初の入力する1行の文字の項目で、title_field と label_template がないリスト形式のコレクションだけに書くこと', () => {
    expect(titleFieldGuessOf(POST)?.key).toBe('name');
    expect(withDisplayFields(POST).title_field).toBe('name');
    expect(withDisplayFields({ ...POST, title_field: 'aliases' }).title_field).toBe('aliases');
    expect('title_field' in withDisplayFields({ id: '01900000-0000-7000-8000-000000000085', slug: 'x', label: 'X', fields: [{ key: 'n', label: 'N', type: 'number' }] })).toBe(false);
    expect('title_field' in withDisplayFields({ ...POST, format: 'object' })).toBe(false);
    expect('title_field' in withDisplayFields(FILES_COLLECTION)).toBe(false);
    expect('title_field' in withDisplayFields({ ...POST, label_template: '{name}' })).toBe(false);
    const machine = { id: '01900000-0000-7000-8000-000000000085', slug: 'x', label: 'X', fields: [{ key: 'record', label: 'R', type: 'text', machine_id: true }, { key: 'summary', label: 'S', type: 'text', app_written: true }, { key: 'note', label: 'N', type: 'text' }] } as const satisfies Collection;
    expect(titleFieldGuessOf(machine)?.key).toBe('note');
  });

  it('本文の項目は最上位で先頭の本文の項目、なければ null であること', () => {
    expect(bodyFieldOf({ id: '01900000-0000-7000-8000-000000000085', slug: 'x', label: 'X', fields: [{ key: 'a', label: 'A', type: 'text' }, { key: 'b', label: 'B', type: 'rich_text', profile: { headings: [2], marks: [], components: [] } }] })?.key).toBe('b');
    expect(bodyFieldOf(POST)).toBeNull();
  });

  it('サムネイルのフィールドは image_field の項目で、推測しないこと', () => {
    expect(imageFieldOf(POST)).toBeNull();
    expect(imageFieldOf({ ...POST, image_field: 'cover' })?.key).toBe('cover');
    expect(imageFieldOf({ ...POST, image_field: 'clip' })).toBeNull();
    expect(imageFieldOf({ ...POST, image_field: 'missing' })).toBeNull();
  });

  it('サムネイルのフィールドの推測は最初の単数の画像の項目で、image_field がないコレクション（オブジェクト形式を含み files を除く）だけに書くこと', () => {
    expect(imageFieldGuessOf(POST)?.key).toBe('cover');
    expect(withDisplayFields(POST).image_field).toBe('cover');
    expect(withDisplayFields({ ...POST, format: 'object' }).image_field).toBe('cover');
    expect(withDisplayFields({ ...POST, image_field: 'clip' }).image_field).toBe('clip');
    expect('image_field' in withDisplayFields({ id: '01900000-0000-7000-8000-000000000085', slug: 'x', label: 'X', fields: [{ key: 'gallery', label: '写真', type: 'file', multiple: true }] })).toBe(false);
    expect('image_field' in withDisplayFields(FILES_COLLECTION)).toBe(false);
  });

  it('追加の依頼ができる参照: requests の指定があり参照先が一覧のコレクションの項目だけ', () => {
    const tags: Collection = { id: '01900000-0000-7000-8000-000000000075', slug: 'tags', label: 'タグ', fields: [{ key: 'label', label: '名前', type: 'text' }] };
    const areas: Collection = { id: '01900000-0000-7000-8000-000000000017', slug: 'areas', label: '分野', fields: [] };
    const writer: Collection = { id: '01900000-0000-7000-8000-000000000005', slug: 'writer', label: '筆者', format: 'object', fields: [{ key: 'name', label: '名前', type: 'text' }] };
    const post: Collection = {
      ...POST,
      fields: [...POST.fields.map((f) => (f.key === 'tags' ? { ...f, requests: true } : f)), { key: 'areas2', label: '分野2', type: 'reference', to: '01900000-0000-7000-8000-000000000017', multiple: true, requests: true }, { key: 'by', label: '筆者', type: 'reference', to: '01900000-0000-7000-8000-000000000005', requests: true }],
    };
    const schema = { collections: [post, tags, areas, writer] };
    expect(requestReferencesOf(schema, post).map((f) => f.key)).toEqual(['tags', 'areas2']);
  });
});

describe('初期値と選択肢の調子', () => {
  const POST: Collection = {
    id: '01900000-0000-7000-8000-000000000057', slug: 'post',
    label: '投稿',
    fields: [
      { key: 'kind', label: '種類', type: 'select', options: [{ value: 'memo', label: 'メモ' }, { value: 'report', label: '報告' }] },
      { key: 'state', label: '状態', type: 'select', initial: 'beta', options: [{ value: 'open', label: '受付中', tone: 'positive' }, { value: 'beta', label: '試行', tone: 'caution' }] },
      { key: 'title', label: '題', type: 'text' },
    ],
  };
  it('初期値: 項目の initial、なければ選択肢の先頭、セレクトでなければ空文字', () => {
    expect(initialValueOf(POST, 'state')).toBe('beta');
    expect(initialValueOf(POST, 'kind')).toBe('memo');
    expect(initialValueOf(POST, 'title')).toBe('');
  });

  it('調子: 選択肢の tone、指定のない値は neutral', () => {
    expect(toneOf(POST, 'state', 'open')).toBe('positive');
    expect(toneOf(POST, 'kind', 'memo')).toBe('neutral');
  });

  it('選択肢にない初期値は parseSchema で拒否', () => {
    expect(() => strictSchema({ collections: [{ id: '01900000-0000-7000-8000-000000000073', slug: 't', label: 'T', fields: [{ key: 's', label: 'S', type: 'select', initial: '01900000-0000-7000-8000-000000000085', options: [{ value: 'a', label: 'A' }] }] }] })).toThrow();
  });
});

describe('editsSlug', () => {
  it('slugMode が editor かページを持つコレクションだけ、files のコレクションは不可', () => {
    expect(editsSlug({ id: '01900000-0000-7000-8000-000000000078', slug: 'term', label: '用語', fields: [] })).toBe(false);
    expect(editsSlug({ id: '01900000-0000-7000-8000-000000000078', slug: 'term', label: '用語', fields: [], slug_mode: 'auto' })).toBe(false);
    expect(editsSlug({ id: '01900000-0000-7000-8000-000000000078', slug: 'term', label: '用語', fields: [], slug_mode: 'editor' })).toBe(true);
    expect(editsSlug({ id: '01900000-0000-7000-8000-000000000003', slug: 'tool', label: 'ツール', fields: [], pages: [{ path: '/tools/{_slug}' }] })).toBe(true);
    expect(editsSlug({ ...FILES_COLLECTION, slug_mode: 'editor' })).toBe(false);
  });
});

describe('autoSlugOf', () => {
  const term: Collection = { id: '01900000-0000-7000-8000-000000000078', slug: 'term', label: '用語', fields: [] };

  it('宣言がなければ10文字の英小文字と数字、あれば宣言の形であること', () => {
    expect(DEFAULT_AUTO_SLUG).toEqual({ length: 10, chars: 'lower_digits' });
    expect(autoSlugOf(term)).toEqual({ length: 10, chars: 'lower_digits' });
    expect(autoSlugOf({ ...term, auto_slug: { length: 16, chars: 'lower_digits_symbols' } })).toEqual({ length: 16, chars: 'lower_digits_symbols' });
  });

  it('スキーマの宣言は長さが8〜32の整数で、文字の集まりは名前のついたものだけ、ほかの項目は受けないこと', () => {
    const saved = (auto_slug: unknown) => validateSchemaForSave({ collections: [] }, { collections: [{ ...term, fields: [{ key: 'title', label: '題', type: 'text', audience: 'public' }], auto_slug }] }, { newFieldId: () => '01900000-0000-7000-8000-000000000001' }).ok;
    expect(saved({ length: 8, chars: 'lower_digits' })).toBe(true);
    expect(saved({ length: 32, chars: 'lower_digits_symbols' })).toBe(true);
    for (const bad of [{ length: 7, chars: 'lower_digits' }, { length: 33, chars: 'lower_digits' }, { length: 10.5, chars: 'lower_digits' }, { length: 10, chars: 'abc' }, { length: 10 }, { chars: 'lower_digits' }, { length: 10, chars: 'lower_digits', extra: 1 }]) expect(saved(bad)).toBe(false);
  });
});

describe('defaultPiiOf', () => {
  it('種類の既定: メールアドレスと電話番号は contact、text と URL は identifier、結び付きは none、ほかは freetext', () => {
    const pii = (type: 'email' | 'phone' | 'url' | 'text' | 'long_text' | 'boolean') => defaultPiiOf({ key: 'x', label: 'X', type });
    expect([pii('email'), pii('phone'), pii('url'), pii('text'), pii('long_text'), pii('boolean')]).toEqual(['contact', 'contact', 'identifier', 'identifier', 'freetext', 'freetext']);
    expect(defaultPiiOf({ key: 'who', label: 'W', type: 'end_user' })).toBe('none');
  });
});
