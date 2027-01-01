import { noValue, readOption, rejectEquals, valueOf } from '../../core/models/options';
import { MONTH, olderThanMonth, parseRange, RANGE_USAGE, WHOLE } from '../../exchange/window';
import { TerminalCommand } from './command';

const EXPORT_USAGE = `Usage: export [--no-log|--log-only] [${RANGE_USAGE}]`;
const CLEARLOG_USAGE = `Usage: clearlog [--last-month|${RANGE_USAGE}]`;

/** the lines of the review log, as a number: `3 review lines` */
const lines = (count: number) => `${count} review line${count === 1 ? '' : 's'}`;

export const exportCommand: TerminalCommand = {
  name: 'export',
  group: 'data',
  usage: `export [--no-log|--log-only] [${RANGE_USAGE}]`,
  description: 'save the database as a CSV file',
  why:
    'Saves your data into a file: a copy to keep, or a way to move it to another browser ' +
    'or computer (load it there with import). The file has two books: the deck (directories and cards) ' +
    'and the journal (the review log); you can save both, or only one of them.',
  examples: [
    'export  # the browser downloads memos-<date>.csv, with the review history',
    'export --no-log  # the deck only, without the review history (to share it)',
    'export --log-only  # the journal only, no deck (then clearlog --last-month keeps the database small)',
    'export --log-only --range:30  # the journal of the last 30 days',
    'export --log-only --range:30:60  # the month between 60 and 30 days ago',
    'export --range:30  # the whole deck and the journal of the last 30 days',
  ],
  notes: [
    'The file is named <database>-<date>.csv, for example memos-2026-10-14.csv',
    'The whole current database: directories, cards and the learning progress of every card',
    'Layer 2 of the file is the review log (what stats reads); --no-log leaves it out',
    '--log-only writes no deck at all: the lines name their cards by id, so the file can be imported back only into a database that has those cards; every line has its own uid, so the same line is never taken twice',
    '--no-log and --log-only exclude each other; --range:D is the last D days (now back D days), --range:A:B is the window from B days ago to A days ago (B above A, whole days, --range:0:30 is the last 30); it limits the journal only, so it can not be used with --no-log',
    'Look for the file in your downloads',
  ],
  async run(args, ctx) {
    let noLog = false;
    let logOnly = false;
    let range: string | undefined;
    for (const word of args) {
      rejectEquals(word, ['--range']);
      const option = readOption(word);
      if (option?.flag === '--no-log') noValue(option, EXPORT_USAGE), (noLog = true);
      else if (option?.flag === '--log-only') noValue(option, EXPORT_USAGE), (logOnly = true);
      else if (option?.flag === '--range' && range === undefined) range = option.value ?? '';
      else throw new Error(EXPORT_USAGE);
    }
    if (noLog && logOnly) throw new Error(`${EXPORT_USAGE} (--no-log and --log-only exclude each other)`);
    if (noLog && range !== undefined) throw new Error(`${EXPORT_USAGE} (--range limits the journal, --no-log has none)`);
    const window = range === undefined ? WHOLE : parseRange(range, Date.now());
    const result = await ctx.exchange.exportCsv({ log: !noLog, logOnly, window });
    const name = ctx.exchange.fileName();
    ctx.files.download(name, result.text);

    ctx.out(
      logOnly
        ? `Exported the journal: ${lines(result.reviews)} to ${name} (no deck)`
        : `Exported ${result.dirs} director${result.dirs === 1 ? 'y' : 'ies'} and ` +
            `${result.cards} card${result.cards === 1 ? '' : 's'}` +
            (noLog ? '' : ` with ${lines(result.reviews)}`) +
            ` to ${name}`
    );
    if (result.hangingDirs + result.hangingCards > 0)
      ctx.out(
        `⚠ ${result.hangingDirs} director${result.hangingDirs === 1 ? 'y' : 'ies'} and ` +
          `${result.hangingCards} card${result.hangingCards === 1 ? '' : 's'} hang without a parent ` +
          'and were NOT exported: run doctor'
      );
    if (result.rootCards > 0)
      ctx.out(`⚠ ${result.rootCards} card(s) lying in root were not exported (cards belong in directories)`);
  },
  async complete(partial) {
    /** the flags that are not typed yet; a typed `--range:` is left to the user */
    if (partial.includes(':')) return [];
    return ['--no-log', '--log-only', '--range:'].filter((name) => name.startsWith(partial));
  },
};

