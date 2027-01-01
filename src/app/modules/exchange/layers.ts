import { Review, ReviewKind } from '../database/services/db';

/**
 * The layout of a CSV file, without the database: what is written and what is accepted.
 * Pure, so it is tested by plain specs. The layout is described in docs/exchange.md
 *
 *   layer 1, the deck:    memos / dir / card rows, with file-local keys (version 3)
 *   layer 2, the history: the single-cell `reviews` row, then `review` rows
 *
 * Version 6 has a `uid` (the portable id of the line) and a `delta` in a review row:
 *   review,<uid>,<card key>,<at>,<kind>,<rest>,<tip>,<delta>
 * A version 6 file without any dir / card row is a journal only (`export --log-only`): the card key of a review row
 * is then the id of the card in the database it was made in
 */

/** the first cell of the first row, and the version of the layout of the file */
export const FORMAT = 'memos';
export const VERSION = '6';
/**
 * the layouts that can be read: 1 has no priority cells, 1 and 2 have no keys and no history,
 * 3 has a seventh cell `mode` in its review rows (read and ignored: there is one mode now),
 * 1 to 4 have no `born` cell in a directory row (5 has it, after the priority),
 * 1 to 5 have no `uid` and no `delta` in a review row (6 has them)
 */
export const READABLE = ['1', '2', '3', '4', '5', '6'];
/** the row that opens the second layer */
export const REVIEWS = 'reviews';
export const KINDS: ReviewKind[] = ['right', 'same', 'wrong', 'fail', 'postpone', 'manual'];

/** one line of the history as it stands in a file: the card is named by its file-local key */
export interface ReviewLine {
  key: string;
  at: number;
  kind: ReviewKind;
  rest: number;
  tip: boolean;
  /** the portable id; none in a file older than version 6: the import makes one */
  uid?: string;
  /** the change of the rest, ms; 0 in a file older than version 6 */
  delta: number;
}

export interface ReadFile {
  /**
   * The rows of layer 1 in one layout for every version:
   *   dir,<path>,<icon>,<priority>,<born>,<field>...
   *   card,<path>,<next>,<prev>,<priority>,<spec>,<side>...
   * (a keyed row is turned into it, the directory key into its path; `born` is empty in files
   * older than version 5: it is never invented)
   */
  deck: string[][];
  /** the file-local key of each row of `deck`; undefined in files of version 1 and 2 */
  keys: (string | undefined)[];
  /** layer 2, in the order of the file */
  reviews: ReviewLine[];
  /** a version 6 file with no deck: the journal alone, its card keys are ids of cards of the database */
  logOnly: boolean;
}

/** the file-local key of the n-th directory (d1, d2, ...) or card (c1, c2, ...) */
export const fileKey = (kind: 'dir' | 'card', n: number): string => `${kind === 'dir' ? 'd' : 'c'}${n}`;

/**
 * Layer 2 of a file: the `reviews` row and a `review` row per line, by time (equal times: by the
 * number of the line in the database), so the same log always gives the same file. Lines of a
 * card that has no key (it was not exported) are left out. Nothing at all when there are no lines
 * @param keyOf the key of the card, by its id
 */
export function reviewRows(reviews: Review[], keyOf: Map<string, string>): string[][] {
  const lines = reviews
    .filter((line) => keyOf.has(line.card))
    .sort((a, b) => a.at - b.at || (a.id ?? 0) - (b.id ?? 0));
  if (lines.length === 0) return [];
  return [
    [REVIEWS],
    ...lines.map((line) => [
      'review',
      line.uid ?? String(line.at),
      keyOf.get(line.card) as string,
      String(line.at),
      line.kind,
      String(line.rest),
      line.tip ? '1' : '0',
      String(line.delta ?? 0),
    ]),
  ];
}

/** a title is never empty, `.` or `..`, and has no `/` (it is the separator of a path) */
export function pathIsValid(path: string): boolean {
  return path !== '' && path.split('/').every((title) => title !== '' && title !== '.' && title !== '..');
}

/**
 * one `review` row; the values are kept as they are written, only checked. The card key is checked against the file
 * by the caller (a journal-only file names cards of the database)
 */
function readReview(row: string[], where: string, version: string): ReviewLine {
  if (row[0] !== 'review')
    throw new Error(`${where}: after "${REVIEWS}" only review records are allowed, not "${row[0]}"`);
  /** version 3 had a seventh cell, the mode: it is not read any more, but it may be there; version 6 has a uid and a delta */
  const six = version === '6';
  if (row.length !== (six ? 8 : version === '3' ? 7 : 6))
    throw new Error(
      `${where}: a review needs ${six ? 'a uid, ' : ''}a card key, at, kind, rest, tip${six ? ' and delta' : ''}`
    );
  const [, ...cells] = row;
  const [uid, key, at, kind, rest, tip, delta] = six ? cells : ['', ...cells];
  if (six && (uid === '' || /\s/.test(uid))) throw new Error(`${where}: the uid is empty or has a space`);
  if (key === '') throw new Error(`${where}: the card key is empty`);
  if (!/^\d+$/.test(at) || !Number.isSafeInteger(Number(at)))
    throw new Error(`${where}: bad time "${at}", a whole number of milliseconds is needed`);
  if (!KINDS.includes(kind as ReviewKind)) throw new Error(`${where}: unknown kind of review "${kind}"`);
  if (!/^-?\d+$/.test(rest) || !Number.isSafeInteger(Number(rest)))
    throw new Error(`${where}: bad rest "${rest}", a whole number of milliseconds is needed`);
  if (tip !== '0' && tip !== '1') throw new Error(`${where}: the tip is 0 or 1, not "${tip}"`);
  if (six && (!/^-?\d+$/.test(delta) || !Number.isSafeInteger(Number(delta))))
    throw new Error(`${where}: bad delta "${delta}", a whole number of milliseconds is needed`);
  return {
    key,
    at: Number(at),
    kind: kind as ReviewKind,
    rest: Number(rest),
    tip: tip === '1',
    ...(six ? { uid } : {}),
    delta: six ? Number(delta) : 0,
  };
}

