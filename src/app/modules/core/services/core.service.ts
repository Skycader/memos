import { Injectable } from '@angular/core';
import { DatabaseService } from '../../database/services/database.service';
import { MathService } from '../../math/services/math.service';
import { Card, Directory, Review, ReviewKind } from '../../database/services/db';
import { Removed } from '../../database/services/remove.service';
import { applyPlanToCard, DirChange, DirPlan, planDirectoryEdit } from '../models/directory-edit';
import { CardSPEC } from '../models/spec.model';
import { titleProblem } from '../models/title';
import { applyMeta, MetaEdit, Result, tally } from '../../repeat/meta';
import { directoryPriorities } from '../../repeat/queue';

/** how many items one page of a listing holds */
export const PAGE_SIZE = 20;

/** what a directory holds, all of it: the sorting and the page are cut later (see terminal/services/ls-sort.ts) */
/** the sides of a card: the values, and the places (from 1) of the question only ones */
export interface SidesState {
  contents: string[];
  questionOnly: number[];
}

export interface Scope {
  dirs: Directory[];
  cards: Card[];
}

@Injectable({
  providedIn: 'root',
})
export class CoreService {
  /**
   * Core service
   * used for abstract operations over database such as:
   * · Add directory -> mkdir
   * · Add card -> touch
   */
  constructor(
    private math: MathService,
    private db: DatabaseService,
  ) {}

  /**
   * Create a directory in dedicated path
   * Specify icon, title and sample sides
   * @param icon
   * @param title
   * @param sides
   * @param path
   */
  public async mkdir(
    owner: string,
    icon: string,
    title: string,
    fields: string[],
  ) {
    /**
     * Assuming id constists of [A-Za-z] and [0-9], which makes 26*2+10 = 62 options for first symbol
     * and 62^2 for 2 length id (3844 both cards and dirs), and 62^3 makes over 238 000 possible cards,
     * let's just leave it 62^4 = over 14 millions of cards possible to keep and that's just 8 bytes.
     */

    await this.checkTitle(owner, title);

    /**
     * TABLE STRUCTURE
     */
    const id = await this.freeId('dir');
    /** born: the moment of creation, set once and read only (see Directory.born) */
    return await this.db.add.dir(id, owner, icon, title, fields, Date.now());
  }

  /**
   * A title has to be usable in a path (cd French/Verbs) and unique within its directory,
   * because cd, rmdir and mv find directories by it
   * @throws Error if it is not
   */
  private async checkTitle(owner: string, title: string) {
    const problem = titleProblem(title);
    if (problem !== undefined) throw new Error(`Title "${title}" is not allowed: ${problem}`);
    if ((await this.db.get.dirByOwnerAndTitle(owner, title)) !== undefined)
      throw new Error(`Directory "${title}" already exists here`);
  }

  /**
   * Make an id that is not taken yet
   * (ids are random, so a collision is unlikely, but possible)
   * @param kind table to look the id up in
   */
  private async freeId(kind: 'dir' | 'card'): Promise<string> {
    for (let attempt = 0; attempt < 100; attempt++) {
      const id = this.math.makeId(4);
      const taken =
        kind === 'dir'
          ? await this.db.get.dirById(id)
          : await this.db.get.cardById(id);
      if (taken.length === 0) return id;
    }
    throw new Error(`Could not find a free ${kind} id`);
  }