export const clearlog: TerminalCommand = {
  name: 'clearlog',
  group: 'data',
  usage: `clearlog [--last-month|${RANGE_USAGE}]`,
  description: 'clear the review log (all, older than a month, or a window of days)',
  why:
    'The review log grows with every answer. Save it with export --log-only, then clear the old part. ' +
    'Only the log is removed: the cards, their schedules and their counters (laps, fails, ...) stay as they are.',
  examples: [
    'clearlog  # the whole log, after you type clear',
    'clearlog --last-month  # everything older than the last 30 days; the last month stays',
    'clearlog --range:30:60  # only the lines of the month between 60 and 30 days ago',
  ],
  notes: [
    'It asks for the word clear; anything else (or Esc) cancels and nothing changes',
    '--last-month deletes the lines older than 30 days from now (it is not a calendar month); --range:D is the last D days, --range:A:B the window from B days ago to A days ago, as in export; the two flags exclude each other',
    'It reports how many lines were removed; nothing to remove is not an error',
    'Cards, directories, schedules and the counters of the cards (laps, fails, maxReached, review, round, born) are not touched; stats and status then count only what is left',
    'Save the log first: export --log-only (import takes it back, a line that is already there is skipped by its uid)',
  ],
  async run(args, ctx) {
    let lastMonth = false;
    let range: string | undefined;
    for (const word of args) {
      rejectEquals(word, ['--range']);
      const option = readOption(word);
      if (option?.flag === '--last-month') noValue(option, CLEARLOG_USAGE), (lastMonth = true);
      else if (option?.flag === '--range' && range === undefined) range = option.value ?? '';
      else throw new Error(CLEARLOG_USAGE);
    }
    if (lastMonth && range !== undefined)
      throw new Error(`${CLEARLOG_USAGE} (--last-month and --range exclude each other)`);
    const now = Date.now();
    const window = lastMonth ? olderThanMonth(now) : range === undefined ? WHOLE : parseRange(range, now);
    const what = lastMonth
      ? `older than ${MONTH / 86400000} days`
      : range === undefined
      ? 'all'
      : `in the window --range:${range}`;

    const count = await ctx.core.reviewCount(window);
    if (count === 0) {
      ctx.out(`Nothing to clear: no review lines (${what})`);
      return;
    }
    const agreed = await ctx.confirm({
      notes: [
        `This deletes ${lines(count)} (${what}) from the review log; stats and status will count only what is left.`,
        'The cards, their schedules and counters stay. Save the log first with export --log-only.',
      ],
      word: 'clear',
    });
    if (!agreed) {
      ctx.out('Cancelled: nothing was changed');
      return;
    }
    const removed = await ctx.core.clearReviewLog(window);
    ctx.out(`Cleared ${lines(removed)}`);
  },
  async complete(partial) {
    if (partial.includes(':')) return [];
    return ['--last-month', '--range:'].filter((name) => name.startsWith(partial));
  },
};

export const seed: TerminalCommand = {
  name: 'seed',
  group: 'diagnostics',
  usage: 'seed',
  description: 'create "Demo" with test data',
  why:
    'Fills the current directory with demo data, so you can try ls, export, import ' +
    'and study on something real.',
  examples: ['seed  # then: cd Demo, ls'],
  notes: [
    'Three decks: French (3 sides, 26 cards: more than one page of ls), Capitals and Math',
    'All or nothing; refuses if "Demo" is already there. Remove it with rmdir <id>',
  ],
  async run(args, ctx) {
    if (args.length > 0) throw new Error('Usage: seed');
    const result = await ctx.seed.run(ctx.terminal.getCDI());
    ctx.out(
      `Created "Demo" (id ${result.id}): ${result.dirs} directories and ${result.cards} cards. Try: cd Demo, ls`
    );
  },
};

export const importCommand: TerminalCommand = {
  name: 'import',
  group: 'data',
  usage: 'import [--dry-run]',
  description: 'load a CSV file made by export',
  why: 'Brings data back from a file made by export: a backup, or data from another browser.',
  examples: [
    'import  # opens a file picker',
    'import --dry-run  # only shows what would happen, writes nothing',
  ],
  notes: [
    'Merges into directories that already exist; cards already there are skipped',
    'Everything imported gets new ids; the review history (layer 2) comes along, moved to the new card ids',
    'A journal file (export --log-only, no deck) is recognised by itself: its lines go to the cards of the database named by id; a line whose uid is already there is skipped, so importing the same file twice adds nothing, and a line of a card that is not there is skipped and counted',
    'The history of a card that is skipped as already there is skipped too, so stats is never doubled',
    'Files of an older version (1 to 5) are read too; the old review lines get a uid of their own and delta 0',
    'All or nothing: if the file is bad, the database stays as it was',
  ],
  async run(args, ctx) {
    const dryRun = args.at(0) === '--dry-run';
    if (args.length > 1 || (args.length === 1 && !dryRun))
      throw new Error('Usage: import [--dry-run]');

    const file = await ctx.files.pick('.csv,text/csv');
    if (!file) {
      ctx.out('No file chosen');
      return;
    }
    const report = await ctx.exchange.importCsv(file.text, dryRun);
    ctx.out(`${file.name}\n${ctx.exchange.describe(report, dryRun)}`);
  },
  async complete(partial) {
    return ['--dry-run'].filter((name) => name.startsWith(partial));
  },
};