/**
 * Check the whole file before the database is touched and bring it to one layout
 * @param rows the rows of the file, the first one is the format row
 * @throws Error if it is not a Memos CSV, has an unknown version, a bad row, a key that is used
 * twice or not known, or a bad line of the history (nothing is written then)
 */
export function readLayers(rows: string[][]): ReadFile {
  const head = rows[0];
  if (!head || head[0] !== FORMAT)
    throw new Error(`Not a Memos CSV file: the first row has to start with "${FORMAT}"`);
  if (!READABLE.includes(head[1])) throw new Error(`Unsupported version of the file: "${head[1]}"`);
  /** a file of version 1 has no priority cells: the rows are widened, so the rest sees one layout */
  const old = head[1] === '1';
  const keyed = ['3', '4', '5', '6'].includes(head[1]);
  /** versions 5 and 6 have the `born` cell of a directory, right after the priority */
  const hasBorn = head[1] === '5' || head[1] === '6';
  /** a directory row [dir, path, icon, priority, ...rest] in the one layout: with the born cell */
  const withBorn = (row: string[]): string[] =>
    hasBorn ? row : [...row.slice(0, 4), '', ...row.slice(4)];

  const result: ReadFile = { deck: [], keys: [], reviews: [], logOnly: false };
  /** where each line of the history stands, for the errors that are found after the whole file is read */
  const places: string[] = [];
  /** directory key -> path; the keys of a file are all different */
  const dirs = new Map<string, string>();
  const cards = new Set<string>();
  let inLog = false;

  const claim = (key: string, where: string) => {
    if (key === '') throw new Error(`${where}: the key is empty`);
    if (dirs.has(key) || cards.has(key)) throw new Error(`${where}: the key "${key}" is used twice`);
  };

  rows.forEach((row, index) => {
    if (index === 0) return;
    const where = `Record ${index + 1}`;

    if (keyed && row[0] === REVIEWS) {
      if (row.length !== 1) throw new Error(`${where}: the "${REVIEWS}" row stands alone`);
      if (inLog) throw new Error(`${where}: the "${REVIEWS}" row is there twice`);
      inLog = true;
      return;
    }
    if (inLog) {
      result.reviews.push(readReview(row, where, head[1]));
      places.push(where);
      return;
    }

    if (row[0] === 'dir') {
      if (keyed) {
        if (row.length < (hasBorn ? 6 : 5))
          throw new Error(
            `${where}: a directory needs a key, a path, an icon, a priority${hasBorn ? ' and a born' : ''}`
          );
        if (!pathIsValid(row[2])) throw new Error(`${where}: bad directory path "${row[2]}"`);
        claim(row[1], where);
        dirs.set(row[1], row[2]);
        result.deck.push(withBorn(['dir', ...row.slice(2)]));
        result.keys.push(row[1]);
        return;
      }
      if (row.length < (old ? 3 : 4))
        throw new Error(`${where}: a directory needs a path, an icon${old ? '' : ' and a priority'}`);
      if (!pathIsValid(row[1])) throw new Error(`${where}: bad directory path "${row[1]}"`);
      result.deck.push(withBorn(old ? [row[0], row[1], row[2], '', ...row.slice(3)] : row));
      result.keys.push(undefined);
    } else if (row[0] === 'card') {
      if (keyed) {
        if (row.length < 8)
          throw new Error(
            `${where}: a card needs a key, a directory key, next, prev, priority, spec and at least one side`
          );
        const path = dirs.get(row[2]);
        if (path === undefined) throw new Error(`${where}: the directory key "${row[2]}" is not in the file above`);
        claim(row[1], where);
        cards.add(row[1]);
        result.deck.push(['card', path, ...row.slice(3)]);
        result.keys.push(row[1]);
        return;
      }
      if (row.length < (old ? 6 : 7))
        throw new Error(
          `${where}: a card needs next, prev, ${old ? '' : 'priority, '}spec and at least one side`
        );
      if (row[1] !== '' && !pathIsValid(row[1])) throw new Error(`${where}: bad directory path "${row[1]}"`);
      result.deck.push(old ? [...row.slice(0, 4), '', ...row.slice(4)] : row);
      result.keys.push(undefined);
    } else {
      throw new Error(`${where}: unknown kind of record "${row[0]}"`);
    }
  });
  /** a version 6 file with no deck at all is a journal: its keys are ids of cards of the database, checked by the import */
  result.logOnly = head[1] === '6' && result.deck.length === 0;
  if (!result.logOnly)
    result.reviews.forEach((line, at) => {
      if (!cards.has(line.key)) throw new Error(`${places[at]}: the card key "${line.key}" is not in the file`);
    });
  return result;
}

