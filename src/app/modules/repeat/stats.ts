import { Review } from '../database/services/db';
import { DAY } from './schedule';

/**
 * Statistics out of the review log. Pure: the time is given, nothing is read here.
 *
 * An attempt is one answer: a right one (`right`, `same`), a wrong one (`wrong`) or a start over
 * (`fail`). `postpone` is not an attempt, it only moves a card. So
 *   accuracy = right / (right + wrong + fail)
 * A card answered right after two wrong answers is one right and two wrong attempts: the numbers
 * show how hard the cards are, not how many cards were known at the first try.
 */

export interface Period {
  /** the name of the row */
  name: string;
  /** reviews of any kind in the period */
  reviews: number;
  right: number;
  wrong: number;
  fail: number;
  postponed: number;
  /** right of all attempts, 0 to 1; undefined when there was no attempt */
  accuracy?: number;
  /** answers given in the flip mode, of all attempts */
  flipped: number;
  /** answers given after a tip, of all attempts */
  tips: number;
}

/** the start of the local day of the moment */
export function startOfDay(now: number): number {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** one row of the statistics for the lines from `since` on */
export function summarize(name: string, reviews: Review[], since: number): Period {
  const period: Period = { name, reviews: 0, right: 0, wrong: 0, fail: 0, postponed: 0, flipped: 0, tips: 0 };
  for (const review of reviews) {
    if (review.at < since) continue;
    period.reviews++;
    if (review.kind === 'postpone') {
      period.postponed++;
      continue;
    }
    if (review.kind === 'right' || review.kind === 'same') period.right++;
    else if (review.kind === 'wrong') period.wrong++;
    else period.fail++;
    if (review.mode === 'flip') period.flipped++;
    if (review.tip) period.tips++;
  }
  const attempts = period.right + period.wrong + period.fail;
  if (attempts > 0) period.accuracy = period.right / attempts;
  return period;
}

/**
 * The rows `today`, `7 days` (this day and the six before it) and `all`
 */
export function periods(reviews: Review[], now: number): Period[] {
  const today = startOfDay(now);
  return [
    summarize('today', reviews, today),
    summarize('7 days', reviews, today - 6 * DAY),
    summarize('all', reviews, 0),
  ];
}

/** `87%`, or `-` when there was no attempt */
export function percent(value: number | undefined): string {
  return value === undefined ? '-' : `${Math.round(value * 100)}%`;
}