  /**
   * Add a card
   * @param content
   * @param ownedBy
   * @param nextRepeat
   * @param prevRepeat
   * @param spec
   * @param questionOnly positions (from 0) of the sides that are only shown when studying and
   * never typed in: pictures, sounds, long texts with a gap to fill. Kept on the card as spec.qfields
   */
  public async touch(contents: string[], owner: string, questionOnly: number[] = []): Promise<string | undefined> {
    /**
     * Assuming id constists of [A-Za-z] and [0-9], which makes 26*2+10 = 62 options for first symbol
     * and 62^2 for 2 length id (3844 both cards and dirs), and 62^3 makes over 238 000 possible cards,
     * let's just leave it 62^4 = over 14 millions of cards possible to keep and that's just 8 bytes.
     */

    /**
     * Memos philosophy goes like
     * It is highly unrecommended to
     * make cards in the root directory
     * Better put cards in the corresponding
     * directory
     * Root is only for folders!
     */
    if (owner === '/') return;

    /**
     * Creates a status matrix depending on amount of fields in contents
     * Two inner arrays for a simple card with 2 sides
     * Three inner arrays for a language card with 3 sides
     * 4+ if required
     * @returns
     */
    const makeArrays = () => contents.map((item: string) => []);
    if (questionOnly.some((side) => !Number.isInteger(side) || side < 0 || side >= contents.length))
      throw new Error('A question only side must be one of the sides of the card');
    if (contents.length > 0 && new Set(questionOnly).size >= contents.length)
      throw new Error('Every side is question only: at least one side must be left to answer');

    const now = Date.now();
    /** born is the moment of creation, the same `now` as prev and next; it is never changed later */
    const spec: CardSPEC = { status: makeArrays(), born: now };
    /** only cards that have such a side carry the field: the others stay as they were */
    if (questionOnly.length > 0) spec.qfields = [...new Set(questionOnly)].sort((a, b) => a - b);
    const id = await this.freeId('card');
    await this.db.add.card(id, owner, contents, now, now, spec);
    return id;
  }

  /**
   * List dirs by path
   * @param path
   * @returns
   */
  public async lsdir(dirId: string, page: number): Promise<Directory[]> {
    console.log('DIRID:', dirId);
    const rows = await this.db.get.dirByOwner(dirId);

    return rows.map((row) => ({
      id: row.id,
      owner: row.owner,
      icon: row.icon,
      title: row.title,
      fields: row.fields,
      ...(row.priority === undefined ? {} : { priority: row.priority }),
    }));
  }

  /**
   * One page of the cards of a directory
   * @param owner id of the directory
   * @param page counted from 0
   */
  public async ls(owner: string, page: number): Promise<Card[]> {
    return await this.db.get.cardsByOwner(owner, PAGE_SIZE, page * PAGE_SIZE);
  }

  /**
   * Everything `ls` may show of a directory, not cut: all the directories directly in it (by title) and
   * the cards. The cards have to be all there to be sorted before the page is taken from them
   * @param kinds what to read
   * @param recursive the cards of the whole tree under the directory (the root), not only the direct ones;
   * the directories are the direct children either way
   */
  public async listScope(
    owner: string,
    kinds: { dirs: boolean; cards: boolean },
    recursive: boolean
  ): Promise<Scope> {
    const dirs = kinds.dirs
      ? [...(await this.db.get.dirByOwner(owner))].sort((a, b) => a.title.localeCompare(b.title))
      : [];
    const cards = !kinds.cards
      ? []
      : recursive
        ? (await this.db.get.cardsUnder(owner)).map(({ card }) => card)
        : await this.db.get.cardsOfOwner(owner);
    return { dirs, cards };
  }

  /**
   * Ids of all the cards of a directory (for Tab completion)
   */
  public async cardIds(owner: string): Promise<string[]> {
    return await this.db.get.cardIdsByOwner(owner);
  }

  /**
   * Remove one card by id
   * @returns 1 if it was there, 0 if there is no such card
   */
  public async removeCard(id: string): Promise<number> {
    return await this.db.remove.cardById(id);
  }

  /**
   * Change sides of a card. The sides are an array, so a side is named by its place,
   * counted from 1 as people count. The number of sides stays the same, and so do the
   * id, the owner and the schedule. Each change gives the role of the side too: question only (shown, never
   * asked for) or a side to answer. The values and `spec.qfields` (from 0, sorted, no repeats, absent when empty)
   * are written together, and the final state is checked first: one side at least must be left to answer
   * @param changes place (from 1), the new value (undefined: keep it) and the role of each side to change
   * @returns the sides and the question only places (from 1) as they were and as they are now
   * @throws Error if there is no such card, there is nothing to change, a place is past the last side, or every
   * side would be question only; nothing is written then
   */
  public async editCard(
    id: string,
    changes: { position: number; value?: string; questionOnly: boolean }[]
  ): Promise<{ before: SidesState; after: SidesState }> {
    if (changes.length === 0) throw new Error('There is nothing to change');

    const result = await this.db.update.cardSides(id, ({ contents, qfields }) => {
      const only = new Set(qfields ?? []);
      for (const { position, value, questionOnly } of changes) {
        if (position < 1 || position > contents.length)
          throw new Error(
            `The card has ${contents.length} side${contents.length === 1 ? '' : 's'}: ` +
              `there is no side ${position}`
          );
        if (value !== undefined) contents[position - 1] = value;
        if (questionOnly) only.add(position - 1);
        else only.delete(position - 1);
      }
      if (contents.length > 0 && only.size >= contents.length)
        throw new Error('Every side is question only: leave at least one side without ? for the answer');
      return { contents, qfields: [...only].sort((a, b) => a - b) };
    });
    if (result === undefined) throw new Error(`There is no card with the id ${id}`);
    const state = (card: Card): SidesState => ({
      contents: card.contents,
      questionOnly: (card.spec.qfields ?? []).map((index) => index + 1),
    });
    return { before: state(result.before), after: state(result.after) };
  }

