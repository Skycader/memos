import { Review } from '../database/services/db';
import { cellWidth } from '../terminal/services/table';
import { formatSpan, HOUR, intervalOf, Schedule } from './schedule';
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
 * Every card of the scope counts.
 */

/** the width of a bar, in characters */
export const BAR_WIDTH = 10;

const FULL = '▰';
const EMPTY = '▱';

/**
 * An adult is a card whose rest (`next - prev`) is MORE than this (a day, symbolic): the base of such a card is stable.
 * A new or reset card has no rest (0), so it is not an adult; exactly this long is not an adult either. Every card that
 * is not an adult (rest <= this) is a weak one
 */
export const ADULT_INTERVAL_MS = 24 * HOUR;

/** true when the card is an adult: rest strictly above ADULT_INTERVAL_MS */
export const isAdult = (card: Schedule): boolean => intervalOf(card) > ADULT_INTERVAL_MS;

/** what the dashboard needs of a card; `icon` is the icon of its directory (the command fills it) */
export type StatusCard = Schedule & { id?: string; icon?: string; spec?: { fails?: number; born?: number } };

/** the weakest adult: the shortest rest */
export interface Weakest {
  id: string;
  /** the icon of the directory of the card, when it has one */
  icon?: string;
  /** its rest, ms */
  interval: number;
  fails: number;
}

export interface Status {
  /** the cards in the scope */
  total: number;
  /** due now: next <= now */
  due: number;
  /** when the nearest card that is not due comes, undefined when there is none (or something is due) */
  nextAt?: number;
  /** reviewed today: right (and same) + fail */
  reviewed: number;
  right: number;
  fail: number;
  postponed: number;
  /** the sum of the rests of all the cards, ms */
  totalPower: number;
  /** the same of the cards that are due now, ms */
  atRiskPower: number;
  /** cards that are not due yet but become due before the local day ends: now < next <= 23:59:59.999 */
  laterToday: number;
  /** the adults: cards with a rest longer than ADULT_INTERVAL_MS */
  adults: number;
  /** the adult with the shortest rest; undefined when there are no adults */
  weakest?: Weakest;
}

/** the last moment of the local day of `now` */
export function endOfDay(now: number): number {
  const date = new Date(now);
  date.setHours(23, 59, 59, 999);
  return date.getTime();
}

/**
 * The weakest of the cards: the shortest rest; with equal rests more fails, then the older one (the smaller born, a card
 * without it goes after the ones that have it), then the smaller id
 */
export function weakestOf(cards: StatusCard[]): Weakest | undefined {
  /** no born is the youngest: it goes after every card that has one (no Infinity - Infinity) */
  const born = (card: StatusCard) => card.spec?.born ?? Number.MAX_SAFE_INTEGER;
  const order = (a: StatusCard, b: StatusCard): number =>
    intervalOf(a) - intervalOf(b) ||
    (b.spec?.fails ?? 0) - (a.spec?.fails ?? 0) ||
    born(a) - born(b) ||
    (a.id ?? '').localeCompare(b.id ?? '');
  const first = [...cards].sort(order)[0];
  return (
    first && {
      id: first.id ?? '-',
      ...(first.icon ? { icon: first.icon } : {}),
      interval: intervalOf(first),
      fails: first.spec?.fails ?? 0,
    }
  );
}

/**
 * Count the dashboard
 * @param cards the cards under the path
 * @param reviews the review log of those cards (any period: only the local day of `now` is read)
 */
export function statusOf(cards: StatusCard[], reviews: Review[], now: number): Status {
  const due = cards.filter((card) => card.next <= now);
  const waiting = cards.filter((card) => card.next > now).map((card) => card.next);
  const today = summarize('today', reviews, startOfDay(now));
  return {
    total: cards.length,
    due: due.length,
    nextAt: due.length === 0 && waiting.length > 0 ? Math.min(...waiting) : undefined,
    reviewed: today.right + today.fail,
    right: today.right,
    fail: today.fail,
    postponed: today.postponed,
    totalPower: cards.reduce((sum, card) => sum + intervalOf(card), 0),
    atRiskPower: due.reduce((sum, card) => sum + intervalOf(card), 0),
    laterToday: cards.filter((card) => card.next > now && card.next <= endOfDay(now)).length,
    adults: cards.filter(isAdult).length,
    weakest: weakestOf(cards.filter(isAdult)),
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
  /** the bar of Due is the Resting share (the cards that are not due): fuller is healthier */
  const resting = status.total - status.due;
  const restingShare = share(resting, status.total);
  const integrity = integrityOf(status);
  const safe = status.totalPower - status.atRiskPower;
  /** what is left of the local day: the cards due now and the ones that come before midnight */
  const left = status.due + status.laterToday;
  /** the weakest adult is named when there are adults: the icon of its directory (if any), the id, the rest, the fails */
  const weakest = status.weakest
    ? `  weakest: ${status.weakest.icon ? status.weakest.icon + ' ' : ''}${status.weakest.id} ${formatSpan(status.weakest.interval)} (${status.weakest.fails} fail${status.weakest.fails === 1 ? '' : 's'})`
    : '';
  /** keep the two ❐ lines aligned by reusing the exact prefix (symbol width varies across terminals) */
  const todayReviewed = `${label('☰ Today')}❐ ${status.reviewed} reviewed (${status.right} right, ${status.fail} fail, ${status.postponed} postponed)`;
  const todayPrefix = todayReviewed.slice(0, todayReviewed.indexOf('❐'));
  const lines = [
    `Status — ${path}`,
    '',
    `${label('⏰︎ Next')}${nextText(status, now)}`,
    todayReviewed,
    `${todayPrefix}❐ ${left} card${left === 1 ? '' : 's'} left today (${status.due} due now, ${status.laterToday} later)`,
    '',
    `${label('⌛︎ Due')}${status.due} / ${status.total} card${status.total === 1 ? '' : 's'}`,
    `${label('')}${bar(status.total > 0 ? resting / status.total : 0)} ${restingShare}%`,
    '',
    `${label('⬢ Integrity')}${integrity}%  (safe ${formatSpan(safe)} / total ${formatSpan(status.totalPower)})`,
    `${label('')}${bar(integrity / 100)}  at risk ${formatSpan(status.atRiskPower)}`,
    '',
    `${label('⬟ Adults')}${status.adults} / ${status.total} card${status.total === 1 ? '' : 's'} (rest > ${ADULT_INTERVAL_MS / HOUR}h)`,
    `${label('')}${bar(status.total > 0 ? status.adults / status.total : 0)} ${share(status.adults, status.total)}%${weakest}`,
  ];
  return lines.map((line) => (line === '' ? line : INDENT + line));
}
