import { noValue, readOption, rejectEquals, valueOf } from '../core/models/options';
import { Schedule } from './schedule';

/**
 * The auditor `ask -r`: cards from OUTSIDE the due queue, pulled to check that they are still known.
 * Pure: the time and the random number are given, nothing is read here.
 *
 * Randomness is only for choosing the card, never the side (see planRound, spec.round).
 */

/** what the auditor needs of a card */
export type Auditable = Schedule & { id: string; spec: { suspended?: boolean; review?: number } };

/** the flags that turn `ask` into the auditor: the same thing, three names */
export const AUDIT_FLAGS = ['-r', '--random', '--review'];

/** the usage of the whole of `ask`, in every error */
export const ASK_USAGE = 'Usage: ask [path] | ask -r [--max[:N]] [--count:N] [path]';

/** what `ask` was asked for */
export interface AskArgs {
  /** the auditor (`-r`): cards that are not due */
  audit: boolean;
  /** rank by the longest rest instead of drawing at random (`--max`) */
  max: boolean;
  /** how many cards to audit in one call (`--max:N` or `--count:N`) */
  count: number;
  path?: string;
}

/** is this word one of the flags of the auditor */
export function isAuditFlag(word: string | undefined): boolean {
  return word !== undefined && AUDIT_FLAGS.includes(word.toLowerCase());
}

/** a count as typed: a whole number of 1 or more */
function countOf(text: string, flag: string): number {
  if (!/^\d+$/.test(text)) throw new Error(`${flag} takes a number of cards: ${flag}:3 (${ASK_USAGE})`);
  const count = Number(text);
  if (count < 1) throw new Error('How many cards to audit: 1 or more');
  return count;
}

/**
 * The arguments of `ask`:
 *   ask [path]                                  the cards that are due
 *   ask -r|--random|--review [--max[:N]] [--count:N] [path]
 *                                               the auditor: `--max` takes the longest rests first (`--max:3` the 3
 *                                               longest), `--count:N` audits N random cards; the path is the last word
 * The options take their value after a colon (`--max:3`), the old `ask r max 3` is not read
 * @throws Error with the usage on anything else
 */
export function parseAsk(args: string[]): AskArgs {
  const result: AskArgs = { audit: false, max: false, count: 1, path: undefined };
  let counted = false;
  for (const word of args) {
    const option = readOption(word);
    rejectEquals(word);
    if (option === undefined) {
      if (result.path !== undefined) throw new Error(ASK_USAGE);
      result.path = word;
    } else if (AUDIT_FLAGS.includes(option.flag)) {
      noValue(option, ASK_USAGE);
      result.audit = true;
    } else if (option.flag === '--max') {
      result.max = true;
      if (option.value !== undefined) {
        if (counted) throw new Error(`${ASK_USAGE} (the number of cards is given twice)`);
        result.count = countOf(option.value, '--max');
        counted = true;
      }
    } else if (option.flag === '--count') {
      if (counted) throw new Error(`${ASK_USAGE} (the number of cards is given twice)`);
      result.count = countOf(valueOf(option, ASK_USAGE), '--count');
      counted = true;
    } else {
      throw new Error(`Unknown option "${word}". ${ASK_USAGE}`);
    }
  }
  /** the old words are no longer read: say what to write */
  if (!result.audit && (result.path === 'r' || result.path === 'random'))
    throw new Error(`ask ${result.path} is not a command any more: write ask -r (or --random, --review)`);
  if (!result.audit && (result.max || counted)) throw new Error(`--max and --count belong to the auditor: ask -r --max:3 (${ASK_USAGE})`);
  return result;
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
