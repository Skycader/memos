import { Injectable } from '@angular/core';
import { Card, db, Directory, Review } from './db';

@Injectable({
  providedIn: 'root',
})
export class GetService {
  async dirByOwner(owner: string) {
    console.log('ownerID:', owner, typeof owner, owner.length);
    return await db.directory
      .where({
        owner: owner,
      })
      .toArray();
  }

  /** the lines of the review log, oldest first; from a moment on, and of the given cards if any */
  async reviews(since = 0, cards?: string[]): Promise<Review[]> {
    const rows = await db.review.where('at').aboveOrEqual(since).toArray();
    const wanted = cards === undefined ? undefined : new Set(cards);
    return rows
      .filter((row) => wanted === undefined || wanted.has(row.card))
      .sort((a, b) => a.at - b.at || (a.id ?? 0) - (b.id ?? 0));
  }

  /** how many lines of the review log have `from <= at < to` (no window: all) */
  async reviewCount(window: { from: number; to: number } = { from: -Infinity, to: Infinity }): Promise<number> {
    return await db.review.filter((line) => line.at >= window.from && line.at < window.to).count();
  }

  /** every directory of the database (the queue needs them all to inherit priorities) */
  async allDirectories(): Promise<Directory[]> {
    return await db.directory.toArray();
  }

  async dirById(id: string) {
    console.log('DEBUG: ', 'GETTING DIR BY ID', id);
    return await db.directory
      .where({
        id,
      })
      .toArray();
  }

  async cardById(id: string) {
    return await db.card
      .where({
        id,
      })
      .toArray();
  }

  /**
   * A directory with the given title inside the given owner, if any
   */
  async dirByOwnerAndTitle(owner: string, title: string) {
    return await db.directory.where({ owner, title }).first();
  }

  /**
   * Every directory, anywhere, whose title or whose id is the name (titles are only unique
   * inside one directory, so there can be several)
   */
  async dirsNamed(name: string): Promise<Directory[]> {
    const byTitle = await db.directory.where('title').equals(name).toArray();
    const byId = await db.directory.get(name as any);
    return byId && !byTitle.some((dir) => dir.id === byId.id) ? [...byTitle, byId] : byTitle;
  }

  /** ids of all the cards of a directory */
  async cardIdsByOwner(owner: string): Promise<string[]> {
    return (await db.card.where({ owner }).primaryKeys()) as unknown as string[];
  }

  /** all the cards of a directory */
  async allCardsByOwner(owner: string) {
    return await db.card.where({ owner }).toArray();
  }

  /**
   * Every card in a directory and in the directories below it, each with the directory it lies in.
   * '/' means everything. A directory is visited once, so a damaged tree can not loop
   */
  async cardsUnder(owner: string) {
    const found: { card: Card; dir: Directory }[] = [];
    const seen = new Set<string>();

    /** the directories of one level; the root has no row of its own, its children are the first level */
    let level: Directory[];
    if (owner === '/') level = await db.directory.where({ owner: '/' }).toArray();
    else {
      const top = await db.directory.get(owner as any);
      level = top ? [top] : [];
    }

    while (level.length > 0) {
      level = level.filter((dir) => !seen.has(dir.id));
      for (const dir of level) {
        seen.add(dir.id);
        for (const card of await db.card.where({ owner: dir.id }).toArray()) found.push({ card, dir });
      }
      level =
        level.length === 0
          ? []
          : await db.directory.where('owner').anyOf(level.map((dir) => dir.id)).toArray();
    }
    return found;
  }

  async countCardsByOwner(owner: string) {
    return await db.card.where({ owner }).count();
  }

  /** every card that lies directly in a directory, in the order of the database */
  async cardsOfOwner(owner: string) {
    return await db.card.where({ owner }).toArray();
  }

  async cardsByOwner(owner: string, limit: number, offset: number) {
    return await db.card
      .where({
        owner: owner,
      })
      /** skip first, then take: Dexie applies limit().offset() the other way round */
      .offset(offset)
      .limit(limit)
      .toArray();
  }
}
