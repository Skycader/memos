import { DAY, formatSpan, intervalOf, Schedule } from './schedule';
import { ADULT_INTERVAL_MS, bar, INDENT, share } from './status';
import { readOption, rejectEquals, noValue } from '../core/models/options';

/**
 * The full section of `status -f`: the cards by the generation of their rest (`next - prev`), "by steps" only.
 * Pure: nothing is read here, the cards are given
 */

export const STATUS_USAGE = 'Usage: status [-f|--full] [path]';

/** the biggest step shown, in days: 2^11 = 2048; a longer rest goes into this bucket too */
export const LAST_STEP_EXPONENT = 11;

/** `0` (less than a day of rest), then `1d, 2d, 4d, ... 1024d, 2048d` */
export const GENERATIONS: string[] = ['0', ...Array.from({ length: LAST_STEP_EXPONENT + 1 }, (_, at) => `${2 ** at}d`)];

/** the width of a bar of the histogram, in characters */
export const HISTOGRAM_WIDTH = 20;

/**
 * The generation of a rest: the index in GENERATIONS. A rest under one day is `0`; else the nearest power of two in
 * days, `2 ** Math.round(Math.log2(days))` (the exponent is rounded: 1.4 d is 1d, 1.5 d is 2d, 2.9 d and 3 d are 4d),
 * and everything above the last step is the last one
 * @param restMs `next - prev`, ms
 */
export function generationOf(restMs: number): number {
  if (!Number.isFinite(restMs) || restMs < DAY) return 0;
  const exponent = Math.round(Math.log2(restMs / DAY));
  return 1 + Math.min(LAST_STEP_EXPONENT, Math.max(0, exponent));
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
  /** the mean rest of all the cards, ms, rounded (0 for no cards) */
  mean: number;
  /** how many cards each generation has, in the order of GENERATIONS */
  counts: number[];
  /** the index of the generation with the most cards (the first one on a tie); undefined for no cards */
  peak?: number;
}

/** count the cards of the scope by generation */
export function generationsOf(cards: Schedule[]): Generations {
  const rests = cards.map(intervalOf).sort((a, b) => a - b);
  const counts = GENERATIONS.map(() => 0);
  for (const rest of rests) counts[generationOf(rest)]++;
  const total = rests.length;
  const middle = Math.floor(total / 2);
  const median = total === 0 ? 0 : total % 2 === 1 ? rests[middle] : Math.floor((rests[middle - 1] + rests[middle]) / 2);
  const mean = total === 0 ? 0 : Math.round(rests.reduce((sum, rest) => sum + rest, 0) / total);
  const adults = rests.filter((rest) => rest > ADULT_INTERVAL_MS).length;
  const most = Math.max(...counts);
  return {
    total,
    children: total - adults,
    adults,
    median,
    mean,
    counts,
    peak: total === 0 ? undefined : counts.indexOf(most),
  };
}

/** the percent of a share as text: a non-empty generation is never shown as 0% */
function percentText(count: number, total: number): string {
  const whole = share(count, total);
  return count > 0 && whole === 0 ? '<1%' : `${whole}%`;
}

/**
 * The lines of the full section: the summary and the horizontal histogram, one line per generation that has cards.
 * Monochrome text only (`▰` / `▱`), the labels, the bars, the percents and the counts line up in a monospace font
 */
export function renderFull(found: Generations): string[] {
  const pad = (text: string, width: number) => text + ' '.repeat(Math.max(0, width - text.length));
  const key = (text: string) => pad(text, 14);
  const peak =
    found.peak === undefined
      ? '-'
      : `${GENERATIONS[found.peak]}  ${percentText(found.counts[found.peak], found.total)} (${found.counts[found.peak]})`;
  const lines = [
    'Full state (by steps)',
    '',
    `${key('Total cards')}${found.total}`,
    `${key('Children')}${found.children} (rest <= ${ADULT_INTERVAL_MS / 3_600_000}h)`,
    `${key('Adults')}${found.adults} (rest > ${ADULT_INTERVAL_MS / 3_600_000}h)`,
    `${key('Median rest')}${formatSpan(found.median)}`,
    `${key('Mean rest')}${formatSpan(found.mean)}`,
    `${key('Peak')}${peak}`,
    '',
  ];
  if (found.total === 0) return [...lines, 'no cards'].map((line) => (line === '' ? line : INDENT + line));

  const shown = found.counts.map((count, at) => ({ count, at })).filter(({ count }) => count > 0);
  const labelWidth = Math.max(...shown.map(({ at }) => GENERATIONS[at].length));
  const percents = shown.map(({ count }) => percentText(count, found.total));
  const percentWidth = Math.max(...percents.map((text) => text.length));
  const countWidth = Math.max(...shown.map(({ count }) => String(count).length));
  shown.forEach(({ count, at }, row) => {
    lines.push(
      `${GENERATIONS[at].padStart(labelWidth)}  ${bar(count / found.total, HISTOGRAM_WIDTH)} ` +
        `${percents[row].padStart(percentWidth)}  ${String(count).padStart(countWidth)}`
    );
  });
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
