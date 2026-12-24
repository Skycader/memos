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

export class AppDB extends Dexie {
  directory!: Table<Directory, number>;
  card!: Table<Card, number>;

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
