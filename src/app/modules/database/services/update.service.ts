import { Injectable } from '@angular/core';
import { Card, Directory, Review } from './db';
import { db, freeUid } from './db';

/** the rest of a card, ms: what `intervalOf` of repeat/schedule says, kept here so the database layer stays free of it */
const restOf = (card: { next: number; prev: number }) => Math.max(0, card.next - card.prev);

@Injectable({
  providedIn: 'root',
})
export class UpdateService {
  /**
   * Change the sides of one card: the values and which sides are question only (`spec.qfields`), together.
   * Reads and writes in one transaction, so the card can not change between the check and the write.
   * The id, the owner, the schedule and the rest of the spec stay as they are
   * @param change gets a copy of the values and of qfields (undefined: none) and returns the new ones; throw to
   * refuse. An empty qfields is not kept: the card then has none, as a card made without `?`
   * @returns the card as it was before and as it is now, undefined if there is no such card
   */
  public async cardSides(
    id: string,
    change: (card: { contents: string[]; qfields: number[] | undefined }) => { contents: string[]; qfields: number[] }
  ): Promise<{ before: Card; after: Card } | undefined> {
    return await db.transaction('rw', db.card, async () => {
      const before = await db.card.get(id as any);
      if (before === undefined) return undefined;

      const changed = change({
        contents: [...before.contents],
        qfields: before.spec.qfields === undefined ? undefined : [...before.spec.qfields],
      });
      if (changed.contents.length !== before.contents.length)
        throw new Error('The number of sides of a card can not change');
      const { qfields: _old, ...rest } = before.spec;
      const spec = changed.qfields.length > 0 ? { ...rest, qfields: changed.qfields } : rest;
      await db.card.update(id as any, { contents: changed.contents, spec });
      return { before, after: { ...before, contents: changed.contents, spec } };
    });
  }

  /**
   * Write when a card comes back: `next` and `prev` (one of them or both), nothing else changes
   * @returns the card as it is now, undefined if there is no such card
   */
  public async cardSchedule(
    id: string,
    schedule: { next?: number; prev?: number },
    clearReview = false,
    journal?: { at: number }
  ): Promise<Card | undefined> {
    return await db.transaction('rw', db.card, db.review, async () => {
      const card = await db.card.get(id as any);
      if (card === undefined) return undefined;
      const next = schedule.next ?? card.next;
      const prev = schedule.prev ?? card.prev;
      /** a hand-made change of the schedule is one `manual` line of the journal, with the change of the rest (none: 0, no line) */
      if (journal) await this.manual(id, card, { next, prev }, journal.at);
      /** `null` starts the card over: the early repeats of `ask -r` are counted from zero again */
      if (clearReview && card.spec.review !== undefined) {
        const spec = { ...card.spec };
        delete spec.review;
        await db.card.update(id as any, { next, prev, spec });
        return { ...card, next, prev, spec };
      }
      await db.card.update(id as any, { next, prev });
      return { ...card, next, prev };
    });
  }

  /** the `manual` line of the journal for a card that got a new schedule by hand; nothing when the rest did not change */
  private async manual(id: string, card: Card, after: { next: number; prev: number }, at: number): Promise<void> {
    const delta = restOf(after) - restOf(card);
    if (delta === 0) return;
    await db.review.add({ card: id, at, kind: 'manual', rest: restOf(after), tip: false, delta, uid: await freeUid(at) });
  }

  /**
   * Change the `spec` of a card (its meta fields and counters), and optionally its schedule, in one
   * transaction: the card can not change between the read and the write
   * @param change gets a copy of the card and returns the new spec, and the new schedule if it moves
   * @returns the card as it was and as it is now, undefined if there is no such card
   */
  public async cardSpec(
    id: string,
    change: (card: Card) => {
      spec: Card['spec'];
      schedule?: { next: number; prev: number };
      /** a line of the review log, written in the same transaction */
      review?: Omit<Review, 'id' | 'card'>;
    }
  ): Promise<{ before: Card; after: Card } | undefined> {
    return await db.transaction('rw', db.card, db.review, async () => {
      const before = await db.card.get(id as any);
      if (before === undefined) return undefined;
      const { spec, schedule, review } = change({ ...before, spec: { ...before.spec } });
      const patch = { spec, ...(schedule ?? {}) };
      await db.card.update(id as any, patch);
      if (review) {
        /** the change of the rest is counted from the schedule the card had to the one it gets */
        const delta = review.delta ?? (schedule ? restOf(schedule) - restOf(before) : 0);
        await db.review.add({ ...review, card: id, delta, uid: review.uid ?? (await freeUid(review.at)) });
      }
      return { before, after: { ...before, ...patch } };
    });
  }

  /**
   * Write one line of the review log for a card that changes nothing else (a wrong answer)
   * @returns false if there is no such card
   */
  public async reviewOnly(id: string, review: Omit<Review, 'id' | 'card'>): Promise<boolean> {
    return await db.transaction('rw', db.card, db.review, async () => {
      if ((await db.card.get(id as any)) === undefined) return false;
      await db.review.add({ ...review, card: id, delta: review.delta ?? 0, uid: review.uid ?? (await freeUid(review.at)) });
      return true;
    });
  }

