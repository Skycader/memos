import { DAY } from '../repeat/schedule';

/**
 * The time window of the review log: `--range:<days>[:<days>]` and `--last-month`. Pure: the time is given.
 * A window is half open, `from <= at < to`, so the chunks `--range:0:30` and `--range:30:60` never share a line
 */
export interface LogWindow {
  /** the oldest moment that is inside, ms (-Infinity: no limit) */
  from: number;
  /** the first moment that is outside, ms (Infinity: no limit) */
  to: number;
}

/** the last month is the last 30 days from now, not a calendar month */
export const MONTH = 30 * DAY;

/** what is inside no window: the whole log */
export const WHOLE: LogWindow = { from: -Infinity, to: Infinity };

export const RANGE_USAGE = '--range:<days>[:<days>]';

/** is a moment inside a window */
export const inWindow = (at: number, window: LogWindow): boolean => at >= window.from && at < window.to;

/**
 * Read the value of `--range:`
 *   30     the last 30 days: now back 30 days (`at >= now - 30d`, up to now)
 *   30:60  the month between -60 and -30 days (`now - 60d <= at < now - 30d`); 0:30 is the last 30 days too
 * @param value what follows `--range:`
 * @throws Error unless it is `D` (a whole number above 0) or `A:B` (whole numbers, B above A)
 */
export function parseRange(value: string | undefined, now: number): LogWindow {
  const bad = () =>
    new Error(`Bad range "${value ?? ''}": use ${RANGE_USAGE}, whole days, the second above the first (--range:30, --range:30:60)`);
  if (value === undefined || value === '') throw bad();
  const parts = value.split(':');
  if (parts.length > 2 || parts.some((part) => !/^\d{1,6}$/.test(part))) throw bad();
  const [first, second] = parts.map(Number);
  if (second === undefined) {
    if (first < 1) throw bad();
    return { from: now - first * DAY, to: Infinity };
  }
  if (second <= first) throw bad();
  return { from: now - second * DAY, to: first === 0 ? Infinity : now - first * DAY };
}

/** `clearlog --last-month`: everything OLDER than the last 30 days (the last month stays) */
export const olderThanMonth = (now: number): LogWindow => ({ from: -Infinity, to: now - MONTH });
