import { Injectable } from '@angular/core';
import { AddService } from './add.service';
import { db, wipe } from './db';
import { GetService } from './get.service';
import { RemoveService } from './remove.service';
import { UpdateService } from './update.service';

@Injectable({
  providedIn: 'root',
})
export class DatabaseService {
  /**
   * Low level API for CRUD database operations over Dexie (IndexedDB)
   *
   * Two tables, see db.ts:
   * · directory: id, owner, icon, title, fields[]
   * · card:      id, owner, contents[], next, prev, spec
   * `owner` is the id of the directory above ('/' is the root, it is not stored).
   * Indexes: directory [owner+title], owner, title; card owner.
   *
   * Operations are split by kind, use call signatures such as:
   * db.add.dir(id, owner, icon, title, fields)
   * db.get.dirByOwner(owner)
   * db.remove.dirById(id)   (removes everything inside too, in one transaction)
   * db.update.cardSides(id, change)   (changes the sides of a card and which of them are question only, in one transaction)
   */

  constructor(
    public add: AddService,
    public get: GetService,
    public remove: RemoveService,
    public update: UpdateService
  ) {}

  /**
   * Erase the whole database. It stays open and empty, ready for new data
   */
  public async drop() {
    await wipe(db);
  }
}
