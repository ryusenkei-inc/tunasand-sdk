import { Temporal } from 'temporal-polyfill';

/* 日付と時点の文字の解釈（Temporal。Temporal は解釈できない値で例外を投げるので、ここで null にする） */

/** 暦の日付の形（JSON Schema の pattern） */
export const PLAIN_DATE_PATTERN = '^\\d{4}-\\d{2}-\\d{2}$';
const PLAIN_DATE = new RegExp(PLAIN_DATE_PATTERN);

/** 暦の日付（`YYYY-MM-DD`、暦にある日。ほかは null） */
export function plainDateOf(text: string): Temporal.PlainDate | null {
  if (!PLAIN_DATE.test(text)) return null;
  try {
    return Temporal.PlainDate.from(text);
  } catch {
    return null;
  }
}

/** 時差つきの日時（RFC 3339）の時点（時差のない日時と日付だけの文字は null） */
export function instantOf(text: string): Temporal.Instant | null {
  try {
    return Temporal.Instant.from(text);
  } catch {
    return null;
  }
}

/** 時点の UTC の文字（ミリ秒の桁。`Date.prototype.toISOString` と同じ形） */
export const utcText = (at: Temporal.Instant): string => at.toString({ smallestUnit: 'millisecond' });

/** 時差つきの日時の UTC の文字（解釈できない値は null） */
export function utcTextOf(text: string): string | null {
  const at = instantOf(text);
  return at && utcText(at);
}
