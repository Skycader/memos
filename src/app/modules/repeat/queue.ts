import { formatSpan, needOf, Schedule, Sided } from './schedule';

/**
 * The queue of repetition: pure, shared by `ask` and `queue`, so both see the same cards
 * in the same order.
 */

/** how many cards `queue full` lists */
export const QUEUE_PAGE = 10;

/** what the queue needs of a card */
export type Queued = Schedule & Sided & { id: string };

/** a directory as far as priorities are concerned */
export interface Prioritized {
  id: string;
  owner: string;
  priority?: number;
}

/**
 * The priority every directory has once the inheritance is done: its own, else its owner's,
 * else 0 (like a z-index: the bigger the earlier). A directory that hangs in a loop or has no
 * known owner stops at 0, so a damaged tree can not hang the queue
 * @returns directory id -> effective priority
 */
export function directoryPriorities(dirs: Prioritized[]): Map<string, number> {
  const byId = new Map(dirs.map((dir) => [dir.id, dir]));
  const done = new Map<string, number>();

  const of = (dir: Prioritized): number => {
    const known = done.get(dir.id);
    if (known !== undefined) return known;

    /** walk up until something is set or known, then give the answer to everything on the way */
    const way: Prioritized[] = [];
    let found = 0;
    let at: Prioritized | undefined = dir;
    for (let steps = 0; at !== undefined && steps < 100000; steps++) {
      const cached = done.get(at.id);
      if (cached !== undefined) {
        found = cached;
        break;
      }
      way.push(at);
      if (at.priority !== undefined) {
        found = at.priority;
        break;
      }
      at = byId.get(at.owner);
      if (at !== undefined && way.includes(at)) break;
    }
    /** the first of the way sets its own; those below it take the nearest value above */
    let current = found;
    for (let index = way.length - 1; index >= 0; index--) {
      current = way[index].priority ?? current;
      done.set(way[index].id, current);
    }
    return done.get(dir.id) ?? 0;
  };

  for (const dir of dirs) of(dir);
  return done;
}

/**
 * The priority of a card: its own if it has one, else that of its directory, else 0
 */
export function effectivePriority(
  card: { owner: string; priority?: number },
  priorities: Map<string, number>
): number {
  return card.priority ?? priorities.get(card.owner) ?? 0;
}

/**
 * The cards due now (`next <= now`), without those put aside (`spec.suspended`), in the order of study: the higher priority first, then the
 * most needed, then by id, so the order never depends on how the database returned the cards
 * @param priorities effective priorities of the directories (see directoryPriorities); without
 * them every card has the priority 0 unless it sets its own
 */
export function dueOrder<
  T extends {
    card: Schedule & { id: string; owner?: string; priority?: number; spec?: { suspended?: boolean } };
  },
>(
  items: T[],
  now: number,
  priorities: Map<string, number> = new Map()
): T[] {
  const rank = ({ card }: T) => effectivePriority({ owner: card.owner ?? '', priority: card.priority }, priorities);
  return items
    .filter(({ card }) => card.next <= now && !card.spec?.suspended)
    .sort(
      (a, b) =>
        rank(b) - rank(a) ||
        needOf(b.card, now) - needOf(a.card, now) ||
        (a.card.id < b.card.id ? -1 : a.card.id > b.card.id ? 1 : 0)
    );
}

/**
 * The question of a card as the queue shows it, never random: the question-only sides (they are
 * always shown by `ask`); when there are none, the first filled side
 */
export function questionOf(card: Sided): string {
  const marked = card.spec.qfields ?? [];
  const filled = card.contents.map((side, index) => ({ side, index })).filter(({ side }) => side.trim() !== '');
  const questions = filled.filter(({ index }) => marked.includes(index));
  const sides = questions.length > 0 ? questions : filled.slice(0, 1);
  return sides.map(({ side }) => side).join(' / ').replace(/\s+/g, ' ').trim();
}

/**
 * `queue` arguments: `[f|full|-f|N] [path]`
 * @returns how many cards to list (0 is only the summary) and the path, if any
 * @throws Error on anything else
 */
export function parseQueue(args: string[]): { limit: number; path?: string } {
  const usage = 'Usage: queue [full|N] [path]';
  let limit = 0;
  let rest = args;
  const first = args[0]?.toLowerCase();
  if (first !== undefined) {
    if (['f', '-f', 'full', '-full'].includes(first)) {
      limit = QUEUE_PAGE;
      rest = args.slice(1);
    } else if (/^\d+$/.test(first)) {
      limit = Number(first);
      if (limit < 1) throw new Error('How many cards to show: 1 or more');
      rest = args.slice(1);
    }
  }
  if (rest.length > 1) throw new Error(usage);
  return { limit, path: rest[0] };
}

/** a text cut to a width, with `…` where it was cut */
function cut(text: string, width: number): string {
  const chars = [...text];
  return chars.length <= width ? text : chars.slice(0, width - 1).join('') + '…';
}

/**
 * The table of the first `limit` due cards:
 * `id`, `question`, `need` (%), `wait` (dd:hh:mm since `next`), and `showing N of M due`
 */
export function queueTable(
  due: { card: Queued & { owner?: string; priority?: number } }[],
  limit: number,
  now: number,
  priorities?: Map<string, number>
): string {
  const shown = due.slice(0, limit);
  const prio = (card: { owner?: string; priority?: number }) =>
    effectivePriority({ owner: card.owner ?? '', priority: card.priority }, priorities ?? new Map());
  /** the column appears only when some priority is set: a plain queue stays as narrow as it was */
  const withPriority = shown.some(({ card }) => prio(card) !== 0);
  const rows = shown.map(({ card }) => [
    card.id,
    ...(withPriority ? [String(prio(card))] : []),
    cut(questionOf(card), 30),
    `${Math.round(needOf(card, now) * 100)}%`,
    formatSpan(now - card.next),
  ]);
  const head = withPriority ? ['id', 'prio', 'question', 'need', 'wait'] : ['id', 'question', 'need', 'wait'];
  const widths = head.map((title, at) => Math.max(title.length, ...rows.map((row) => [...row[at]].length)));
  const line = (row: string[]) =>
    row.map((cell, at) => cell + ' '.repeat(widths[at] - [...cell].length)).join('  ').trimEnd();
  return [
    line(head),
    ...rows.map(line),
    `showing ${rows.length} of ${due.length} due`,
  ].join('\n');
}
