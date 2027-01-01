/**
 * The arithmetic of repeating a card. Pure: no Angular, no Dexie, no clock (the time is always given),
 * so every rule here can be checked on its own.
 *
 * A card keeps two moments (ms, `Date.now()`):
 * · prev - when it was repeated last (or made)
 * · next - when it may be repeated next
 * and everything else is computed from them:
 * · interval = next - prev   how long the card was meant to rest
 * · need     = how long it has waited past `next`, in units of the expected wait (see needOf)
 * · age      = how long it has stood without a repeat, now - prev (see ageOf)
 */

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** the shortest rest of a card: a new or forgotten card comes back after this */
export const MIN_INTERVAL = 5 * MINUTE;

/** how many times the rest grows after a right answer */
export const GROWTH = 2;

/** the same, when a tip was used: a tip is paid for with a slower growth */
export const GROWTH_WITH_TIP = 1.5;

/** how far `/postpone` puts a card off when no time is given */
export const DEFAULT_POSTPONE = 10 * MINUTE;

/** what the scheduler reads and writes of a card */
export interface Schedule {
  next: number;
  prev: number;
}

/** the part of a card that tells its sides apart */
export interface Sided {
  contents: string[];
  spec: { qfields?: number[]; round?: number };
}

/**
 * How long the card was meant to rest: between the last repeat and the moment it may be repeated
 */
export function intervalOf(card: Schedule): number {
  return Math.max(0, card.next - card.prev);
}

/**
 * The points of an event: how much the rest of a card changed, `intervalAfter - intervalBefore` (interval = next - prev).
 * Positive is earned (a right answer), negative is lost (a start over); 0 when the rest did not move
 */
export function deltaOf(before: Schedule, after: Schedule): number {
  return intervalOf(after) - intervalOf(before);
}

/** a change of the rest with its sign: `+03:13:44`, `-30:00:00`; zero is `+00:00:00` */
export function signedSpan(delta: number): string {
  return `${delta < 0 ? '-' : '+'}${formatSpan(Math.abs(delta))}`;
}

/**
 * How much the card is needed: the time it has been waiting for a repeat, divided by the wait
 * that was expected from it (growth * interval). 0 while it is not due, 1 (100%) when the wait is
 * as long as expected, and so on.
 *
 * Example: a rest of 2 h and growth 2 expect 4 h. After 3 h of waiting the need is 3/4 = 75%.
 * A card that was just made has no rest at all, MIN_INTERVAL stands in for it
 */
export function needOf(card: Schedule, now: number, growth = GROWTH): number {
  const waited = now - card.next;
  if (waited <= 0) return 0;
  return waited / (growth * Math.max(intervalOf(card), MIN_INTERVAL));
}

/**
 * How long the card has stood without a repeat: from the last one (`prev`) to now. It is the
 * number on the age chip, and what the next rest is made of (see succeed)
 */
export function ageOf(card: Schedule, now: number): number {
  return Math.max(0, now - card.prev);
}

/**
 * A span of time as `dd:hh:mm` (days can have more than two digits: 365:00:00 is a year)
 */
