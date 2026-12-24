import { cardTable, dirTable } from '../services/listing';
import { TerminalCommand } from './command';

export const cd: TerminalCommand = {
  name: 'cd',
  group: 'navigation',
  usage: 'cd [path]',
  description: 'go to a directory',
  why:
    'Directories hold cards. Every other command works on the directory you are in, ' +
    'so cd is how you move around.',
  examples: [
    'cd French  # into French',
    'cd 4a3x  # the same, by the id that ls shows',
    'cd French/Verbs  # several levels at once',
    'cd ..  # one level up',
    'cd /  # to the root',
    'cd  # nothing after it: also to the root',
    'cd `My French`  # backticks for names with spaces',
  ],
  notes: [
    'A bare cd goes to the root, not to a home directory as in Linux: Memos has none',
    'A directory is named by its title or by its id; if both fit, the title wins',
    'Tab completes directory names',
  ],
  async run(args, ctx) {
    /** a bare cd goes to the root (there is no home directory here, unlike in Linux) */
    await ctx.terminal.cd(args.at(0) ?? '/');
  },
  async complete(partial, ctx) {
    const cut = partial.lastIndexOf('/') + 1;
    const base = partial.slice(0, cut);
    const rest = partial.slice(cut);
    try {
      const dir = base
        ? await ctx.terminal.resolve(ctx.terminal.getPath(), base)
        : ctx.terminal.getPath();
      const dirs = await ctx.core.lsdir(dir.at(-1)?.id ?? '/', 0);
      return dirs
        .map((item) => item.title)
        .filter((title) => title.startsWith(rest))
        .map((title) => base + title);
    } catch {
      return [];
    }
  },
};

export const pwd: TerminalCommand = {
  name: 'pwd',
  group: 'navigation',
  usage: 'pwd',
  description: 'show the current path',
  why: 'Shows where you are: the path of the current directory, from the root.',
  examples: ['pwd'],
  run(args, ctx) {
    ctx.out(ctx.terminal.pwd());
  },
};

const LS_USAGE = 'Usage: ls [d|c] [full] [page]';

/**
 * What ls was asked for. In any order:
 * · d or -d: directories, c or -c: cards, dc or -dc: both; nothing given means both
 * · f, -f, full or -full: the full table of cards, with the meta fields and the counters
 * · a number: the page (the first one by default)
 */
export function lsOptions(args: string[]) {
  let dirs = false;
  let cards = false;
  let full = false;
  let page: number | undefined;

  for (const arg of args) {
    if (/^\d+$/.test(arg)) {
      if (page !== undefined) throw new Error(LS_USAGE);
      page = Number(arg);
      if (page < 1) throw new Error('Pages are counted from 1');
      continue;
    }
    if (['f', '-f', 'full', '-full'].includes(arg.toLowerCase())) {
      full = true;
      continue;
    }
    const letters = arg.startsWith('-') ? arg.slice(1) : arg;
    if (!/^[dc]+$/.test(letters)) throw new Error(LS_USAGE);
    if (letters.includes('d')) dirs = true;
    if (letters.includes('c')) cards = true;
  }

  if (!dirs && !cards) dirs = cards = true;
  return { dirs, cards, full, page: page ?? 1 };
}

export const ls: TerminalCommand = {
  name: 'ls',
  group: 'navigation',
  usage: 'ls [d|c] [full] [page]',
  description: 'list directories and cards here, as tables',
  why:
    'Shows what is in the current directory as two tables: directories and cards, with their ids ' +
    '(rm and edit need the id of a card). With full the cards also show everything they carry ' +
    'besides their sides: the rest, the priority, the meta fields and the counters.',
  examples: [
    'ls  # directories and cards',
    'ls d  # only directories (ls -d works too)',
    'ls c  # only cards (ls -c works too)',
    'ls full  # cards with priority, max, coef, laps, fails, rew, best, tags and tip (ls f too)',
    'ls c f 2  # the second page of cards, in full',
    'ls 2  # the second page',
  ],
  notes: [
    'A page holds 20 items, directories first, then cards; the last line says which page it is',
    'Directories: id, name (icon and title), sides, and prio when one of them has a priority',
    'Cards: id, one column per side (a question only side starts with ?), next (due, or in dd:hh:mm)',
    'Full cards add: rest (the planned wait, dd:hh:mm), prio, max (the longest rest allowed), coef (own growth), laps (right answers), fails (rests lost down to zero), rew (early repeats of ask r), best (the longest rest it ever had), tags and tip; - is a field that is not set',
    'Without full, prio shows only when a card on the page has a priority',
  ],
  async run(args, ctx) {
    const { dirs, cards, full, page } = lsOptions(args);
    const here = ctx.terminal.getCDI();
    const listing = await ctx.core.list(here, { dirs, cards }, page);
    const now = Date.now();

    const lines: string[] = [];
    if (listing.dirs.length > 0) lines.push(...dirTable(listing.dirs, full));
    if (listing.cards.length > 0) {
      if (lines.length > 0) lines.push('');
      const owner = await ctx.core.dir(here);
      lines.push(...cardTable(listing.cards, owner?.fields ?? [], now, full));
    }
    if (listing.pages > 1) {
      /** the hint repeats the filter, so the next page is of the same listing */
      const filter = (dirs && !cards ? 'd ' : cards && !dirs ? 'c ' : '') + (full ? 'full ' : '');
      const next =
        listing.page < listing.pages
          ? ` (ls ${filter}${listing.page + 1} for the next page)`
          : '';
      if (lines.length > 0) lines.push('');
      lines.push(`╰─ page ${listing.page} of ${listing.pages}${next}`);
    }
    if (lines.length > 0) ctx.out(lines.join('\n'));
  },
  async complete(partial) {
    return ['d', 'c', 'full', '-d', '-c'].filter((name) => name.startsWith(partial));
  },
};
