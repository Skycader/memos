import { Injectable } from '@angular/core';
import { Card, db, Directory, freeUid } from '../database/services/db';
import { MathService } from '../math/services/math.service';
import { parseCsv, toCsv } from './csv';
import { FORMAT, VERSION, fileKey, readLayers, reviewRows } from './layers';
import { inWindow, LogWindow, WHOLE } from './window';

export interface ExportResult {
  text: string;
  dirs: number;
  cards: number;
  /** lines of the review log written (0 with `--no-log`) */
  reviews: number;
  /** cards lying in the root: against the rules, not exported */
  rootCards: number;
  /** directories and cards that hang without a parent: not reachable, not exported */
  hangingDirs: number;
  hangingCards: number;
}

export interface ImportReport {
  dirsCreated: number;
  dirsMerged: number;
  cardsAdded: number;
  /** cards that were already there (same sides in the same directory) */
  cardsSkipped: number;
  /** lines of the review log added */
  reviewsAdded: number;
  /** lines of the review log of the cards that were skipped as already there (a journal file: their card is missing) */
  reviewsSkipped: number;
  /** lines of a journal file that were already in the database (same uid) */
  reviewsDuplicate: number;
  /** the file is a journal alone (`export --log-only`) */
  logOnly: boolean;
  warnings: string[];
}

/** thrown on purpose to roll back a dry run, compared by identity */
const DRY_RUN = new Error('dry run');

/** a priority as a cell: empty when it is not set */
const show = (priority: number | undefined) => (priority === undefined ? '' : String(priority));

@Injectable({
  providedIn: 'root',
})
export class ExchangeService {
  /**
   * Export and import of the current database as one CSV file.
   * The layout is described in docs/exchange.md
   *
   * Layer 1, the deck:
   *   memos,6,<database>,<time>                                                       format row
   *   dir,<key>,<path>,<icon>,<priority>,<born>,<field>,...                           a directory
   *   card,<key>,<dir key>,<next>,<prev>,<priority>,<spec as JSON>,<side>,...         a card, with its progress
   * Layer 2, the history (only when there are lines and `export` is not `--no-log`):
   *   reviews
   *   review,<uid>,<card key>,<at>,<kind>,<rest>,<tip>,<delta>                        a line of the review log
   * `export --log-only` has no deck: only the memos row, `reviews` and the review rows, the card key is the id of the card
   *
   * <key> is local to the file (d1, c1, ...), never an id of the database.
   * <priority> is empty when it is not set (inherited). <born> is the birth of the directory, unix ms,
   * empty when it has none. Files of version 1 and 2 are read too (no keys, no history), version 3
   * (its review rows have a seventh cell, `mode`, that is ignored), version 4 (no `born` cell) and 5 (no uid, no delta).
   *
   * <path> is the directory with / between names (French/Verbs). A title can not contain /,
   * so a path is never ambiguous.
   */
  constructor(private math: MathService) {}