export function formatSpan(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / MINUTE);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(minutes / 1440))}:${pad(Math.floor((minutes % 1440) / 60))}:${pad(minutes % 60)}`;
}

/**
 * `30m`, `2h`, `1d`, `90s`; a bare number is minutes
 * @throws Error if the text is not a time or is zero
 */
export function parseSpan(text: string): number {
  const found = /^(\d+(?:\.\d+)?)\s*([smhd])?$/i.exec(text.trim());
  const unit = { s: SECOND, m: MINUTE, h: HOUR, d: DAY } as Record<string, number>;
  const span = found ? Number(found[1]) * unit[(found[2] ?? 'm').toLowerCase()] : 0;
  if (!(span > 0)) throw new Error(`Time looks like 30m, 2h or 1d, not "${text}"`);
  return Math.round(span);
}

/**
 * A moment as the user types it, relative to now: `now`, `1m`, `+1m`, `-1m`, `2h`, `-1d`
 * @returns the shift in ms, 0 for `now`
 * @throws Error if the text is none of these
 */
export function parseOffset(text: string): number {
  if (text.trim().toLowerCase() === 'now') return 0;
  const found = /^([+-]?)(.+)$/.exec(text.trim());
  if (!found || found[2] === '') throw new Error(`A moment looks like now, 1m, -1m or +2h, not "${text}"`);
  const span = parseSpan(found[2]);
  return found[1] === '-' ? -span : span;
}

/**
 * A moment for a person: `2026-01-11 12:30:05` in the local time
 */
export function formatTime(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/** the settings of a card that change how its rest grows (the same names as in CardSPEC) */
export interface Tuning {
  /** own growth, above 0; not set: GROWTH */
  coef?: number;
  /** the rest is never longer than this, ms; not set: no limit */
  maxInterval?: number;
}

/** a card as far as growing is concerned: its moments and, if it has any, its settings */
export type Growing = Schedule & { spec?: Tuning };

/**
 * How many times the rest grows for a card: its own `coef`, else GROWTH. With a tip the growth
 * is paid for with a quarter less (GROWTH_WITH_TIP / GROWTH = 0.75): 2 becomes 1.5, 1.5 becomes
 * 1.125; it never goes below 1, so a right answer after a tip does not shorten the rest
 */
export function growthOf(card: Growing, tip = false): number {
  const own = card.spec?.coef;
  const coef = own !== undefined && Number.isFinite(own) && own > 0 ? own : undefined;
  if (!tip) return coef ?? GROWTH;
  return coef === undefined ? GROWTH_WITH_TIP : Math.max(1, coef * (GROWTH_WITH_TIP / GROWTH));
}

/** the schedule cut to the `maxInterval` of the card: `next` is at most `now + maxInterval` */
function capped(schedule: Schedule, now: number, maxInterval?: number): Schedule {
  if (maxInterval === undefined || !(maxInterval > 0)) return schedule;
  return { prev: schedule.prev, next: Math.min(schedule.next, now + maxInterval) };
}

/**
 * The right answer: the card comes back after a longer rest than before
 * @param tip a tip was used, the rest grows slower
 * The card may have its own `coef` (growth) and `maxInterval` (a limit of the rest), see Tuning
 */
export function succeed(now: number, card: Growing, tip = false): Schedule {
  return capped(grow(now, card, growthOf(card, tip)), now, card.spec?.maxInterval);
}

/**
 * A right answer with a given growth: the card is repeated now and comes back after the time it
 * stood without a repeat (now - prev, the age chip) multiplied by the growth. Only the two
 * moments `prev` and `next` are needed; a card that has stood no time at all (one just made or
 * just repeated) rests MIN_INTERVAL, or it would be due again at once.
 *
 * A card that stood 16 minutes and is answered now comes back after 32 (growth 2); one that
 * stood 11.5 minutes after 23; one that stood 12 h after 24 h
 */
function grow(now: number, card: Schedule, growth: number): Schedule {
  const survived = Math.max(ageOf(card, now), MIN_INTERVAL);
  return { prev: now, next: now + Math.round(survived * growth) };
}

/**
 * The card starts again from the shortest rest. Not used by `ask` yet: a wrong answer there only
 * tells how much of the right one matches and leaves the schedule as it is
 */
export function fail(now: number): Schedule {
  return { prev: now, next: now + MIN_INTERVAL };
}

/**
 * `/postpone`: only `next` moves, `prev` stays. So the rest grows by the time of the postponing,
 * and a card that is already late may still be due after it
 */
export function postpone(card: Schedule, span: number): Schedule {
  return { prev: card.prev, next: card.next + span };
}

/** `/nullify`: as if the card was made just now, it is due at once */
export function nullify(now: number): Schedule {
  return { prev: now, next: now };
}

/** `/same`: literally a right answer, but the growth is 1: the same rest as before */
export function same(now: number, card: Growing): Schedule {
  return capped(grow(now, card, 1), now, card.spec?.maxInterval);
}

/**
 * Every ordered pair (from, to) of different sides, `from` first, then `to`, both ascending:
 * two sides [0, 1] give 0>1, 1>0; three give 0>1, 0>2, 1>0, 1>2, 2>0, 2>1
 */
export function sidePairs(sides: number[]): [number, number][] {
  const pairs: [number, number][] = [];
  for (const from of sides) for (const to of sides) if (from !== to) pairs.push([from, to]);
  return pairs;
}

/**
 * Which side the user is asked to type, and which sides they see. Nothing is left to chance:
 * · the askable sides are those with something in them that are not question only (`qfields`)
 * · the card walks all ordered pairs of them (see sidePairs), at the place `spec.round` says:
 *   pairs[round % pairs.length]; `to` is typed. The round only grows on a right answer (see tally)
 * · they see the question only sides when there are any; else the side `from`
 * · one askable side next to question only ones has no pair: it is always the one typed
 * @returns undefined if the card can not be asked (no side to type, or nothing to show)
 */
export function planRound(card: Sided): { answer: number; shown: number[] } | undefined {
  const marked = card.spec.qfields ?? [];
  const askable = card.contents
    .map((_, index) => index)
    .filter((index) => !marked.includes(index) && card.contents[index].trim() !== '');
  const questions = card.contents.map((_, index) => index).filter((index) => marked.includes(index));

  if (askable.length === 1 && questions.length > 0) return { answer: askable[0], shown: questions };
  const pairs = sidePairs(askable);
  if (pairs.length === 0) return undefined;
  const round = Math.max(0, Math.floor(card.spec.round ?? 0));
  const [from, to] = pairs[round % pairs.length];
  return { answer: to, shown: questions.length > 0 ? questions : [from] };
}

/**
 * Is the typed text the answer: letters in any case, spaces around and between words do not count
 */
export function matches(typed: string, expected: string): boolean {
  const plain = (text: string) =>
    text.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  return plain(typed) === plain(expected);
}

/**
 * How much of the right answer the typed text matches, from 0 to 1: one minus the edit distance
 * (insert, delete, change a letter) over the length of the longer text. Compared as `matches` does
 */
export function similarity(typed: string, expected: string): number {
  const plain = (text: string) =>
    [...text.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()];
  const a = plain(typed);
  const b = plain(expected);
  const longest = Math.max(a.length, b.length);
  if (longest === 0) return 1;

  let row = b.map((_, index) => index + 1);
  row.unshift(0);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return 1 - row[b.length] / longest;
}

/**
 * How much of the answer is already typed right, from 0 to 1, for the bar that fills while the
 * user types: the length of the start that both texts share, over the length of the answer.
 * `Un` of `Un chat` is 2/7. One wrong letter stops it: what comes after does not count.
 * Compared as `matches` does (case and extra spaces do not count); spaces before the text are skipped
 */
export function progressOf(typed: string, expected: string): number {
  const plain = (text: string) =>
    [...text.normalize('NFC').replace(/\s+/g, ' ').toLocaleLowerCase().trimStart()];
  const a = plain(typed);
  const b = plain(expected);
  while (b.at(-1) === ' ') b.pop();
  if (b.length === 0) return 0;

  let shared = 0;
  while (shared < a.length && shared < b.length && a[shared] === b[shared]) shared++;
  return shared / b.length;
}

/**
 * A tip: the first letter of every word, the others hidden: `Un chien` -> `U_ c____`
 */
export function mask(text: string): string {
  return text.replace(/[\p{L}\p{N}]+/gu, (word) => {
    const chars = [...word];
    return chars[0] + '_'.repeat(chars.length - 1);
  });
}
