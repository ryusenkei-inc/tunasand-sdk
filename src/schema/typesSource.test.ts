import { describe, expect, it } from 'vitest';
import type { Collection } from './collection.ts';
import { typesSourceOf, UnknownFieldTypeError } from './typesSource.ts';

const PROFILE = { headings: [2], marks: [], plain: [] } as never;

const ARTICLE: Collection = {
  id: '01980000-0000-7000-8000-000000000001', slug: 'news-item',
  label: 'お知らせ',
  publication: true,
  fields: [
    { key: 'title', label: '題', type: 'text', required: 'save', max_length: 80 },
    { key: 'kind', label: '種類', type: 'select', options: [{ value: 'event', label: '催し' }, { value: 'notice', label: '告知' }] },
    { key: 'tags', label: '話題', type: 'reference', to: '01900000-0000-7000-8000-000000000074', multiple: true },
    { key: 'cover', label: '画像', type: 'file' },
    { key: 'day', label: '日付', type: 'date' },
    { key: 'body', label: '本文', type: 'rich_text', profile: PROFILE },
    { key: 'memo', label: '控え', type: 'long_text', audience: 'none' },
    { key: 'links', label: 'リンク', type: 'object', multiple: true, fields: [{ key: 'url', label: 'URL', type: 'url' }, { key: 'note', label: '注', type: 'text', audience: 'none' }] },
  ],
};
const TAG: Collection = { id: '01900000-0000-7000-8000-000000000074', slug: 'tag', label: 'タグ', fields: [{ key: 'name', label: '名前', type: 'text' }] };

describe('typesSourceOf', () => {
  it('非公開のコレクションは渡されても出さない', () => {
    const source = typesSourceOf({ collections: [TAG, { id: '01900000-0000-7000-8000-000000000029', slug: 'end_user', label: 'エンドユーザー', private: true, fields: [{ key: 'name', label: '名前', type: 'text' }] }] });
    expect(source).not.toContain('EndUser');
    expect(source).toContain('export type Tag');
  });

  it('日付の型は文字、お金の型は foundation の money の入口から読むこと', () => {
    const source = typesSourceOf({ collections: [{ id: '01900000-0000-7000-8000-000000000075', slug: 'price', label: '価格', fields: [{ key: 'day', label: '日付', type: 'date' }, { key: 'amount', label: '金額', type: 'money' }] }] });
    expect(source).not.toContain('@tunasand/foundation/datetime');
    expect(source).toContain('readonly day: string | null;');
    expect(source).toContain('import type { Money } from "@tunasand/foundation/money";');
    expect(source).not.toContain('@tunasand/sdk/schema');
  });

  it('SDK の FieldValue と同じ値の形、型の名前はコレクションのスラッグの PascalCase、コレクションはスラッグの順', () => {
    const source = typesSourceOf({ collections: [TAG, ARTICLE] });
    expect(source).toContain('import type { DeliveredFile, ItemSystemValues, RecordRef } from "@tunasand/sdk/site/delivery";');
    expect(source).toContain('import type { Body } from "@tunasand/sdk/rich-text";');
    expect(source).toContain(`export type NewsItem = ItemSystemValues & Readonly<{
  readonly title: string | null;
  readonly kind: "event" | "notice" | null;
  readonly tags: readonly RecordRef[] | null;
  readonly cover: DeliveredFile | null;
  readonly day: string | null;
  readonly body: Body<DeliveredFile | null> | null;
  readonly links: readonly ({
    readonly url: string | null;
  })[] | null;
}>;`);
    expect(source.indexOf('export type NewsItem')).toBeLessThan(source.indexOf('export type Tag'));
    expect(source).toContain('export type ContentTypes = {\n  "news-item": NewsItem;\n  "tag": Tag;\n};');
    expect(source).toContain('export const COLLECTION_SLUGS = ["news-item", "tag"] as const;');
  });

  it('表示名・上限・配信しない項目を含めない（編集で変わる値でずれを出さない）', () => {
    const source = typesSourceOf({ collections: [ARTICLE] });
    for (const text of ['お知らせ', '催し', '80', 'memo', 'note']) expect(source).not.toContain(text);
    const relabeled = { ...ARTICLE, label: '新しい名前', fields: ARTICLE.fields.map((f) => ({ ...f, label: `${f.label}!` })) };
    expect(typesSourceOf({ collections: [relabeled] })).toBe(source);
  });

  it('識別子でない key は引用符で囲む（識別子の key は今の文のまま）', () => {
    const NOTE: Collection = { id: '01900000-0000-7000-8000-000000000014', slug: 'about', label: '紹介', fields: [{ key: 'lab-note', label: '研究の記録', type: 'text' }, { key: 'links', label: 'リンク', type: 'object', fields: [{ key: '2nd', label: '次', type: 'text' }] }, { key: 'title', label: '題', type: 'text' }] };
    const source = typesSourceOf({ collections: [NOTE] });
    expect(source).toContain('  readonly "lab-note": string | null;\n');
    expect(source).toContain('    readonly "2nd": string | null;\n');
    expect(source).toContain('  readonly title: string | null;\n');
  });

  it('エンドユーザーだけの項目は省略可（read_entitled を持たない鍵の応答にない）', () => {
    const LESSON: Collection = { id: '01900000-0000-7000-8000-000000000035', slug: 'lesson', label: '教材', fields: [{ key: 'title', label: '題', type: 'text' }, { key: 'video', label: '動画', type: 'text', audience: 'entitled' }] };
    const source = typesSourceOf({ collections: [LESSON] });
    expect(source).toContain('  readonly title: string | null;\n');
    expect(source).toContain('  readonly video?: string | null;\n');
  });

  it('使わない SDK のコレクションは import しない', () => {
    expect(typesSourceOf({ collections: [TAG] })).toMatch(/^\/\/ .*\nimport type \{ ItemSystemValues \} from "@tunasand\/sdk\/site\/delivery";\n\n/);
  });

  it('生成できない項目の型（ワークスペースが SDK より新しい型を返した）は、コレクションと項目の道と型を持つ unknown_field_type で止める', () => {
    const fields = [{ key: 'meta', label: 'メタ', type: 'object', fields: [{ key: 'image', label: '画像', type: 'location' }] }] as unknown as Collection['fields'];
    const run = () => typesSourceOf({ collections: [{ ...ARTICLE, fields }] });
    expect(run).toThrow(UnknownFieldTypeError);
    expect(run).toThrow(`unknown_field_type: ${ARTICLE.slug}.meta.image (location)`);
  });
});
