import { dueOrder } from '../../repeat/queue';
import { rottenOf } from '../../repeat/rotten';
import { ageOf, intervalOf, Schedule } from '../../repeat/schedule';

/**
 * The order of the cards of `ls --sort:`, and the cut of the page. Pure: the time is given, nothing is read.
 * The cards are all sorted first and only then cut, so a page is a piece of the sorted list
 */

export type SortKey = 'rotten' | 'interval' | 'last-repeat' | 'repeat-in' | 'queue';

/** a sort as `--sort:` names it */
export interface LsSort {
  key: SortKey;
  /** the biggest first; for `queue` it has no meaning (the order is the one of ask) */
  desc: boolean;
}

/** how many cards a page holds when no size is given */
export const LS_PAGE_SIZE = 10;

/** what a criterion measures, and the direction it has when `:asc` or `:desc` is not said */
const CRITERIA: Record<Exclude<SortKey, 'queue'>, { value: (card: Schedule, now: number) => number; desc: boolean }> = {
  rotten: { value: rottenOf, desc: true },
  interval: { value: (card) => intervalOf(card), desc: true },
  'last-repeat': { value: ageOf, desc: true },
  'repeat-in': { value: (card, now) => card.next - now, desc: false },
};

/** the names of the criteria, with their short forms */
const NAMES: Record<string, SortKey> = {
  rotten: 'rotten',
  r: 'rotten',
  interval: 'interval',
  i: 'interval',
  'last-repeat': 'last-repeat',
  last: 'last-repeat',
  'repeat-in': 'repeat-in',
  in: 'repeat-in',
  queue: 'queue',
  q: 'queue',
};

/** the words `--sort:` takes, for the usage line and for Tab */
export const SORT_WORDS = ['rotten', 'interval', 'last-repeat', 'repeat-in', 'queue'];

/**
 * `rotten`, `r`, `interval:asc`, `last:desc`, `in`, `queue`: a criterion and, after a colon, the direction
 * @throws Error on an unknown criterion or direction
 */
export function parseSort(text: string): LsSort {
  const [name, direction, ...extra] = text.toLowerCase().split(':');
  const key = NAMES[name];
  if (key === undefined || extra.length > 0 || (direction !== undefined && !['asc', 'desc'].includes(direction)))
    throw new Error(
      `Sort by rotten (r), interval (i), last-repeat (last), repeat-in (in) or queue (q), ` +
        `then :asc or :desc if you want, not "${text}"`
    );
  /** the order of the queue is fixed: a direction is read and not used */
  if (key === 'queue') return { key, desc: true };
  return { key, desc: direction === undefined ? CRITERIA[key].desc : direction === 'desc' };
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** what the sorting reads of a card */
export type Sortable = Schedule & { id: string; owner?: string; priority?: number; spec?: { suspended?: boolean } };

/**
 * The cards in the order asked for; equal cards go by id, so the order never depends on how the database
 * returned them. `queue` is the order of `ask` (`dueOrder`: the priority, the need, the id) for the cards that
 * are due, then the others: the soonest to come back first
 * @param priorities the priorities of the directories (see directoryPriorities), for `queue`
 */
export function sortCards<T extends Sortable>(
  cards: T[],
  now: number,
  sort: LsSort,
  priorities: Map<string, number> = new Map()
): T[] {
  if (sort.key === 'queue') {
    const due = dueOrder(
      cards.map((card) => ({ card })),
      now,
      priorities
    ).map(({ card }) => card);
    const taken = new Set(due);
    const rest = cards
      .filter((card) => !taken.has(card))
      .sort((a, b) => a.next - b.next || byId(a, b));
    return [...due, ...rest];
  }

  const value = CRITERIA[sort.key].value;
  const sign = sort.desc ? -1 : 1;
  return [...cards].sort((a, b) => sign * (value(a, now) - value(b, now)) || byId(a, b));
}

/**
 * The piece of the sorted cards that is asked for
 * @param page counted from 1
 * @param size cards in a page
 * @param whole no cut at all (`--all` without a page)
 */
export function slicePage<T>(cards: T[], page: number, size: number, whole: boolean): T[] {
  return whole ? cards : cards.slice((page - 1) * size, (page - 1) * size + size);
}
