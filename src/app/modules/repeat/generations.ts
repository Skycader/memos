import { DAY, intervalOf, Schedule } from './schedule';
import { ADULT_INTERVAL_MS, INDENT, share } from './status';
import { readOption, rejectEquals, noValue } from '../core/models/options';

/**
 * The full section of `status -f`: the cards by the time range of their rest (`next - prev`) as a vertical ASCII
 * histogram with a y-axis. Pure: nothing is read here, the cards are given
 */

export const STATUS_USAGE = 'Usage: status [-f|--full] [path]';

/** 1m = 30 days, 1y = 365 days */
export const MONTH = 30 * DAY;
export const YEAR = 365 * DAY;

/** the buckets, half-open `[from, to)`; the last one has no end (`>= 1825d`) */
export const BUCKETS: { label: string; from: number }[] = [
  { label: '<7d', from: 0 },
  { label: '7-30d', from: 7 * DAY },
  { label: '1-3m', from: MONTH },
  { label: '3-6m', from: 3 * MONTH },
  { label: '6-12m', from: 6 * MONTH },
  { label: '1-2y', from: YEAR },
  { label: '2-3y', from: 2 * YEAR },
  { label: '3-5y', from: 3 * YEAR },
  { label: '>5y', from: 5 * YEAR },
];

/** the labels of the buckets, in the order of the chart */
export const LABELS: string[] = BUCKETS.map(({ label }) => label);

/** the height of the chart in rows (the top row is the largest count) */
export const CHART_ROWS = 14;

/** the width of the column of one bucket, in characters; it grows when a count needs more */
export const COLUMN_WIDTH = 7;

/** a bar is this many `█` wide */
const BAR_WIDTH = 2;

/**
 * The bucket of a rest: the index in BUCKETS. `<7d` takes everything under 7 days (0, a new card, a negative or
 * broken value too), the last one takes everything from 1825 days
 * @param restMs `next - prev`, ms
 */
export function bucketOf(restMs: number): number {
  if (!Number.isFinite(restMs)) return 0;
  let found = 0;
  BUCKETS.forEach(({ from }, at) => {
    if (restMs >= from) found = at;
  });
  return found;
}

/** the numbers of the full section */
export interface Generations {
  total: number;
  /** rest <= 24 h (the weak ones, new and reset cards too) */
  children: number;
  /** rest > 24 h */
  adults: number;
  /** the median rest of all the cards, ms (0 for no cards) */
  median: number;
  /** the mean rest of all the cards, ms (0 for no cards) */
  mean: number;
  /** how many cards each bucket has, in the order of BUCKETS */
  counts: number[];
  /** the index of the bucket with the most cards (the first one on a tie); undefined for no cards */
  peak?: number;
}

/** count the cards of the scope by bucket */
export function generationsOf(cards: Schedule[]): Generations {
  const rests = cards.map(intervalOf).sort((a, b) => a - b);
  const counts = BUCKETS.map(() => 0);
  for (const rest of rests) counts[bucketOf(rest)]++;
  const total = rests.length;
  const middle = Math.floor(total / 2);
  const median = total === 0 ? 0 : total % 2 === 1 ? rests[middle] : (rests[middle - 1] + rests[middle]) / 2;
  const mean = total === 0 ? 0 : rests.reduce((sum, rest) => sum + rest, 0) / total;
  const adults = rests.filter((rest) => rest > ADULT_INTERVAL_MS).length;
  return {
    total,
    children: total - adults,
    adults,
    median,
    mean,
    counts,
    peak: total === 0 ? undefined : counts.indexOf(Math.max(...counts)),
  };
}

/** days with one decimal: 623.5d */
export function daysText(ms: number): string {
  return `${(Math.round((ms / DAY) * 10) / 10).toFixed(1)}d`;
}

/** the percent of a share as text: a non-empty bucket is never shown as 0% */
function percentText(count: number, total: number): string {
  const whole = share(count, total);
  return count > 0 && whole === 0 ? '<1%' : `${whole}%`;
}

/** the text in the middle of a cell of `width` characters (the extra space goes to the right) */
function centered(text: string, width: number): string {
  const left = Math.max(0, Math.floor((width - text.length) / 2));
  return (' '.repeat(left) + text).padEnd(width);
}

/**
 * The lines of the full section: the summary, then the vertical histogram: the y-axis with numeric ticks on the left
 * (the top is the largest count, the step is top / rows), `█` bars up from the `+---` baseline, the labels of all
 * the buckets under it and the counts (0 too) under the labels. Monochrome text, aligned in a monospace font
 */
export function renderFull(found: Generations): string[] {
  const key = (text: string) => text.padEnd(14);
  const hours = ADULT_INTERVAL_MS / 3_600_000;
  const peak =
    found.peak === undefined
      ? '-'
      : `${LABELS[found.peak]}  ${percentText(found.counts[found.peak], found.total)} (${found.counts[found.peak]})`;
  const lines = [
    'Full state (by rest)',
    '',
    `${key('Total cards')}${found.total}`,
    `${key('Children')}${found.children} (rest <= ${hours}h)`,
    `${key('Adults')}${found.adults} (rest > ${hours}h)`,
    `${key('Median rest')}${daysText(found.median)}`,
    `${key('Mean rest')}${daysText(found.mean)}`,
    `${key('Peak')}${peak}`,
    '',
  ];

  const top = Math.max(0, ...found.counts);
  const width = Math.max(COLUMN_WIDTH, ...found.counts.map((count) => String(count).length + 2));
  const tick = (row: number) => String(Math.round((top * row) / CHART_ROWS));
  const tickWidth = tick(CHART_ROWS).length;
  /** a non-empty bucket has a bar of at least one row */
  const heights = found.counts.map((count) => (count > 0 ? Math.max(1, Math.round((count * CHART_ROWS) / top)) : 0));
  const left = Math.floor((width - BAR_WIDTH) / 2);
  const gutter = ' '.repeat(tickWidth + 2);

  for (let row = CHART_ROWS; row >= 1; row--) {
    const cells = heights.map((height) => (height >= row ? ' '.repeat(left) + '█'.repeat(BAR_WIDTH) : '').padEnd(width));
    lines.push(`${tick(row).padStart(tickWidth)} |${cells.join('')}`.trimEnd());
  }
  lines.push(`${' '.repeat(tickWidth)} +${'-'.repeat(width * BUCKETS.length)}`);
  lines.push(`${gutter}${LABELS.map((label) => centered(label, width)).join('')}`.trimEnd());
  lines.push(`${gutter}${found.counts.map((count) => centered(String(count), width)).join('')}`.trimEnd());
  return lines.map((line) => (line === '' ? line : INDENT + line));
}

/** what `status` was asked: the full section or not, and the path */
export interface StatusArgs {
  full: boolean;
  path?: string;
}

/**
 * `status [-f|--full] [path]`: `-f` and `--full` are one boolean flag (no colon), one path at most
 * @throws Error with the usage on an unknown flag, a value on a flag or two paths
 */
export function parseStatus(args: string[]): StatusArgs {
  let full = false;
  let path: string | undefined;
  for (const word of args) {
    rejectEquals(word);
    const option = readOption(word);
    if (option === undefined) {
      if (word.startsWith('-') || path !== undefined) throw new Error(STATUS_USAGE);
      path = word;
      continue;
    }
    if (option.flag !== '-f' && option.flag !== '--full') throw new Error(STATUS_USAGE);
    noValue(option, STATUS_USAGE);
    full = true;
  }
  return { full, path };
}