  /**
   * <database>-<date>.csv, the date is the local day: memos-2026-10-14.csv
   */
  public fileName(date = new Date()): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    return `${db.name}-${day}.csv`;
  }

  /**
   * The whole current database, as CSV text. Directories go depth first, sorted by title,
   * so the same data always gives the same file (up to the time in the first row)
   * @param options.log write the review log as the second layer (default), false is `export --no-log`
   * @param options.logOnly the journal alone, no deck (`export --log-only`): the card key of a line is the id of its card
   * @param options.window only the lines of the review log inside it (the deck is whole)
   */
  public async exportCsv(
    options: { log?: boolean; logOnly?: boolean; window?: LogWindow } = {}
  ): Promise<ExportResult> {
    const withLog = options.log !== false || options.logOnly === true;
    const window = options.window ?? WHOLE;
    return await db.transaction('r', db.directory, db.card, db.review, async () => {
      if (options.logOnly) {
        const lines = (await db.review.toArray()).filter((line) => inWindow(line.at, window));
        /** the key of a card is its id; the lines of a card that is gone are not written (nobody could take them back) */
        const ids = new Set((await db.card.toCollection().primaryKeys()) as unknown as string[]);
        const keyOf = new Map<string, string>(lines.filter((line) => ids.has(line.card)).map((line) => [line.card, line.card]));
        const history = reviewRows(lines, keyOf);
        return {
          text: toCsv([[FORMAT, VERSION, db.name, new Date().toISOString()], ...history]),
          dirs: 0,
          cards: 0,
          reviews: Math.max(0, history.length - 1),
          rootCards: 0,
          hangingDirs: 0,
          hangingCards: 0,
        };
      }
      const dirs = await db.directory.toArray();
      const cards = await db.card.toArray();
      const log = withLog ? (await db.review.toArray()).filter((line) => inWindow(line.at, window)) : [];
      /** card id -> its key in the file */
      const keyOf = new Map<string, string>();
      const children = new Map<string, Directory[]>();
      for (const dir of dirs) children.set(dir.owner, [...(children.get(dir.owner) ?? []), dir]);
      const cardsIn = new Map<string, Card[]>();
      for (const card of cards) cardsIn.set(card.owner, [...(cardsIn.get(card.owner) ?? []), card]);

      const rows: string[][] = [[FORMAT, VERSION, db.name, new Date().toISOString()]];
      let dirCount = 0;
      let cardCount = 0;
      const seen = new Set<string>();

      const walk = (owner: string, parentPath: string) => {
        const level = (children.get(owner) ?? []).sort((a, b) => a.title.localeCompare(b.title));
        for (const dir of level) {
          if (seen.has(dir.id)) continue;
          seen.add(dir.id);
          const path = parentPath ? `${parentPath}/${dir.title}` : dir.title;
          const dirKey = fileKey('dir', ++dirCount);
          rows.push(['dir', dirKey, path, dir.icon, show(dir.priority), show(dir.born), ...dir.fields]);
          for (const card of cardsIn.get(dir.id) ?? []) {
            const cardKey = fileKey('card', ++cardCount);
            keyOf.set(card.id, cardKey);
            rows.push([
              'card',
              cardKey,
              dirKey,
              String(card.next),
              String(card.prev),
              show(card.priority),
              JSON.stringify(card.spec),
              ...card.contents,
            ]);
          }
          walk(dir.id, path);
        }
      };
      walk('/', '');

      const history = reviewRows(log, keyOf);
      rows.push(...history);

      const rootCards = cardsIn.get('/')?.length ?? 0;
      return {
        text: toCsv(rows),
        dirs: dirCount,
        cards: cardCount,
        reviews: Math.max(0, history.length - 1),
        rootCards,
        hangingDirs: dirs.length - dirCount,
        hangingCards: cards.length - cardCount - rootCards,
      };
    });
  }

  /**
   * Put the contents of a file into the current database.
   * · everything gets new ids
   * · a directory that already exists is merged into, it is not replaced
   * · a card with the same sides as one already in that directory is skipped
   * · all or nothing: it is one transaction, a failure leaves the database as it was
   * @param dryRun do everything, report, and roll back
   * @throws Error if the file is not a Memos CSV (nothing is written then)
   */
  public async importCsv(text: string, dryRun = false): Promise<ImportReport> {
    const file = readLayers(parseCsv(text));
    const report: ImportReport = {
      dirsCreated: 0,
      dirsMerged: 0,
      cardsAdded: 0,
      cardsSkipped: 0,
      reviewsAdded: 0,
      reviewsSkipped: 0,
      reviewsDuplicate: 0,
      logOnly: file.logOnly,
      warnings: [],
    };
    let rootCards = 0;
    let lostCards = 0;
    let oddSides = 0;
    let brokenSpecs = 0;

    try {
      await db.transaction('rw', db.directory, db.card, db.review, async () => {
        /** path -> directory id, '' is the root */
        const known = new Map<string, string>([['', '/']]);

        const find = async (path: string): Promise<string | undefined> => {
          if (known.has(path)) return known.get(path);
          const cut = path.lastIndexOf('/');
          const owner = await find(cut === -1 ? '' : path.slice(0, cut));
          if (owner === undefined) return undefined;
          const title = path.slice(cut + 1);
          const found = await db.directory
            .where('[owner+title]')
            .equals([owner, title])
            .first();
          if (found) known.set(path, found.id);
          return found?.id;
        };

        const create = async (
          path: string,
          icon: string,
          fields: string[],
          priority?: number,
          born?: number
        ): Promise<string> => {
          const cut = path.lastIndexOf('/');
          const parent = cut === -1 ? '' : path.slice(0, cut);
          /** a parent that has no row of its own is created plainly */
          const owner = (await find(parent)) ?? (await create(parent, '📁', []));
          const id = await this.freeId('directory');
          await db.directory.add({
            id,
            owner,
            icon,
            title: path.slice(cut + 1),
            fields,
            ...(priority === undefined ? {} : { priority }),
            ...(born === undefined ? {} : { born }),
          });
          known.set(path, id);
          report.dirsCreated++;
          return id;
        };

        const sides = new Map<string, number>();
        const keys = new Map<string, Set<string>>();

        /** key of a card in the file -> its new id; undefined: the card was not added */
        const added = new Map<string, string | undefined>();

        for (const [index, row] of file.deck.entries()) {
          const rowKey = file.keys[index];
          if (row[0] === 'dir') {
            const [, path, icon, priority, born, ...fields] = row;
            /** a directory that is there is merged into and left as it is, its born too */
            if ((await find(path)) !== undefined) report.dirsMerged++;
            else await create(path, icon, fields, this.priority(priority), this.born(born));
            continue;
          }

          const [, path, next, prev, priority, specJson, ...contents] = row;
          if (rowKey !== undefined) added.set(rowKey, undefined);
          if (path === '') {
            rootCards++;
            continue;
          }
          const owner = await find(path);
          if (owner === undefined) {
            lostCards++;
            continue;
          }

          if (!keys.has(owner)) {
            const cards = await db.card.where('owner').equals(owner).toArray();
            keys.set(owner, new Set(cards.map((card) => JSON.stringify(card.contents))));
            sides.set(owner, (await db.directory.get(owner as any))?.fields.length ?? 0);
          }
          const key = JSON.stringify(contents);
          if (keys.get(owner)?.has(key)) {
            report.cardsSkipped++;
            continue;
          }

          if (sides.get(owner) !== contents.length) oddSides++;
          let spec = { status: contents.map(() => []) } as Card['spec'];
          try {
            const parsed = JSON.parse(specJson);
            if (Array.isArray(parsed?.status) && parsed.status.length === contents.length)
              spec = parsed;
            else brokenSpecs++;
          } catch {
            brokenSpecs++;
          }

          const cardPriority = this.priority(priority);
          const id = await this.freeId('card');
          await db.card.add({
            id,
            owner,
            contents,
            next: this.number(next),
            prev: this.number(prev),
            spec,
            ...(cardPriority === undefined ? {} : { priority: cardPriority }),
          });
          keys.get(owner)?.add(key);
          if (rowKey !== undefined) added.set(rowKey, id);
          report.cardsAdded++;
        }

        /**
         * layer 2: the lines of a card that was added go with it, new id, the rest verbatim.
         * A journal file (no deck) names cards of the database by id: a line whose uid is there is a duplicate, a line
         * of a card that is not there is skipped; the rest is added as it is, with its uid and delta
         */
        for (const line of file.reviews) {
          const card = file.logOnly
            ? (await db.card.get(line.key as any))?.id
            : added.get(line.key);
          if (card === undefined) {
            report.reviewsSkipped++;
            continue;
          }
          let uid = line.uid;
          if (uid !== undefined && (await db.review.where('uid').equals(uid).count()) > 0) {
            /** a journal: the same line, already here. A deck: a new card with an old uid gets one of its own */
            if (file.logOnly) {
              report.reviewsDuplicate++;
              continue;
            }
            uid = undefined;
          }
          await db.review.add({
            card,
            at: line.at,
            kind: line.kind,
            rest: line.rest,
            tip: line.tip,
            delta: line.delta,
            /** an old file has no uid: the time of the line, and the id of the new card when two share it (see freeUid) */
            uid: uid ?? (await freeUid(line.at)),
          });
          report.reviewsAdded++;
        }

        if (dryRun) throw DRY_RUN;
      });
    } catch (e) {
      if (e !== DRY_RUN) throw e;
    }

    const warn = (count: number, text: string) => {
      if (count > 0) report.warnings.push(`${count} ${text}`);
    };
    warn(rootCards, 'card(s) lying in root were skipped (cards belong in directories)');
    warn(lostCards, 'card(s) were skipped: their directory is neither in the file nor in the database');
    warn(oddSides, 'card(s) have a different number of sides than their directory');
    warn(brokenSpecs, 'card(s) had a broken progress record, it was reset');
    return report;
  }

  /**
   * A readable summary of an import
   */
  public describe(report: ImportReport, dryRun: boolean): string {
    const lines = [
      `${dryRun ? 'Would import' : 'Imported'}: ${report.dirsCreated} director${report.dirsCreated === 1 ? 'y' : 'ies'} created, ` +
        `${report.dirsMerged} merged; ${report.cardsAdded} card${report.cardsAdded === 1 ? '' : 's'} added, ` +
        `${report.cardsSkipped} skipped (already there)`,
    ];
    if (report.logOnly) {
      /** a journal file: no deck, so nothing about directories and cards */
      return [
        `${dryRun ? 'Would import' : 'Imported'} the journal: ${report.reviewsAdded} review line${report.reviewsAdded === 1 ? '' : 's'} added, ` +
          `${report.reviewsDuplicate} skipped (already there, same uid), ` +
          `${report.reviewsSkipped} skipped (their card is not in the database)`,
        ...(dryRun ? ['Dry run: nothing was written'] : []),
      ].join('\n');
    }
    if (report.reviewsAdded + report.reviewsSkipped > 0)
      lines.push(
        `${dryRun ? 'Would import' : 'Imported'} ${report.reviewsAdded} review line${report.reviewsAdded === 1 ? '' : 's'}, ` +
          `${report.reviewsSkipped} skipped (their card was already there)`
      );
    if (dryRun) lines.push('Dry run: nothing was written');
    for (const warning of report.warnings) lines.push(`⚠ ${warning}`);
    return lines.join('\n');
  }

  /** a born cell: a whole number of milliseconds; empty or anything else is "none", never invented */
  private born(value: string | undefined): number | undefined {
    if (value === undefined || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) return undefined;
    return Number(value);
  }

  /** a priority cell: empty is "not set" (also for what is not a whole number) */
  private priority(value: string | undefined): number | undefined {
    return value !== undefined && /^-?\d+$/.test(value.trim()) ? Number(value) : undefined;
  }

  private number(value: string): number {
    return value !== '' && Number.isFinite(Number(value)) ? Number(value) : Date.now();
  }

  /**
   * An id nobody has yet (ids are random, so a collision is possible)
   */
  private async freeId(table: 'directory' | 'card'): Promise<string> {
    for (let attempt = 0; attempt < 100; attempt++) {
      const id = this.math.makeId(4);
      const taken =
        table === 'directory'
          ? await db.directory.get(id as any)
          : await db.card.get(id as any);
      if (taken === undefined) return id;
    }
    throw new Error(`Could not find a free ${table} id`);
  }
}
