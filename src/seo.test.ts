import { describe, expect, it } from 'vitest';
import type { Collection, ResolvedCollection } from './internal/schemaDocument.ts';
import { createDeliveryClient, DeliveryError } from './delivery/index.ts';
import { displayLengthOf, pageHeadOf, type SeoCollection, seoCollectionOf, seoSitemapOf } from './seo.ts';

const COLUMN: Collection = {
  id: '01900000-0000-7000-8000-000000000101',
  slug: 'column',
  label: 'コラム',
  publication: true,
  pages: [{ path: '/column/{_slug}' }],
  title_field: 'title',
  image_field: 'image',
  fields: [
    { key: 'title', label: 'タイトル', type: 'text' },
    { key: 'description', label: '概要', type: 'long_text' },
    { key: 'image', label: 'メインの画像', type: 'file', accept: ['image'] },
    { key: 'body', label: '本文', type: 'rich_text', profile: { headings: [2], marks: [], components: [] } },
    { key: 'revised_at', label: '更新日時', type: 'datetime' },
    { key: 'excerpt', label: '抜粋', type: 'long_text', computed: { kind: 'excerpt', from: 'body' } },
  ],
};
const WRITERS: Collection = {
  id: '01900000-0000-7000-8000-000000000102',
  slug: 'writers',
  label: 'ライター',
  title_field: 'name',
  fields: [{ key: 'name', label: '名前', type: 'text' }],
};
/** get_schema の resolved_collections のコレクション（計算の項目のほかは入力の項目） */
const resolvedOf = (collection: Collection, facts: Partial<Pick<ResolvedCollection, 'title_field' | 'body_field' | 'image_field'>> = {}): ResolvedCollection => ({
  kind: 'standard',
  title_field: null,
  body_field: null,
  image_field: null,
  publishable: true,
  singleton: false,
  list: true,
  stored: true,
  delivered: true,
  traits: [],
  layout: { sections: [], hidden: [] },
  rules: [],
  values_schema: {},
  delivered_values_schema: {},
  record_values_schema: {},
  page_path_template: null,
  record_pages: false,
  added_field_audience: 'public',
  fields: Object.fromEntries(collection.fields.map((f) => [f.key, { input: f.computed === undefined, fixed_reason: null, indexed: false, audience: 'public' }])),
  ...facts,
});
const COLUMN_FACTS = { title_field: 'title', body_field: 'body', image_field: 'image' } as const;
const resolvedOfColumn = (collection: Collection = COLUMN) => resolvedOf(collection, COLUMN_FACTS);
const SITE = { name: 'Example Site', default_image: 'https://site.example/og.png' };
const ORIGIN = { origin: 'https://site.example' };
const RECORD = { _id: 'r1', _slug: 'planner', _path: '/column/planner', _published_at: '2026-11-02T00:00:00.000Z', title: 'プランナーになるには', description: '仕事内容と始め方を解説します。', body: [{ type: 'paragraph', content: ['本文の導入です。'] }], excerpt: '本文の導入です。' };

