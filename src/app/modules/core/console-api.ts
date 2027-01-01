import Dexie from 'dexie';
import { db } from '../database/services/db';
import { printBanner, printHelp } from './console-help';
import { bucketOf, daysText, generationsOf } from '../repeat/generations';
import { rottenOf } from '../repeat/rotten';
import { ageOf, deltaOf, formatSpan, intervalOf, needOf, parseSpan, signedSpan } from '../repeat/schedule';

/**
 * The data driver: one global object for the browser console (and for scripts and agents), `window.memos`.
 * No query language and no engine: `db` is the very Dexie instance the app uses, so every native chain works
 * (`where`, `equals`, `filter`, `orderBy`, `sortBy`, `reverse`, `offset`, `limit`, `toArray`, `count`, `put`, ...),
 * for reading and for writing. `helpers` are plain re-exports of the pure functions of the app, with no new logic.
 * A script that writes keeps the shape of a card (`spec`, `next`, `prev`) itself, nothing checks it here.
 * The examples are in docs/MEMOS.md and in `memos.help()`
 */
export const helpers = {
  /** the planned rest of a card, ms: `next - prev` */
  intervalOf,
  /** how long the card has stood since its last repeat, ms */
  ageOf,
  /** how much the card is needed, 1 is as late as expected */
  needOf,
  /** how rotten the card is: the share of its rest spent past the due moment */
  rottenOf,
  /** the change of the rest between two schedules, ms (the points of the journal) */
  deltaOf,
  /** ms as `dd:hh:mm`, and with a sign */
  formatSpan,
  signedSpan,
  /** `30m`, `2h`, `1d` as ms */
  parseSpan,
  /** the generation of a rest: the index of its bucket in `status -f` (`<7d`, `7-30d`, ... `>5y`) */
  bucketOf,
  /** the same function under the name of the owner's wording: the generation (wave) of a rest, ms */
  generationOf: bucketOf,
  /** the numbers of `status -f` for a list of cards: counts per generation, median, mean */
  generationsOf,
  /** ms as days with one decimal: `623.5d` */
  daysText,
};

export interface MemosGlobal {
  /** the Dexie database of the app: `db.directory`, `db.card`, `db.review` */
  db: typeof db;
  /** the Dexie class, for its utilities (`Dexie.Promise`, `Dexie.liveQuery`, ...) */
  Dexie: typeof Dexie;
  helpers: typeof helpers;
  /** `memos.help()`: the reference in the console; `memos.help('ls' | 'cards' | 'examples' | ...)` a topic (see console-help.ts) */
  help: (topic?: string) => void;
}

declare global {
  interface Window {
    memos?: MemosGlobal;
  }
}

/**
 * Put `window.memos` in place. Safe on the server, where there is no `window` (SSR); called once, at the start of the app
 * @returns the object, undefined when there is no window
 */
export function exposeMemos(): MemosGlobal | undefined {
  if (typeof window === 'undefined') return undefined;
  window.memos = { db, Dexie, helpers, help: (topic?: string) => printHelp(topic) };
  /** the banner, once for the life of the page (printBanner remembers); there is no `window.help`: Firefox has its own */
  printBanner();
  return window.memos;
}
