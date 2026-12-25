import { intervalOf, MIN_INTERVAL, Schedule } from './schedule';

/**
 * How rotten a card is: the share of its own interval that was spent past the moment it was due.
 *   rotten = max(0, now - next) / max(next - prev, MIN_INTERVAL)
 * 6 h late with a rest of 24 h is 0.25, 10 h late with a rest of 100 h is 0.1; a card that is not due is 0.
 *
 * It is not `needOf`: that one also divides by the growth (`coef`, 2 by default), which is the
 * right thing for the order of `ask` and the wrong one for a measure of decay. Pure: the time is given
 */
export function rottenOf(card: Schedule, now: number): number {
  const overdue = now - card.next;
  if (overdue <= 0) return 0;
  return overdue / Math.max(intervalOf(card), MIN_INTERVAL);
}
