/* 一覧のページの形とカーソルの送り（公開の API の一覧の応答はどれも ListPage に代入できる） */

/** 管理の形のレコード（項目はコンテンツスキーマ、_で始まる key は表示名 _label、公開の状態、版、操作の可否などのシステムの値） */
export type ManagedRecord = Readonly<{ _id: string; _slug: string; _label: string } & Readonly<Record<string, unknown>>>;

/** 一覧の1ページ（next_cursor は次のページの cursor、最後のページは null。件数は :count で読む） */
export type ListPage<T = ManagedRecord> = Readonly<{ data: readonly T[]; next_cursor: string | null }>;

/** 一覧の送りの位置（読んだページごとの cursor と、そのページの始めの行の位置 offset。先頭は始めのページ） */
export type ListPosition = readonly Readonly<{ cursor: string | null; offset: number }>[];

/** 始めのページの位置（絞り込みと検索を変えたら、この位置に戻す） */
export const LIST_START: ListPosition = [{ cursor: null, offset: 0 }];

/** 部品の paging の値（start と end は1から数えた今のページの行の位置で、空のページは0。前と次のページがあるときだけ onPrevious と onNext） */
export type ListPaging = Readonly<{ start: number; end: number; onPrevious?: () => void; onNext?: () => void }>;

/** 今のページを読む cursor（始めのページは null） */
export const listCursorOf = (position: ListPosition): string | null => position.at(-1)?.cursor ?? null;

/** 今のページの部品の paging の値（onPrevious と onNext は前と次のページの位置を move に渡す。page は今の位置で読んだページ） */
export function listPagingOf(position: ListPosition, page: ListPage<unknown> | undefined, move: (next: ListPosition) => void): ListPaging {
  const offset = position.at(-1)?.offset ?? 0;
  const rows = page?.data.length ?? 0;
  const next = page?.next_cursor ?? null;
  return {
    start: rows ? offset + 1 : 0,
    end: rows ? offset + rows : 0,
    ...(position.length > 1 && { onPrevious: () => move(position.slice(0, -1)) }),
    ...(next !== null && { onNext: () => move([...position, { cursor: next, offset: offset + rows }]) }),
  };
}
