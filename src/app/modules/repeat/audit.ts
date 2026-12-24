import { Schedule } from './schedule';

/**
 * The auditor `ask r`: cards from OUTSIDE the due queue, pulled to check that they are still known.
 * Pure: the time and the random number are given, nothing is read here.
 *
 * Randomness is only for choosing the card, never the side (see planRound, spec.round).
 */

/** what the auditor needs of a card */
export type Auditable = Schedule & { id: string; spec: { suspended?: boolean; review?: number } };

/** the words that turn `ask` into the auditor */
export const AUDIT_WORDS = ['r', 'random'];

/** the options of `ask r [max] [N] [path]` */
export interface AuditArgs {
  /** rank by the longest rest instead of drawing at random */
  max: boolean;
  /** how many cards to audit in one call */
  count: number;
  path?: string;
}

/** is this the first word of `ask r` / `ask random` */
export function isAuditWord(word: string | undefined): boolean {
  return word !== undefined && AUDIT_WORDS.includes(word.toLowerCase());
}

/**
 * The arguments after `r`: `[max] [N] [path]`
 * @throws Error on anything else, or on N below 1
 */
export function parseAudit(args: string[]): AuditArgs {
  const usage = 'Usage: ask r [max] [N] [path]';
  let rest = args;
  const max = rest[0]?.toLowerCase() === 'max';
  if (max) rest = rest.slice(1);
  let count = 1;
  if (rest[0] !== undefined && /^\d+$/.test(rest[0])) {
    count = Number(rest[0]);
    if (count < 1) throw new Error('How many cards to audit: 1 or more');
    rest = rest.slice(1);
  }
  if (rest.length > 1) throw new Error(usage);
  return { max, count, path: rest[0] };
}

/** the cards that may be audited: not due yet (`next > now`) and not put aside */
export function auditCandidates<T extends { card: Auditable }>(items: T[], now: number): T[] {
  return items.filter(({ card }) => card.next > now && !card.spec.suspended);
}

/** the longest rest first (`next - prev`), then the fewest audits (`review`), then by id */
export function rankMax<T extends { card: Auditable }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) =>
      b.card.next - b.card.prev - (a.card.next - a.card.prev) ||
      (a.card.spec.review ?? 0) - (b.card.spec.review ?? 0) ||
      (a.card.id < b.card.id ? -1 : a.card.id > b.card.id ? 1 : 0)
  );
}

/**
 * Choose up to `count` cards to audit, never the same card twice in one call
 * @param random a number in [0, 1), given by a test; only used when `max` is off
 */
export function chooseAudit<T extends { card: Auditable }>(
  items: T[],
  now: number,
  options: { max: boolean; count: number },
  random: () => number = Math.random
): T[] {
  const pool = auditCandidates(items, now);
  if (options.max) return rankMax(pool).slice(0, options.count);

  const left = [...pool];
  const chosen: T[] = [];
  while (chosen.length < options.count && left.length > 0) {
    const at = Math.min(left.length - 1, Math.floor(random() * left.length));
    chosen.push(left.splice(at, 1)[0]);
  }
  return chosen;
}
