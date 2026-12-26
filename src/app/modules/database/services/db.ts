// db.ts
import Dexie, { Table } from 'dexie';
import { CardSPEC } from '../../core/models/spec.model';

export interface Directory {
  id: string;
  owner: string;
  icon: string;
  title: string;
  fields: string[];
  /**
   * Study priority like a z-index: a whole number, the bigger the earlier. Not set means
   * "as the directory above", and 0 at the top (see repeat/queue.ts, effectivePriority)
   */
  priority?: number;
  /**
   * The birth of the directory: when it was created, unix ms (as Date.now(), like spec.born of a card).
   * READ ONLY: set once by CoreService.mkdir and never changed by edit, mv or any other command.
   * Directories made before this field existed, and imported ones without it, have none: it is never
   * invented. It is not indexed (no schema version) and it travels in the CSV (version 5)
   */
  born?: number;
}

export interface Card {
  id: string;
  owner: string;
  contents: string[];
  next: number;
  prev: number;
  spec: CardSPEC;
  /** the same as Directory.priority; set, it wins over the priority of the directories */
  priority?: number;
}

/** what happened to a card in a round of repetition */
export type ReviewKind = 'right' | 'same' | 'fail' | 'wrong' | 'postpone';

/**
 * One line of the review log: something that happened to a card while it was asked. The log only
 * grows (a card removed takes its lines with it); the counters on the card (laps, fails) are its
 * short summary, this is the long one, with the time
 */
export interface Review {
  /** the number of the line, given by the database */
  id?: number;
  /** the id of the card */
  card: string;
  /** when, ms */
  at: number;
  kind: ReviewKind;
  /** the rest the card got after it, ms; 0 if there is none (wrong, fail) */
  rest: number;
  /** a tip was used before the answer */
  tip: boolean;
}

export class AppDB extends Dexie {
  directory!: Table<Directory, number>;
  card!: Table<Card, number>;
  review!: Table<Review, number>;

  constructor(name = 'memos') {
    super(name);
    this.version(1).stores({
      directory: 'id, owner, icon, title,fields',
      card: 'id, owner, contents',
    });

    /**
     * v2: no indexes over arrays (fields, contents), they are never searched by.
     * [owner+title] makes looking a directory up by name inside its owner fast.
     * Not unique on purpose: uniqueness is checked by CoreService.mkdir,
     * so the upgrade can not fail on data that already has duplicates.
     */
    this.version(2).stores({
      directory: 'id, owner, icon, title, [owner+title]',
      card: 'id, owner',
    });

    /**
     * v3: `priority` on directories and cards. It is not indexed (the queue reads whole
     * subtrees and sorts in memory), so the stores are the same as in v2; the new version
     * is what tells the browser the records may carry it. No upgrade function is needed:
     * a record without `priority` means "inherit", and 0 at the top, so old data stays as it is.
     * v1 and v2 above are never edited.
     */
    this.version(3).stores({
      directory: 'id, owner, icon, title, [owner+title]',
      card: 'id, owner',
    });

    /**
     * v4: the review log. `card` and `at` are indexed: a card removed deletes its lines by `card`,
     * and a statistics of a period reads by `at`. The other tables are as in v3
     */
    this.version(4).stores({
      review: '++id, card, at',
    });
  }
}

export const db = new AppDB();

/**
 * Erase everything and leave an empty, open database behind.
 * Dexie closes a database it has deleted, so without the open() every later
 * query would fail with DatabaseClosedError until the page was reloaded
 */
export async function wipe(database: AppDB) {
  await database.delete();
  await database.open();
}
