import type { CalendarFailureKind, SearchFailureKind, SearchGrouping, SearchPerformanceQuery, SearchPropertyAccess } from './types.ts';
import { plainDateOf } from '../../internal/temporal.ts';
import { allOf } from '../../internal/allOf.ts';

/* カレンダーと検索の実績のポートの値（型は文書 app.json の生成） */

export const CALENDAR_EVENT_CHANGED = 'calendar.event_changed';
export const CALENDAR_CHANNEL_STATE_CHANGED = 'calendar.channel_state_changed';
/** 上限（鍵と題と説明の字数、1回に読むチャネルの数、空きの読み取りを使い回す秒数） */
export const CALENDAR_LIMITS = { keyMaxChars: 200, titleMaxChars: 200, descriptionMaxChars: 2000, channelsMax: 100, busyReuseSec: 60 } as const satisfies Readonly<Record<string, number>>;
/** カレンダーのポートの結果（失敗は区分だけ） */
export type CalendarResult<T> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; kind: CalendarFailureKind }>;
/** 予定の鍵の形か */
const isCalendarKey = (key: string): boolean => key.length > 0 && key.length <= CALENDAR_LIMITS.keyMaxChars;

export const SEARCH_CHANNEL_STATE_CHANGED = 'search.channel_state_changed';
/** 上限（1回に読む行の数、URL の字数） */
export const SEARCH_LIMITS = { rowsMax: 25_000, urlMaxChars: 2048 } as const satisfies Readonly<Record<string, number>>;
export const SEARCH_GROUPINGS = allOf<SearchGrouping>()(['site', 'page', 'page_query']);
const SEARCH_PROPERTY_ACCESSES = allOf<SearchPropertyAccess>()(['owner', 'full', 'restricted', 'unverified']);
/** 検索の実績のポートの結果（失敗は区分だけ） */
export type SearchResult<T> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; kind: SearchFailureKind }>;

const isCount = (value: number, min: number, max: number): boolean => Number.isInteger(value) && value >= min && value <= max;

/** 実績の読み取りの条件が正しいか（日付の範囲、まとめ方、行の数と位置） */
export const isSearchPerformanceQuery = (query: SearchPerformanceQuery): boolean =>
  plainDateOf(query.from) !== null &&
  plainDateOf(query.to) !== null &&
  query.from <= query.to &&
  (SEARCH_GROUPINGS as readonly string[]).includes(query.grouping) &&
  isCount(query.limit, 1, SEARCH_LIMITS.rowsMax) &&
  isCount(query.offset ?? 0, 0, Number.MAX_SAFE_INTEGER);