  /**
   * Set the priority of a card, or take it away (undefined: the card goes by its directory again)
   * @returns the priority as it was, undefined if there was none; undefined as a whole if there is no such card
   */
  public async cardPriority(
    id: string,
    priority: number | undefined
  ): Promise<{ before: number | undefined } | undefined> {
    return await db.transaction('rw', db.card, async () => {
      const card = await db.card.get(id as any);
      if (card === undefined) return undefined;
      /** Dexie deletes a property that is updated to undefined */
      await db.card.update(id as any, { priority });
      return { before: card.priority };
    });
  }

  /**
   * Write the same `next` and `prev` to many cards in one transaction: all of them or none.
   * Nothing else on the cards changes
   * @returns how many cards were written (ids that do not exist are skipped)
   */
  public async cardsSchedule(
    ids: string[],
    schedule: { next: number; prev: number },
    clearReview = false,
    journal?: { at: number }
  ): Promise<number> {
    return await db.transaction('rw', db.card, db.review, async () => {
      let written = 0;
      for (const id of ids) {
        if (journal) {
          const was = await db.card.get(id as any);
          if (was) await this.manual(id, was, schedule, journal.at);
        }
        const card = clearReview ? await db.card.get(id as any) : undefined;
        if (card?.spec.review !== undefined) {
          const spec = { ...card.spec };
          delete spec.review;
          written += await db.card.update(id as any, { next: schedule.next, prev: schedule.prev, spec });
        } else {
          written += await db.card.update(id as any, { next: schedule.next, prev: schedule.prev });
        }
      }
      return written;
    });
  }

  /**
   * Put a directory into another one (or into the root, '/'). Only its `owner` changes: everything
   * inside points at the id of the directory, so it goes along and keeps its ids.
   * Checked and written in one transaction, so nothing can change in between
   * @param to id of the directory it goes into, '/' for the root
   * @throws Error if the directory or the target does not exist, it is already there, the target
   * is the directory itself or lies inside it, or the target already has a directory of that title
   * @returns the directory as it was before, undefined if there is no such directory
   */
  public async moveDirectory(id: string, to: string): Promise<Directory | undefined> {
    return await db.transaction('rw', db.directory, async () => {
      const dir = await db.directory.get(id as any);
      if (dir === undefined) return undefined;

      if (to !== '/' && (await db.directory.get(to as any)) === undefined)
        throw new Error(`There is no directory with the id ${to}`);
      if (dir.owner === to) throw new Error(`"${dir.title}" is already there`);

      /** walk up from the target to the root: meeting the directory itself means it is inside it */
      let above = to;
      for (let steps = 0; above !== '/' && steps < 100000; steps++) {
        if (above === id)
          throw new Error(`"${dir.title}" can not be moved into itself or into a directory inside it`);
        above = (await db.directory.get(above as any))?.owner ?? '/';
      }

      if ((await db.directory.where({ owner: to, title: dir.title }).first()) !== undefined)
        throw new Error(`There is already a directory "${dir.title}" there`);

      await db.directory.update(id as any, { owner: to });
      return dir;
    });
  }

  /**
   * Put a card into a directory. Only its `owner` changes: the id, the sides and the schedule stay
   * @param to id of a directory
   * @throws Error if the card or the directory does not exist or the card is already there
   * @returns the card and the directory it went into, undefined if there is no such card
   */
  public async moveCard(
    id: string,
    to: string
  ): Promise<{ card: Card; target: Directory } | undefined> {
    return await db.transaction('rw', db.directory, db.card, async () => {
      const card = await db.card.get(id as any);
      if (card === undefined) return undefined;

      const target = await db.directory.get(to as any);
      if (target === undefined) throw new Error(`There is no directory with the id ${to}`);
      if (card.owner === to) throw new Error(`The card ${id} is already there`);

      await db.card.update(id as any, { owner: to });
      return { card, target };
    });
  }

  /**
   * Change the sides of a directory and of the cards in it together, in one transaction:
   * either all of it is written or none, so cards and their directory never disagree.
   * @param change gets the directory and its cards and returns the new names of the sides
   * and the cards that must be written (the others are left alone); throw to refuse
   * @returns the directory as it is now, undefined if there is no such directory
   */
  public async directoryWithCards(
    id: string,
    change: (
      dir: Directory,
      cards: Card[]
    ) => {
      fields: string[];
      cards: Card[];
      icon?: string;
      title?: string;
      /** a number sets the priority, null takes it away, undefined leaves it */
      priority?: number | null;
    }
  ): Promise<Directory | undefined> {
    return await db.transaction('rw', db.directory, db.card, async () => {
      const dir = await db.directory.get(id as any);
      if (dir === undefined) return undefined;

      const cards = await db.card.where('owner').equals(id).toArray();
      const result = change(dir, cards);
      /** the icon and the title are part of the same write: they are only set when given */
      const patch: Partial<Directory> = { fields: result.fields };
      if (result.icon !== undefined) patch.icon = result.icon;
      if (result.title !== undefined) patch.title = result.title;
      /** null becomes undefined, which Dexie writes as "no property" */
      if (result.priority !== undefined) patch.priority = result.priority ?? undefined;
      await db.directory.update(id as any, patch);
      if (result.cards.length > 0) await db.card.bulkPut(result.cards as any);
      return { ...dir, ...patch };
    });
  }
}
