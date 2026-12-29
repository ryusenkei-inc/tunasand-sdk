/* レコードの値の型（項目はプロジェクトのコンテンツスキーマで決まり、文書の型は項目を持たない） */

/** 管理の形のレコード（項目はコンテンツスキーマ、_で始まる key は表示名 _label、公開の状態、版、操作の可否などのシステムの値） */
export type ManagedRecord = Readonly<{ _id: string; _slug: string; _label: string } & Readonly<Record<string, unknown>>>;

/** 一覧の1ページ */
export type RecordsPage<T = ManagedRecord> = Readonly<{ data: readonly T[]; next_cursor: string | null }>;
