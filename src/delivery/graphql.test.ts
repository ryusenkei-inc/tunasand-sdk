import { describe, expect, it } from 'vitest';
import { createDeliveryClient, type Delivery, DeliveryError, graphqlPath } from './client.ts';
import { canonicalJson, type GraphqlDocument, graphqlParams } from './graphql.ts';

/* 配信の GraphQL の取得: 永続化クエリの ID と、キーの順に並べた変数の GET */

/** client preset の TypedDocumentString と同じ形（String を継ぎ、__meta__.hash に ID） */
class TypedDocumentString<R, V> extends String implements GraphqlDocument<R, V> {
  __apiType?: (variables: V) => R;
  readonly __meta__?: Readonly<Record<string, unknown>>;
  constructor(value: string, meta?: Readonly<Record<string, unknown>>) {
    super(value);
    this.__meta__ = meta;
  }
}

const ID = `sha256:${'a'.repeat(64)}`;
const POST = new TypedDocumentString<{ post: { title: string | null } | null }, { id: string; limit?: number }>('query Post($id: ID!) { post(id: $id) { title } }', { hash: ID });
const SITE = new TypedDocumentString<{ site: { title: string | null } | null }, { [key: string]: never }>('{ site { title } }', { hash: `sha256:${'b'.repeat(64)}` });

const fake = (routes: Record<string, () => Response>) => {
  const calls: string[] = [];
  const delivery: Delivery = async (path) => (calls.push(path), routes[path]?.() ?? new Response('', { status: 404 }));
  return { delivery, calls };
};

describe('canonicalJson', () => {
  it('オブジェクトのキーを入れ子まで辞書の順に並べ、undefined の項目を除く', () => {
    expect(canonicalJson({ b: 1, a: { d: [{ z: 1, y: 2 }], c: undefined } })).toBe('{"a":{"d":[{"y":2,"z":1}]},"b":1}');
  });
});

describe('graphqlParams', () => {
  it('ID は documentId、空の変数は送らず、ID のない文字列のドキュメントは query', () => {
    expect(graphqlParams(POST, { limit: 2, id: 'p1' })).toEqual({ documentId: ID, variables: '{"id":"p1","limit":2}' });
    expect(graphqlParams(SITE, {})).toEqual({ documentId: `sha256:${'b'.repeat(64)}` });
    expect(graphqlParams(new TypedDocumentString<unknown, Record<string, never>>('{ site { title } }'), undefined, 'Site')).toEqual({ query: '{ site { title } }', operationName: 'Site' });
    expect(() => graphqlParams({} as GraphqlDocument)).toThrow('graphql_document_unidentified');
  });

  it('変数のキーの順によらず、一式の path は同じ', () => {
    expect(graphqlPath(POST, { id: 'p1', limit: 2 })).toBe(graphqlPath(POST, { limit: 2, id: 'p1' }));
  });
});

describe('createDeliveryClient の graphql', () => {
  it('GET に読む版を付け、結果の型はドキュメントから決まる', async () => {
    const path = `/graphql?documentId=${encodeURIComponent(ID)}&variables=${encodeURIComponent('{"id":"p1"}')}&perspective=latest`;
    const { delivery, calls } = fake({ [path]: () => Response.json({ data: { post: { title: 'T' } }, extensions: { cost: { estimated_records: 1 } } }) });
    const result = await createDeliveryClient(delivery, { perspective: 'latest' }).graphql(POST, { id: 'p1' });
    const title: string | null | undefined = result.data?.post?.title;
    expect([title, calls]).toEqual(['T', [path]]);
  });

  it('data のない 4xx は DeliveryError で、code はエラーの extensions.code', async () => {
    const { delivery } = fake({ [`/graphql?documentId=${encodeURIComponent(`sha256:${'b'.repeat(64)}`)}`]: () => Response.json({ errors: [{ message: 'not found', extensions: { code: 'graphql_document_not_found', request_id: 'r1' } }] }, { status: 404 }) });
    const failed = await createDeliveryClient(delivery).graphql(SITE).catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(DeliveryError);
    expect(failed).toMatchObject({ status: 404, code: 'graphql_document_not_found', requestId: 'r1' });
  });

  it('一式で同じ path を取得済みなら、その結果を使う', async () => {
    const results = { [graphqlPath(POST, { id: 'p1' })]: { status: 200, body: { data: { post: { title: 'B' } } } } };
    const { delivery, calls } = fake({ [`/bundle?path=${encodeURIComponent(graphqlPath(POST, { id: 'p1' }))}`]: () => Response.json({ results }) });
    const client = createDeliveryClient(delivery);
    await client.prefetch([graphqlPath(POST, { id: 'p1' })]);
    expect((await client.graphql(POST, { id: 'p1' })).data).toEqual({ post: { title: 'B' } });
    expect(calls).toHaveLength(1);
  });
});