  /**
   * What an id names: ids are drawn for cards and for directories separately,
   * so one id can belong to both. The one in the given directory wins then
   * @param here the directory the user is in
   * @throws Error if the id fits a card and a directory and neither lies in `here`
   */
  public async whatIs(id: string, here: string): Promise<'card' | 'dir' | undefined> {
    const card = (await this.db.get.cardById(id))[0];
    const dir = (await this.db.get.dirById(id))[0];
    if (card && dir) {
      if (card.owner === here && dir.owner !== here) return 'card';
      if (dir.owner === here && card.owner !== here) return 'dir';
      throw new Error(`The id ${id} is both a card and a directory: cd next to the one you mean`);
    }
    return card ? 'card' : dir ? 'dir' : undefined;
  }

  /**
   * Move a directory, with everything inside it, into another one. The ids do not change
   * @param to id of the target directory, '/' for the root
   * @throws Error if it can not be done (see UpdateService.moveDirectory); nothing changes then
   */
  public async moveDir(id: string, to: string): Promise<void> {
    const before = await this.db.update.moveDirectory(id, to);
    if (before === undefined) throw new Error(`There is no directory with the id ${id}`);
  }

  /**
   * Move a card into a directory. The id and the progress do not change
   * @param to id of the target directory; the root is refused: cards live in directories
   * @returns the directory the card went into and how many sides the card has, to check that they fit
   * @throws Error if it can not be done; nothing changes then
   */
  public async moveCard(id: string, to: string): Promise<{ target: Directory; sides: number }> {
    if (to === '/')
      throw new Error('Cards can not be moved to the root (/): cards live in directories');
    const moved = await this.db.update.moveCard(id, to);
    if (moved === undefined) throw new Error(`There is no card with the id ${id}`);
    return { target: moved.target, sides: moved.card.contents.length };
  }

  /**
   * Every card in a directory and in the directories below it, at any depth, each with the
   * directory it lies in. '/' means the whole database
   */
  public async cardsUnder(owner: string): Promise<{ card: Card; dir: Directory }[]> {
    return await this.db.get.cardsUnder(owner);
  }

  /**
   * Directories with the given title or id, anywhere in the database
   */
  public async dirsNamed(name: string): Promise<Directory[]> {
    return await this.db.get.dirsNamed(name);
  }

  /**
   * The cards that have the text in one of their sides (case does not matter, a part is enough),
   * looked for in the given directories and everything under them. A card is listed once even if
   * the directories overlap. Ordered by path, each card with the directory it lies in, its path and the path with icons
   */
  public async search(
    text: string,
    scopes: string[],
    tags: string[] = []
  ): Promise<{ card: Card; dir: Directory; path: string; shown: string }[]> {
    const needle = text.toLowerCase();
    /** with tags the card must have every one of them; a text, if there is one, must be in its sides as well */
    const byTags = tags.length > 0;
    const seen = new Set<string>();
    const paths = new Map<string, { path: string; shown: string }>();
    const found: { card: Card; dir: Directory; path: string; shown: string }[] = [];
    for (const scope of scopes) {
      for (const { card, dir } of await this.cardsUnder(scope)) {
        if (seen.has(card.id)) continue;
        seen.add(card.id);
        if (byTags && !tags.every((tag) => card.spec.tags?.includes(tag))) continue;
        if (needle !== '' && !card.contents.some((side) => String(side).toLowerCase().includes(needle))) continue;
        let named = paths.get(dir.id);
        if (named === undefined) {
          named = { path: await this.pathOf(dir.id), shown: await this.pathOf(dir.id, true) };
          paths.set(dir.id, named);
        }
        found.push({ card, dir, ...named });
      }
    }
    return found.sort((a, b) => a.path.localeCompare(b.path));
  }

