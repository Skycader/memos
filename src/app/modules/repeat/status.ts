import { Review } from '../database/services/db';
import { cellWidth } from '../terminal/services/table';
import { formatSpan, intervalOf, Schedule } from './schedule';
import { startOfDay, summarize } from './stats';

/**
 * The dashboard of `status`: pure, the time is given, nothing is read here.
 *
 * Words: a card is REVIEWED when it was answered right (`right`, `same`) or started over (`fail`,
 * `/nullify`). `wrong` is not shown here (a wrong answer is not a state of a card) and `postpone`
 * is not a review, it is counted apart. So reviewed = right + fail.
 *
 * Power of a card is its rest, `intervalOf` (next - prev). Integrity is how much of the power of the
 * base is NOT waiting in the queue: (total - atRisk) / total, 100% when there is no power at all.
 * Cards put aside (`spec.suspended`) are not due and have no power here, as in `queue` and `ask`.
 */

/** the width of a bar, in characters */
export const BAR_WIDTH = 10;

const FULL = '▰';
const EMPTY = '▱';

/** what the dashboard needs of a card */
export type StatusCard = Schedule & { spec?: { suspended?: boolean } };

export interface Status {
  /** the cards in the scope, those put aside too */
  total: number;
  /** due now: next <= now, not put aside */
  due: number;
  /** when the nearest card that is not due comes, undefined when there is none (or something is due) */
  nextAt?: number;
  /** reviewed today: right (and same) + fail */
  reviewed: number;
  right: number;
  fail: number;
  postponed: number;
  /** the sum of the rests of the cards that are not put aside, ms */
  totalPower: number;
  /** the same of the cards that are due now, ms */
  atRiskPower: number;
}

/**
 * Count the dashboard
 * @param cards the cards under the path
 * @param reviews the review log of those cards (any period: only the local day of `now` is read)
 */
export function statusOf(cards: StatusCard[], reviews: Review[], now: number): Status {
  const active = cards.filter((card) => !card.spec?.suspended);
  const due = active.filter((card) => card.next <= now);
  const waiting = active.filter((card) => card.next > now).map((card) => card.next);
  const today = summarize('today', reviews, startOfDay(now));
  return {
    total: cards.length,
    due: due.length,
    nextAt: due.length === 0 && waiting.length > 0 ? Math.min(...waiting) : undefined,
    reviewed: today.right + today.fail,
    right: today.right,
    fail: today.fail,
    postponed: today.postponed,
    totalPower: active.reduce((sum, card) => sum + intervalOf(card), 0),
    atRiskPower: due.reduce((sum, card) => sum + intervalOf(card), 0),
  };
}

/** `0..100`, the whole percent of a share; 0 when the whole is 0 (no NaN) */
export function share(part: number, whole: number): number {
  return whole <= 0 ? 0 : Math.min(100, Math.max(0, Math.round((part / whole) * 100)));
}

/**
 * Integrity in percent: 100 when there is no power; never 100 while something is at risk, never 0 while
 * something is safe, so the rounding does not tell a lie
 */
export function integrityOf(status: Pick<Status, 'totalPower' | 'atRiskPower'>): number {
  if (status.totalPower <= 0) return 100;
  const safe = status.totalPower - status.atRiskPower;
  const percent = share(safe, status.totalPower);
  if (status.atRiskPower > 0) return Math.min(percent, 99);
  return percent;
}

/**
 * A bar of `width` characters, filled in proportion to `ratio` (0 to 1): `▰▰▰▱▱▱▱▱▱▱`. A ratio above
 * 0 fills at least one, a ratio under 1 leaves at least one empty
 */
export function bar(ratio: number, width = BAR_WIDTH): string {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(ratio) ? ratio : 0));
  let filled = Math.round(clamped * width);
  if (clamped > 0) filled = Math.max(1, filled);
  if (clamped < 1) filled = Math.min(width - 1, filled);
  return FULL.repeat(filled) + EMPTY.repeat(width - filled);
}

/** the left margin of every line: the dashboard does not stand at the edge of the screen */
export const INDENT = '  ';

/** the column of the labels, in cells */
const LABEL = 13;

/** a label padded to the column by the width a monospace font gives it */
function label(text: string): string {
  return text + ' '.repeat(Math.max(1, LABEL - cellWidth(text)));
}

/** what the Next line says */
export function nextText(status: Status, now: number): string {
  if (status.due > 0) return 'due now';
  if (status.nextAt !== undefined) return `in ${formatSpan(status.nextAt - now)}`;
  return 'no cards to wait for';
}

/**
 * The lines of the dashboard
 * @param path what the scope is called in the title
 */
export function renderStatus(path: string, status: Status, now: number): string[] {
  const dueShare = share(status.due, status.total);
  const integrity = integrityOf(status);
  const safe = status.totalPower - status.atRiskPower;
  const lines = [
    `Status — ${path}`,
    '',
    `${label('⏰︎ Next')}${nextText(status, now)}`,
    `${label('☰ Today')}❐ ${status.reviewed} reviewed (${status.right} right, ${status.fail} fail, ${status.postponed} postponed)`,
    '',
    `${label('Due')}${status.due} / ${status.total} card${status.total === 1 ? '' : 's'}`,
    `${label('')}${bar(status.total > 0 ? status.due / status.total : 0)} ${dueShare}%`,
    '',
    `${label('Integrity')}${integrity}%  (safe ${formatSpan(safe)} / total ${formatSpan(status.totalPower)})`,
    `${label('')}${bar(integrity / 100)}  at risk ${formatSpan(status.atRiskPower)}`,
  ];
  return lines.map((line) => (line === '' ? line : INDENT + line));
}
