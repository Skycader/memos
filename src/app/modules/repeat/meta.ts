import { CardSPEC } from '../core/models/spec.model';
import { DAY, HOUR, MINUTE, parseSpan } from './schedule';

/**
 * The meta fields of a card (`maxInterval`, `coef`, `tip`, `tags` and the counters `laps`, `fails`,
 * `maxReached`): parsing what the user types, and the pure rules that change a spec.
 * They live in the `spec` of the card, so export and import carry them with it.
 * Pure: no Angular, no Dexie.
 */

/** a card that was started over this many times is a leech: it takes time and gives little */
export const LEECH_FAILS = 8;

/** the tag a leech gets */
export const LEECH_TAG = 'leech';

/** the largest own growth: more is certainly a typo */
export const COEF_MAX = 100;

/** the words that take a setting away: `max:`, `max:default`, `max:none` */
const NONE = ['', 'default', 'none'];

/**
 * The longest rest, as the user types it: `1d`, `30m`, `2h`, or `dd:hh:mm` like the chips show
 * (`01:00:00` is a day). Nothing, `default` or `none` takes the limit away (null)
 * @throws Error if it is not a time or is zero
 */
export function parseMaxInterval(text: string): number | null {
  const value = text.trim();
  if (NONE.includes(value.toLowerCase())) return null;
  const clock = /^(\d+):(\d{1,2}):(\d{1,2})$/.exec(value);
  if (clock) {
    const span = Number(clock[1]) * DAY + Number(clock[2]) * HOUR + Number(clock[3]) * MINUTE;
    if (!(span > 0)) throw new Error(`The longest rest can not be zero, not "${text}"`);
    return span;
  }
  return parseSpan(value);
}

/**
 * The own growth of a card: a number above 0, a comma is fine (`1,5`). Nothing or `default` takes
 * it away (null): the growth is 2 again
 * @throws Error if it is not a number from above 0 to COEF_MAX
 */
export function parseCoef(text: string): number | null {
  const value = text.trim().replace(',', '.');
  if (NONE.includes(value.toLowerCase())) return null;
  const number = /^\d+(\.\d+)?$/.test(value) ? Number(value) : NaN;
  if (!(number > 0 && number <= COEF_MAX))
    throw new Error(`Coef is a number above 0 (1.5, 1.1, 3), or default, not "${text}"`);
  return number;
}

/** what `tags:` asks: replace all, or add and take out some */
export interface TagsEdit {
  set?: string[];
  add?: string[];
  remove?: string[];
}

/**
 * One tag as it is kept: lower case. Letters, digits, `_` and `-` only (no `#`: a tag is typed as food, not as #food)
 * @throws Error on anything else
 */
export function normalizeTag(text: string): string {
  const tag = text.trim().toLocaleLowerCase();
  if (!/^[\p{L}\p{N}_-]+$/u.test(tag)) throw new Error(`A tag is a word like food (no #, no spaces), not "${text}"`);
  return tag;
}

/**
 * A list of tags as typed after `--tags:` (the same word list is `tags:` of edit), comma separated
 *   food,street    ->  set: the tags are exactly these
 *   -food,-street  ->  take these out (the minus is the only mark: "take out")
 *   (nothing)      ->  none: the tags are cleared
 * a list is either plain tags or -ones, not both
 * @throws Error on a bad tag or a mixed list
 */