describe('ページの head の実効の値', () => {
  const column = seoCollectionOf(COLUMN, resolvedOfColumn(), { schema_type: 'BlogPosting', description_field: 'description' });

  it('項目を表示名のフィールド、設定、固定の key に解き、題は雛形に表示名とサイトの名前を当てること', () => {
    expect(column.fields).toEqual({ title: 'title', description: 'description', image: 'image', body: 'body', revised: 'revised_at' });
    expect(column.title_template).toBe('{title} | {サイトの名前}');
    const head = pageHeadOf(RECORD, column, SITE, ORIGIN);
    expect([head.title, head.path, head.url, head.canonical, head.robots]).toEqual(['プランナーになるには | Example Site', '/column/planner', 'https://site.example/column/planner', 'https://site.example/column/planner', 'index']);
    expect(pageHeadOf(RECORD, { ...column, title_template: '{title}（{コレクションの名前}）' }, SITE, ORIGIN).title).toBe('プランナーになるには（コラム）');
  });

  it('型の合わない設定と固定の key の項目は読まないこと', () => {
    const odd: Collection = { ...COLUMN, fields: [...COLUMN.fields, { key: 'noindex', label: '検索に出さない', type: 'text' }] };
    expect(seoCollectionOf(odd, resolvedOfColumn(odd), { description_field: 'image', image_field: 'title', start_field: 'title' }).fields).toEqual({ title: 'title', image: 'image', body: 'body', revised: 'revised_at' });
  });

  it('表示名のフィールドがなければ題の雛形の既定はコレクションの名前とサイトの名前にすること', () => {
    const { title_field: _, ...untitled } = COLUMN;
    expect(seoCollectionOf({ ...untitled, fields: COLUMN.fields.filter((f) => f.key !== 'title') }, resolvedOf(COLUMN, { body_field: 'body', image_field: 'image' })).title_template).toBe('{コレクションの名前} | {サイトの名前}');
  });

  describe('項目の変数の雛形', () => {
    const withSub: SeoCollection = { ...column, title_template: '{title}｜{sub} | {サイトの名前}' };

    it('副題があれば題とOGの題を「題｜副題」にし、構造化データの名前は表示名だけにすること', () => {
      const head = pageHeadOf({ ...RECORD, sub: '仕事内容と始め方' }, withSub, SITE, ORIGIN);
      expect([head.title, head.og.title, head.json_ld[0]?.headline]).toEqual(['プランナーになるには｜仕事内容と始め方 | Example Site', 'プランナーになるには｜仕事内容と始め方', 'プランナーになるには']);
    });

    it('副題が空なら変数と前の区切りを消し「題 | サイト」にすること', () => {
      for (const sub of [undefined, '', '  ']) expect(pageHeadOf({ ...RECORD, sub }, withSub, SITE, ORIGIN)).toMatchObject({ title: 'プランナーになるには | Example Site', og: { title: 'プランナーになるには' } });
    });

    it('サイトの名前が空なら前の区切りを消し、題だけにすること', () => {
      expect(pageHeadOf(RECORD, column, { ...SITE, name: '' }, ORIGIN).title).toBe('プランナーになるには');
      expect(pageHeadOf(RECORD, withSub, { ...SITE, name: '' }, ORIGIN).title).toBe('プランナーになるには');
    });

    it('雛形の先頭の変数が空なら次の区切りを消し、OGの題はサイトの名前だけを除くこと', () => {
      const leading: SeoCollection = { ...withSub, title_template: '{sub}: {title} | {サイトの名前}' };
      expect(pageHeadOf(RECORD, leading, SITE, ORIGIN).title).toBe('プランナーになるには | Example Site');
      expect(pageHeadOf({ ...RECORD, sub: '入門' }, leading, SITE, ORIGIN)).toMatchObject({ title: '入門: プランナーになるには | Example Site', og: { title: '入門: プランナーになるには' } });
    });

    it('数の項目は文字にして当てること', () => {
      expect(pageHeadOf({ ...RECORD, year: 2027 }, { ...column, title_template: '{title}（{year}年）' }, SITE, ORIGIN).title).toBe('プランナーになるには（2027年）');
    });
  });

  it('説明の入力の項目が既定値に勝ち、説明がなければ本文の計算の項目の抜粋か本文の導入にすること', () => {
    expect(pageHeadOf(RECORD, column, SITE, ORIGIN)).toMatchObject({ description: '仕事内容と始め方を解説します。', description_source: 'field' });
    expect(pageHeadOf({ ...RECORD, description: ' ' }, column, SITE, ORIGIN)).toMatchObject({ description: '本文の導入です。', description_source: 'body' });
    expect(pageHeadOf({ ...RECORD, description: '', excerpt: null }, column, SITE, ORIGIN)).toMatchObject({ description: '本文の導入です。', description_source: 'body' });
    expect(pageHeadOf({ ...RECORD, description: '', excerpt: null, body: null }, column, SITE, ORIGIN)).toMatchObject({ description: '', description_source: 'none' });
    expect(pageHeadOf(RECORD, seoCollectionOf(COLUMN, resolvedOfColumn()), SITE, ORIGIN)).toMatchObject({ description: '本文の導入です。', description_source: 'body' });
  });

  it('本文の計算の項目の抜粋を先に読み、値がなければ本文からexcerptOfで作ること', () => {
    const computed: Collection = { ...COLUMN, fields: [...COLUMN.fields, { key: 'links', label: 'リンク先', type: 'text', multiple: true, computed: { kind: 'links', from: 'body' } }] };
    const seo = seoCollectionOf(computed, resolvedOfColumn(computed));
    expect(seo.computed).toEqual({ excerpt: 'excerpt', links: 'links' });
    const plain: Collection = { ...COLUMN, fields: COLUMN.fields.filter((f) => f.computed === undefined) };
    expect(seoCollectionOf(plain, resolvedOfColumn(plain)).computed).toEqual({});
    const listed = { ...RECORD, description: '', body: null, excerpt: '一覧の抜粋です。' };
    expect(pageHeadOf(listed, seo, SITE, ORIGIN)).toMatchObject({ description: '一覧の抜粋です。', description_source: 'body' });
    expect(pageHeadOf({ ...listed, excerpt: null, body: [{ type: 'paragraph', content: ['保存の前の', { text: '導入', marks: ['bold'] }, 'です。'] }, { type: 'heading', level: 2, content: ['見出し'] }] }, seo, SITE, ORIGIN)).toMatchObject({ description: '保存の前の導入です。', description_source: 'body' });
  });

  it('説明の入力は本文の導入と同じ長さに切り、入力の値は変えないこと', () => {
    const record = { ...RECORD, description: `${'あ'.repeat(60)}。${'い'.repeat(100)}` };
    expect(pageHeadOf(record, column, SITE, ORIGIN)).toMatchObject({ description: `${'あ'.repeat(60)}。`, description_source: 'field', og: { description: `${'あ'.repeat(60)}。` } });
    expect(record.description).toBe(`${'あ'.repeat(60)}。${'い'.repeat(100)}`);
  });

  it('OGの画像はOGの雛形、メインの画像、サイトの既定の順で選ぶこと', () => {
    const file = { id: 'f1', url: 'https://files.example/f1' };
    const og = pageHeadOf({ ...RECORD, image: file }, { ...column, og: '/og/column/{_slug}.jpg' }, SITE, ORIGIN).og;
    expect([og.image, og.image_source]).toEqual(['https://site.example/og/column/planner.jpg', 'og_template']);
    expect(pageHeadOf({ ...RECORD, image: file }, column, SITE, ORIGIN).og).toMatchObject({ image: 'https://files.example/f1', image_source: 'image' });
    expect(pageHeadOf(RECORD, column, SITE, ORIGIN).og).toMatchObject({ image: 'https://site.example/og.png', image_source: 'default' });
    expect(pageHeadOf(RECORD, column, { ...SITE, default_image: null }, ORIGIN).og).toMatchObject({ image: null, image_source: 'none' });
  });

  it('メインの画像の設定があればサムネイルのフィールドの代わりにその項目を読むこと', () => {
    const two: Collection = { ...COLUMN, fields: [...COLUMN.fields, { key: 'cover', label: '表紙', type: 'file', accept: ['image'] }] };
    expect(seoCollectionOf(two, resolvedOfColumn(two)).fields.image).toBe('image');
    expect(seoCollectionOf(two, resolvedOfColumn(two), { image_field: 'cover' }).fields.image).toBe('cover');
  });

  it('検索に出さないページは canonical と構造化データを出さないこと', () => {
    const noindexed: Collection = { ...COLUMN, fields: [...COLUMN.fields, { key: 'noindex', label: '検索に出さない', type: 'boolean' }] };
    const hidden = seoCollectionOf(noindexed, resolvedOfColumn(noindexed));
    expect(hidden.fields.noindex).toBe('noindex');
    expect(pageHeadOf({ ...RECORD, noindex: true }, hidden, SITE, ORIGIN)).toMatchObject({ robots: 'noindex', canonical: null, json_ld: [] });
  });

  it('構造化データは記事の題、日付、著者、発行者を持ち、改稿日がなければ公開の日時を使うこと', () => {
    expect(pageHeadOf(RECORD, column, SITE, ORIGIN).json_ld).toEqual([
      { '@context': 'https://schema.org', '@type': 'BlogPosting', url: 'https://site.example/column/planner', description: '仕事内容と始め方を解説します。', image: ['https://site.example/og.png'], headline: 'プランナーになるには', mainEntityOfPage: 'https://site.example/column/planner', datePublished: '2026-11-02T00:00:00.000Z', dateModified: '2026-11-02T00:00:00.000Z', author: { '@type': 'Organization', name: 'Example Site', url: 'https://site.example' }, publisher: { '@type': 'Organization', name: 'Example Site', url: 'https://site.example' } },
    ]);
    expect(pageHeadOf({ ...RECORD, revised_at: '2026-12-01T00:00:00.000Z' }, column, SITE, ORIGIN).revised).toBe('2026-12-01T00:00:00.000Z');
    expect(pageHeadOf(RECORD, { ...column, schema_type: 'none' }, SITE, ORIGIN).json_ld).toEqual([]);
  });

  it('種類の既定は WebPage で、記事の種類だけ OG の種類が article になること', () => {
    const page = seoCollectionOf(COLUMN, resolvedOfColumn());
    expect(page.schema_type).toBe('WebPage');
    expect(pageHeadOf(RECORD, page, SITE, ORIGIN).og.type).toBe('website');
    expect((['Article', 'BlogPosting', 'NewsArticle', 'CollectionPage', 'Dataset', 'Event', 'ProfilePage'] as const).map((schema_type) => pageHeadOf(RECORD, { ...column, schema_type }, SITE, ORIGIN).og.type)).toEqual(['article', 'article', 'article', 'website', 'website', 'website', 'website']);
  });

  it('記事の種類は著者、言語、発行者の URL を持ち、著者がなければ発行者を著者にすること', () => {
    const site = { ...SITE, language: 'ja' };
    const [article] = pageHeadOf(RECORD, { ...column, schema_type: 'Article' }, site, ORIGIN).json_ld;
    const publisher = { '@type': 'Organization', name: 'Example Site', url: 'https://site.example' };
    expect(article).toMatchObject({ '@type': 'Article', headline: 'プランナーになるには', author: publisher, publisher, inLanguage: 'ja' });
    expect(pageHeadOf(RECORD, column, SITE, ORIGIN).json_ld[0]).not.toHaveProperty('inLanguage');
  });

  it('CollectionPage と WebPage は名前と日付を持ち、記事の項目を持たないこと', () => {
    for (const schema_type of ['CollectionPage', 'WebPage'] as const) {
      const [ld] = pageHeadOf(RECORD, { ...column, schema_type }, { ...SITE, language: 'ja' }, ORIGIN).json_ld;
      expect(ld).toEqual({ '@context': 'https://schema.org', '@type': schema_type, url: 'https://site.example/column/planner', name: 'プランナーになるには', description: '仕事内容と始め方を解説します。', image: ['https://site.example/og.png'], datePublished: '2026-11-02T00:00:00.000Z', dateModified: '2026-11-02T00:00:00.000Z', inLanguage: 'ja' });
    }
  });

  it('Dataset は作成者を持ち、画像を持たないこと', () => {
    const [ld] = pageHeadOf(RECORD, { ...column, schema_type: 'Dataset' }, SITE, ORIGIN).json_ld;
    expect(ld).toMatchObject({ '@type': 'Dataset', name: 'プランナーになるには', description: '仕事内容と始め方を解説します。', creator: { '@type': 'Organization', name: 'Example Site' } });
    expect(ld).not.toHaveProperty('image');
  });

  it('Event は開始の設定の項目を開始の日時にし、発行者を主催者にすること', () => {
    const events: Collection = { ...COLUMN, fields: [...COLUMN.fields, { key: 'starts_at', label: '開始', type: 'datetime' }] };
    const seo = seoCollectionOf(events, resolvedOfColumn(events), { schema_type: 'Event', start_field: 'starts_at' });
    expect(pageHeadOf({ ...RECORD, starts_at: '2027-01-10T10:00:00.000Z' }, seo, SITE, ORIGIN).json_ld[0]).toMatchObject({ '@type': 'Event', name: 'プランナーになるには', startDate: '2027-01-10T10:00:00.000Z', organizer: { '@type': 'Organization', name: 'Example Site' } });
    expect(pageHeadOf(RECORD, seo, SITE, ORIGIN).json_ld[0]).not.toHaveProperty('startDate');
  });

  it('ProfilePage は人を mainEntity に持ち、作成と改稿の日付を持つこと', () => {
    expect(pageHeadOf(RECORD, { ...column, schema_type: 'ProfilePage' }, SITE, ORIGIN).json_ld).toEqual([
      { '@context': 'https://schema.org', '@type': 'ProfilePage', url: 'https://site.example/column/planner', dateCreated: '2026-11-02T00:00:00.000Z', dateModified: '2026-11-02T00:00:00.000Z', mainEntity: { '@type': 'Person', name: 'プランナーになるには', description: '仕事内容と始め方を解説します。', image: ['https://site.example/og.png'] } },
    ]);
  });

  it('オリジンがなければ URL と canonical の既定を出さないこと', () => {
    expect(pageHeadOf(RECORD, column, SITE, { origin: null })).toMatchObject({ path: '/column/planner', url: null, canonical: null, json_ld: [] });
  });

  it('ページのパスと OG の雛形のパスを、%符号化したレコードの_pathと同じ正規の形にすること', () => {
    const KIJI = encodeURIComponent('記事');
    const head = pageHeadOf({ ...RECORD, _slug: '春(2026)', _path: `/${KIJI}/%E6%98%A5%282026%29/` }, { ...column, og: '/og/{_slug}.jpg' }, SITE, ORIGIN);
    const spring = `${encodeURIComponent('春')}(2026)`;
    expect([head.path, head.url, head.og.image]).toEqual([`/${KIJI}/${spring}/`, `https://site.example/${KIJI}/${spring}/`, `https://site.example/og/${spring}.jpg`]);
    expect(pageHeadOf({ ...RECORD, _slug: 'a/b?c' }, { ...column, og: '/og/{_slug}.jpg' }, SITE, ORIGIN).og.image_source).not.toBe('og_template');
  });

  it('字数は全角を1、半角を0.5で数えること', () => {
    expect(displayLengthOf('題 | SAMPLE')).toBe(5.5);
  });
});

