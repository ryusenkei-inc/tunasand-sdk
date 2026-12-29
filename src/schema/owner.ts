/* 旧い版のコレクションの持ち主 owner
   インストールとコレクションの対応はインストールの記録（結び付き）だけが持つ
   旧い版と旧い入力の owner は、読み込みと保存の入力で外す */

/** コレクションの owner を外した値（読めない値はそのまま返す、外すものがなければ同じ値） */
export function withoutOwners<T>(input: T): T {
  if (typeof input !== 'object' || input === null || !Array.isArray((input as { collections?: unknown }).collections)) return input;
  const collections = (input as unknown as { collections: unknown[] }).collections;
  if (!collections.some((c) => typeof c === 'object' && c !== null && 'owner' in c)) return input;
  return { ...input, collections: collections.map((c) => (typeof c === 'object' && c !== null && 'owner' in c ? (({ owner: _owner, ...rest }) => rest)(c as Record<string, unknown>) : c)) } as T;
}