export function parseTags(text: string): TagsEdit {
  const words = text
    .split(',')
    .map((word) => word.trim())
    .filter((word) => word !== '');
  if (words.length === 0) return { set: [] };

  const marked = words.find((word) => /^[#+]/.test(word));
  if (marked !== undefined) throw new Error(`A tag has no ${marked[0]}: write ${marked.slice(1) || 'food'}${marked[0] === '+' ? ' (tags:food,street sets the list, tags:-food takes one out)' : ''}`);
  const remove = words.filter((word) => word.startsWith('-')).map((word) => normalizeTag(word.slice(1)));
  const plain = words.filter((word) => !word.startsWith('-')).map(normalizeTag);
  if (plain.length > 0 && remove.length > 0)
    throw new Error('Tags: either a list (food,street) or a list to take out (-food,-street), not both');
  if (plain.length > 0) return { set: [...new Set(plain)] };
  return { remove: [...new Set(remove)] };
}

/** a plain list of tags to look for (`--tags:food,people`): every one is a tag, none is to be taken out */
export function parseTagFilter(text: string): string[] {
  const edit = parseTags(text);
  if (edit.remove) throw new Error(`Tags to look for are plain words: --tags:food,people, not "${text}"`);
  return edit.set ?? [];
}

/** the tags after an edit, sorted and without repeats */
export function applyTags(current: string[] | undefined, edit: TagsEdit): string[] {
  const tags = new Set(edit.set ?? current ?? []);
  for (const tag of edit.add ?? []) tags.add(tag);
  for (const tag of edit.remove ?? []) tags.delete(tag);
  return [...tags].sort();
}

/**
 * What `edit` asks of the meta fields: a value sets, null takes it away, not there leaves it
 */
export interface MetaEdit {
  maxInterval?: number | null;
  coef?: number | null;
  /** the text of the tip; null (typed as nothing) takes it away */
  tip?: string | null;
  tags?: TagsEdit;
  /** true puts the card aside (out of the queue), false takes it back */
  suspended?: boolean;
}

/**
 * `suspended:yes` / `no` (also on, off, true, false, 1, 0); nothing is not a value
 * @throws Error on anything else
 */
export function parseSuspended(text: string): boolean {
  const value = text.trim().toLowerCase();
  if (['yes', 'on', 'true', '1'].includes(value)) return true;
  if (['no', 'off', 'false', '0'].includes(value)) return false;
  throw new Error(`suspended: is yes or no, not "${text}"`);
}

/**
 * The spec after the edit. A field that is taken away, or an empty list of tags, is not kept
 * at all, so a card without settings looks as it did before
 */
export function applyMeta(spec: CardSPEC, edit: MetaEdit): CardSPEC {
  const next: CardSPEC = { ...spec };
  const put = <K extends 'maxInterval' | 'coef' | 'tip'>(key: K, value: CardSPEC[K] | null | undefined) => {
    if (value === undefined) return;
    if (value === null) delete next[key];
    else next[key] = value;
  };
  put('maxInterval', edit.maxInterval);
  put('coef', edit.coef);
  put('tip', edit.tip);
  if (edit.tags !== undefined) {
    const tags = applyTags(spec.tags, edit.tags);
    if (tags.length > 0) next.tags = tags;
    else delete next.tags;
  }
  if (edit.suspended === true) next.suspended = true;
  else if (edit.suspended === false) delete next.suspended;
  return next;
}

/**
 * A card that failed LEECH_FAILS times (or more) becomes a leech: it gets the tag `leech` and is
 * put aside (`suspended`), so it stops taking the time of the queue until the user rewrites it,
 * removes it or takes it back (`edit <id> suspended:no`). A card that already has the tag is not
 * put aside again: whoever took it back keeps it in the queue
 */
export function markLeech(spec: CardSPEC): CardSPEC {
  if ((spec.fails ?? 0) < LEECH_FAILS || spec.tags?.includes(LEECH_TAG)) return spec;
  return { ...spec, tags: applyTags(spec.tags, { add: [LEECH_TAG] }), suspended: true };
}

/**
 * what happened to a card in `ask` that the counters count; `audit` is a right answer of `ask -r`
 * given before the card was due
 */
export type Result = 'right' | 'fail' | 'audit';

/**
 * The counters after a result. Only numbers are kept, no log of when:
 * · right: `laps` + 1, `round` + 1 (the next pair of sides), and `maxReached` becomes the new rest if
 *   that is the longest so far
 * · fail:  `fails` + 1 (the rest was lost down to zero); `laps`, `round` and `maxReached` stay
 * · audit: `review` + 1 and `round` + 1 (a right answer, so the next pair of sides); `laps`, `fails`
 *   and `maxReached` stay: the card was not due, its rest is the one it had
 * · `review` goes back to 0 (the field is dropped) on right and on fail
 * @param rest the rest the card got, ms (only for `right`)
 */
export function tally(spec: CardSPEC, result: Result, rest = 0): CardSPEC {
  /** the early repeats are counted again from zero: the field is not kept at 0 */
  const cleared = (): CardSPEC => {
    const next = { ...spec };
    delete next.review;
    return next;
  };
  if (result === 'fail') return markLeech({ ...cleared(), fails: (spec.fails ?? 0) + 1 });
  if (result === 'audit')
    return { ...spec, review: (spec.review ?? 0) + 1, round: (spec.round ?? 0) + 1 };
  return {
    ...cleared(),
    laps: (spec.laps ?? 0) + 1,
    round: (spec.round ?? 0) + 1,
    maxReached: Math.max(spec.maxReached ?? 0, Math.round(rest)),
  };
}
