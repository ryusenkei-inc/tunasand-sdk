import type { CalendarFailureKind, SearchFailureKind, SearchPerformanceQuery } from './types.ts';
import { oneOf } from '../../internal/guards.ts';
import { plainDateOf } from '../../internal/temporal.ts';
import { CalendarEventChangedInputSchema, CalendarEventInputSchema, SearchGroupingSchema, SearchPerformanceQuerySchema } from '../../gen/app/schemas.gen.ts';

/* カレンダーと検索の実績のポートの値（型は文書 app.json の生成） */

export const CALENDAR_EVENT_CHANGED = 'calendar.event_changed';
export const CALENDAR_CHANNEL_STATE_CHANGED = 'calendar.channel_state_changed';
/** 上限（鍵と題と説明の字数。文書の CalendarEventChangedInput と CalendarEventInput） */
export const CALENDAR_LIMITS = { keyMaxChars: CalendarEventChangedInputSchema.properties.key.maxLength, titleMaxChars: CalendarEventInputSchema.properties.title.maxLength, descriptionMaxChars: CalendarEventInputSchema.properties.description.maxLength } as const;
/** カレンダーのポートの結果（失敗は区分だけ） */
export type CalendarResult<T> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; kind: CalendarFailureKind }>;
/** 予定の鍵の形か */
const isCalendarKey = (key: string): boolean => key.length > 0 && key.length <= CALENDAR_LIMITS.keyMaxChars;

export const SEARCH_CHANNEL_STATE_CHANGED = 'search.channel_state_changed';
/** 上限（1回に読む行の数。文書の SearchPerformanceQuery） */
export const SEARCH_LIMITS = { rowsMax: SearchPerformanceQuerySchema.properties.limit.maximum } as const;
export const SEARCH_GROUPINGS = SearchGroupingSchema.enum;
const isSearchGrouping = oneOf(SEARCH_GROUPINGS);
/** 検索の実績のポートの結果（失敗は区分だけ） */
export type SearchResult<T> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; kind: SearchFailureKind }>;

const isCount = (value: number, min: number, max: number): boolean => Number.isInteger(value) && value >= min && value <= max;

/** 実績の読み取りの条件が正しいか（日付の範囲、まとめ方、行の数と位置） */
export const isSearchPerformanceQuery = (query: SearchPerformanceQuery): boolean =>
  plainDateOf(query.from) !== null &&
  plainDateOf(query.to) !== null &&
  query.from <= query.to &&
  isSearchGrouping(query.grouping) &&
  isCount(query.limit, 1, SEARCH_LIMITS.rowsMax) &&
  isCount(query.offset ?? 0, 0, Number.MAX_SAFE_INTEGER);
