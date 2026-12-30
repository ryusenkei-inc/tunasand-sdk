import type { Weekday } from './instants.ts';

/* 時間帯と週の始まりの既定（依存を持たない。束に入る SDK の入口 code が読む） */

/** 時間帯の既定（プロジェクトの作成の既定、プロジェクトのない宛先へのメール） */
export const DEFAULT_TIME_ZONE = 'Asia/Tokyo' as const satisfies string;

/** 週の始まりの既定（日曜。日本の暦、OS、カレンダーのソフトウェアの日本語の既定） */
export const DEFAULT_WEEK_START: Weekday = 0;