describe('サイトマップ', () => {
  const settings = { site: SITE, collections: [seoCollectionOf(COLUMN, resolvedOfColumn()), seoCollectionOf(WRITERS, resolvedOf(WRITERS, { title_field: 'name' }))] };
  const responses: Record<string, unknown> = {
    '/apps/seo/settings': settings,
    [`/apps/seo/pages?collection=${COLUMN.id}`]: { data: [{ path: '/column/planner', lastmod: '2026-11-03T00:00:00.000Z' }], next_cursor: 'c2' },
    [`/apps/seo/pages?collection=${COLUMN.id}&cursor=c2`]: { data: [{ path: '/column/dress', lastmod: null }, { path: '/コラム/%E6%98%A5%282026%29', lastmod: null }], next_cursor: null },
    [`/apps/seo/pages?collection=${WRITERS.id}`]: { data: [], next_cursor: null },
  };
  const delivery = async (url: string) => (url in responses ? Response.json(responses[url]) : new Response('', { status: 404 }));

  it('検索の対象のコレクションごとに続きのページまで読み、正規の形のパスの絶対 URL で返すこと', async () => {
    expect(await seoSitemapOf(createDeliveryClient(delivery), 'https://site.example')).toEqual([
      { loc: 'https://site.example/column/planner', lastmod: '2026-11-03T00:00:00.000Z' },
      { loc: 'https://site.example/column/dress', lastmod: null },
      { loc: `https://site.example/${encodeURIComponent('コラム')}/${encodeURIComponent('春')}(2026)`, lastmod: null },
    ]);
  });

  it('配信の API の失敗は DeliveryError で返すこと', async () => {
    await expect(seoSitemapOf(createDeliveryClient(async () => new Response('', { status: 403 })), 'https://site.example')).rejects.toBeInstanceOf(DeliveryError);
  });
});