  /**
   * One card by id, undefined if there is none
   */
  public async card(id: string): Promise<Card | undefined> {
    return (await this.db.get.cardById(id))[0];
  }

  /**
   * Write a new schedule of a card: only `next` and `prev` change (a moment that is not given
   * stays), nothing else on the card; `clearReview` also drops `spec.review` (a start over, `null`)
   * @param journal write a `manual` line of the review log with the change of the rest (`edit next:`, `null`); a /postpone
   * writes its own line and leaves this off
   * @throws Error if there is no such card
   */
  public async reschedule(
    id: string,
    schedule: { next?: number; prev?: number },
    clearReview = false,
    journal = false
  ): Promise<Card> {
    const card = await this.db.update.cardSchedule(id, schedule, clearReview, journal ? { at: Date.now() } : undefined);
    if (card === undefined) throw new Error(`There is no card with the id ${id}`);
    return card;
  }

  /**
   * The priority every directory has after the inheritance (its own, else its owner's, else 0),
   * by the id of the directory; see repeat/queue.ts
   */
  public async priorities(): Promise<Map<string, number>> {
    return directoryPriorities(await this.db.get.allDirectories());
  }

  /**
   * Set the priority of a card, or take it away (null): the card goes by its directory again
   * @returns the priority the card had, undefined if it had none
   * @throws Error if there is no such card
   */
  public async setCardPriority(id: string, priority: number | null): Promise<number | undefined> {
    const done = await this.db.update.cardPriority(id, priority ?? undefined);
    if (done === undefined) throw new Error(`There is no card with the id ${id}`);
    return done.before;
  }

  /**
   * Change the meta fields of a card (max, coef, tip, tags): see repeat/meta.ts. Nothing else on the
   * card changes: sides, schedule, counters
   * @returns the spec as it was and as it is now
   * @throws Error if there is no such card
   */
  public async editCardMeta(id: string, edit: MetaEdit): Promise<{ before: CardSPEC; after: CardSPEC }> {
    const done = await this.db.update.cardSpec(id, (card) => ({ spec: applyMeta(card.spec, edit) }));
    if (done === undefined) throw new Error(`There is no card with the id ${id}`);
    return { before: done.before.spec, after: done.after.spec };
  }

  /**
   * Something that happened to a card in `ask`: the new schedule, the counters and one line of the
   * review log are written together, so the numbers, the schedule and the log never disagree
   * @param result right / same: laps + 1, round + 1, maxReached, review back to 0; audit: review + 1, round + 1 (give the
   * schedule the card has: prev and next stay); fail: fails + 1, review back to 0 (and a leech after LEECH_FAILS)
   * @param schedule the schedule the card gets
   * @param how what the log remembers: the time, and whether a tip was used
   * @returns the card as it is now
   */
  public async record(
    id: string,
    result: Result,
    schedule: { next: number; prev: number },
    how: { kind?: ReviewKind; tip?: boolean; at?: number } = {}
  ): Promise<Card> {
    const at = how.at ?? Date.now();
    const done = await this.db.update.cardSpec(id, (card) => ({
      spec: tally(card.spec, result, schedule.next - schedule.prev),
      schedule,
      review: {
        at,
        kind: how.kind ?? (result === 'fail' ? 'fail' : 'right'),
        rest: result === 'fail' ? 0 : Math.max(0, schedule.next - schedule.prev),
        tip: how.tip ?? false,
      },
    }));
    if (done === undefined) throw new Error(`There is no card with the id ${id}`);
    return done.after;
  }

  /**
   * A line of the review log for something that changes nothing else: a wrong answer, a card put off
   */
  public async logReview(id: string, kind: ReviewKind, how: { tip?: boolean; at?: number } = {}): Promise<void> {
    const done = await this.db.update.reviewOnly(id, {
      at: how.at ?? Date.now(),
      kind,
      rest: 0,
      tip: how.tip ?? false,
    });
    if (!done) throw new Error(`There is no card with the id ${id}`);
  }

  /** how many lines of the review log are in the window `from <= at < to` (all of them when not given) */
  public async reviewCount(window?: { from: number; to: number }): Promise<number> {
    return await this.db.get.reviewCount(window);
  }

  /**
   * Clear the review log (`clearlog`): the lines in the window, or all. Only the log: the schedules and the counters of
   * the cards (laps, fails, maxReached, review, round, born) and the directories stay as they are
   * @returns how many lines were removed
   */
  public async clearReviewLog(window?: { from: number; to: number }): Promise<number> {
    return await this.db.remove.reviewLog(window);
  }

  /**
   * The lines of the review log of the cards, in the order they happened
   * @param since only the lines from this moment on (ms)
   * @param cards only these cards; all of them when not given
   */
  public async reviews(since = 0, cards?: string[]): Promise<Review[]> {
    return await this.db.get.reviews(since, cards);
  }

  /**
   * Give many cards the same schedule at once (all or none), for example "as new, due now"
   * @returns how many cards were written
   */
  public async rescheduleMany(
    ids: string[],
    schedule: { next: number; prev: number },
    clearReview = false,
    journal = false
  ): Promise<number> {
    return await this.db.update.cardsSchedule(ids, schedule, clearReview, journal ? { at: Date.now() } : undefined);
  }

  /**
   * Every directory of the database, in no order (a name looked up in the whole tree: see TerminalService.resolve)
   */
  public async allDirs(): Promise<Directory[]> {
    return await this.db.get.allDirectories();
  }

  /**
   * Whether the id is a directory, and which one
   */
  public async dir(id: string): Promise<Directory | undefined> {
    return (await this.db.get.dirById(id))[0];
  }

  /**
   * The path of a directory from the root, as pwd prints it: `/French/Verbs`; `/` for the root.
   * With `withIcons` each part carries its icon, as `ls` shows a directory
   */
  public async pathOf(id: string, withIcons = false): Promise<string> {
    const titles: string[] = [];
    for (let at = id, steps = 0; at !== '/' && steps < 100000; steps++) {
      const dir = (await this.db.get.dirById(at))[0];
      if (!dir) break;
      /** with icons every part has its own, right before its title: `/🌎 Languages/🇫🇷 French` */
      titles.unshift(withIcons && dir.icon ? `${dir.icon} ${dir.title}` : dir.title);
      at = dir.owner;
    }
    return '/' + titles.join('/');
  }

  /**
   * See what a change of the sides of a directory would do, without doing it
   * @param changes place (from 1) and the new name of each side, or `empty` / `drop` to take it out
   * @throws Error if there is no such directory or the change is not allowed
   */
  public async planDirectory(id: string, changes: DirChange[]): Promise<DirPlan> {
    const dir = (await this.db.get.dirById(id))[0];
    if (!dir) throw new Error(`There is no directory with the id ${id}`);
    return planDirectoryEdit(dir.fields, await this.db.get.allCardsByOwner(id), changes);
  }

  /**
   * Change the sides of a directory and, in step with it, the sides of all its cards:
   * a side added gives every card an empty value, a side taken out is taken out of every card.
   * The check is made again inside the transaction, on the data as it is at that moment,
   * and everything is written together or not at all
   * @returns what was done
   */
  public async editDirectory(
    id: string,
    changes: DirChange[],
    meta: { icon?: string; name?: string; priority?: number | null } = {}
  ): Promise<DirPlan> {
    /** the new title is checked before anything is written, like the sides are */
    const current = (await this.db.get.dirById(id))[0];
    if (current && meta.name !== undefined && meta.name !== current.title)
      await this.checkTitle(current.owner, meta.name);

    let plan: DirPlan | undefined;
    const dir = await this.db.update.directoryWithCards(id, (now, cards) => {
      plan = planDirectoryEdit(now.fields, cards, changes);
      const done = plan;
      const changed = cards
        .map((card) => ({ card, next: applyPlanToCard(card, done) }))
        .filter(({ card, next }) => next !== card)
        .map(({ next }) => next);
      return { fields: done.fields, cards: changed, icon: meta.icon, title: meta.name, priority: meta.priority };
    });
    if (dir === undefined || plan === undefined)
      throw new Error(`There is no directory with the id ${id}`);
    return plan;
  }

  /**
   * Remove a directory with everything inside it
   * @returns how many directories (the one itself included) and cards went; 0 and 0 if there is no such directory
   */
  public async removeDir(id: string): Promise<Removed> {
    return await this.db.remove.dirById(id);
  }

  /**
   * Drop database
   */
  public async drop() {
    await this.db.drop();
  }
}
