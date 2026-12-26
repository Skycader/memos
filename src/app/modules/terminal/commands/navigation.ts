import { cardTable, dirTable } from '../services/listing';
import { LS_PAGE_SIZE, LsSort, parseSort, slicePage, SORT_WORDS, sortCards } from '../services/ls-sort';
import { TerminalCommand } from './command';
import { pathNames, startingWith } from './targets';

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
    'cd German  # from anywhere: the only directory called German, say /Languages/German',
    'cd ..  # one level up',
    'cd /  # to the root',
    'cd  # nothing after it: also to the root',
    'cd `My French`  # backticks for names with spaces',
  ],
  notes: [
    'A bare cd goes to the root, not to a home directory as in Linux: Memos has none',
    'A directory is named by its title or by its id; if both fit, the title wins',
    'A name that is not in the current directory is looked up in the whole tree: cd German from the root goes to /Languages/German when only one directory has that title. With two or more it is an error that lists their paths: give the path or the id',
    'A title in the current directory always wins; an absolute path (/German) and the names after the first one (French/Verbs) are not searched for',
    'Tab completes directory titles and ids, level by level: French/Ve is French/Verbs',
  ],
  async run(args, ctx) {
    /** a bare cd goes to the root (there is no home directory here, unlike in Linux) */
    await ctx.terminal.cd(args.at(0) ?? '/');
  },
  async complete(partial, ctx, before = []) {
    if (before.length > 0) return [];
    return await pathNames(partial, ctx);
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

const LS_USAGE = 'Usage: ls [d|c|dc] [full|-f] [-r] [-all] [-s <criterion[:asc|:desc]>] [page[:size]]';

/**
 * What ls was asked for. In any order:
 * · d or -d: directories, c or -c: cards, dc or -dc: both; nothing given means both
 * · f, -f, full or -full: the full table of cards, with the meta fields and the counters
 * · -r or -recursive: the cards of the whole tree under the directory, not only the ones that lie in it
 * · -all: no limit of cards, in the order of the queue unless `-s` says another
 * · -s <criterion[:asc|:desc]>: the order of the cards (see ls-sort.ts); a bare -s is an error
 * · page or page:size: the piece of the sorted cards to show (the first page, 10 cards, by default)
 */
export function lsOptions(args: string[]) {
  let dirs = false;
  let cards = false;
  let full = false;
  let all = false;
  let recursive = false;
  let page: number | undefined;
  let size: number | undefined;
  let sort: LsSort | undefined;

  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (/^\d+(:\d+)?$/.test(arg)) {
      if (page !== undefined) throw new Error(LS_USAGE);
      const [first, second] = arg.split(':');
      page = Number(first);
      if (page < 1) throw new Error('Pages are counted from 1');
      if (second !== undefined) {
        size = Number(second);
        if (size < 1) throw new Error('A page holds 1 card or more');
      }
      continue;
    }
    if (arg.toLowerCase() === '-all') {
      all = true;
      continue;
    }
    if (['-r', '-recursive'].includes(arg.toLowerCase())) {
      recursive = true;
      continue;
    }
    if (arg === '-s') {
      if (sort !== undefined || at + 1 >= args.length) throw new Error(LS_USAGE);
      sort = parseSort(args[++at]);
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
  return {
    dirs,
    cards,
    full,
    all,
    recursive,
    /** -all brings the order of the queue, unless another one is asked for */
    sort: sort ?? (all ? ({ key: 'queue', desc: true } as LsSort) : undefined),
    page: page ?? 1,
    size: size ?? LS_PAGE_SIZE,
    /** -all without a page: every card, no cut */
    whole: all && page === undefined,
  };
}

/** the `-s` of an order, as it is typed: for the hint of the next page */
function sortWord(sort: LsSort): string {
  return sort.key === 'queue' ? 'queue' : `${sort.key}:${sort.desc ? 'desc' : 'asc'}`;
}

export const ls: TerminalCommand = {
  name: 'ls',
  group: 'navigation',
  usage: 'ls [d|c|dc] [full|-f] [-r] [-all] [-s <criterion[:asc|:desc]>] [page[:size]]',
  description: 'list directories and cards here, as tables, sorted if you want',
  why:
    'Shows what is in the current directory as two tables: directories and cards, with their ids ' +
    '(rm and edit need the id of a card). With full the cards also show everything they carry ' +
    'besides their sides. With -s the cards come in the order you ask for, for example the most rotten first.',
  examples: [
    'ls  # all directories and the first 10 cards',
    'ls d  # only directories (ls -d works too)',
    'ls c  # only cards (ls -c works too)',
    'ls -r  # the cards of this directory and of all the ones below it, cut to a page (ls -recursive works too)',
    'ls -r -s rotten  # the same, the most rotten first',
    'ls full  # cards with priority, max, coef, laps, fails, rew, best, tags and tip (ls f too)',
    'ls -s rotten  # the most rotten cards first (ls -s r)',
    'ls -s i:asc  # the shortest rest first',
    'ls -all  # every card, in the order of the queue',
    'ls -all 2:100  # 100 cards from the 101st, in the order of the queue',
    'ls c f 2  # the second page of 10 cards, in full',
    'ls 3:5  # cards 11 to 15',
  ],
  notes: [
    'Directories are always all of them, with no limit; the cards are cut: a page is 10 cards, page:size sets the size',
    'The cards are sorted first and cut after, so page 2 is the next piece of the sorted list',
    '-s rotten (r): how much of its own rest a card has spent late, 0 while it is not due; interval (i): next - prev; last-repeat (last): now - prev; repeat-in (in): next - now; queue (q): the order of ask, due cards first, then the rest',
    'The default directions are rotten, interval and last-repeat from the biggest, repeat-in from the smallest; :asc and :desc change them (not for queue); equal cards go by id',
    'rotten is not the need of ask: it is not divided by coef, so 6 h late with a rest of 24 h is 25%',
    '-all takes the limit off and sorts as queue, unless -s says another order; -s alone with nothing after it is an error',
    'ls lists only the cards that lie directly in this directory. The root / has no cards (they are not allowed there), so ls in / shows directories only',
    '-r (-recursive) lists the cards of the whole tree under the directory: in Languages with French, German and Italian it shows the cards of all three, cut to a page like any listing (-s sorts them, -all takes the limit off in the order of the queue)',
    'With -r the sides are called Side 1, Side 2 ...: the directories below may name them differently',
    'Directories: id, icon (a column of its own; - when the directory has none: mkdir makes it without, give one with edit <title> icon:🌎), name, sides, and prio when one of them has a priority',
    'Cards: id, one column per side (a question only side starts with ?), next (due, or in dd:hh:mm)',
    'Full cards add: rest (the planned wait, dd:hh:mm), prio, max (the longest rest allowed), coef (own growth), laps (right answers), fails (rests lost down to zero), rew (early repeats of ask r), best (the longest rest it ever had), tags and tip; - is a field that is not set',
    'Without full, prio shows only when a card on the page has a priority',
  ],
  async run(args, ctx) {
    const { dirs, cards, full, all, recursive, sort, page, size, whole } = lsOptions(args);
    const here = ctx.terminal.getCDI();
    const now = Date.now();
    const scope = await ctx.core.listScope(here, { dirs, cards }, recursive);

    /** sorted first, cut after */
    const sorted = sort
      ? sortCards(scope.cards, now, sort, sort.key === 'queue' ? await ctx.core.priorities() : undefined)
      : scope.cards;
    const pages = Math.max(1, Math.ceil(sorted.length / size));
    if (!whole && page > pages)
      throw new Error(`There is no page ${page}: the listing has ${pages} page${pages === 1 ? '' : 's'}`);
    const shown = slicePage(sorted, page, size, whole);

    const lines: string[] = [];
    if (scope.dirs.length > 0) lines.push(...dirTable(scope.dirs, full));
    if (shown.length > 0) {
      if (lines.length > 0) lines.push('');
      const owner = await ctx.core.dir(here);
      lines.push(...cardTable(shown, recursive ? [] : (owner?.fields ?? []), now, full, ctx.columns));
    }
    if (!whole && pages > 1) {
      /** the hint repeats the listing, so the next page is of the same one */
      const filter =
        (dirs && !cards ? 'd ' : cards && !dirs ? 'c ' : '') +
        (full ? 'full ' : '') +
        (recursive ? '-r ' : '') +
        (all ? '-all ' : '') +
        (sort && !(all && sort.key === 'queue') ? `-s ${sortWord(sort)} ` : '');
      const more = size === LS_PAGE_SIZE ? `${page + 1}` : `${page + 1}:${size}`;
      const next = page < pages ? ` (ls ${filter}${more} for the next page)` : '';
      if (lines.length > 0) lines.push('');
      lines.push(`╰─ page ${page} of ${pages}${next}`);
    }
    if (lines.length > 0) ctx.out(lines.join('\n'));
  },
  async complete(partial, _ctx, before = []) {
    const words = ['d', 'c', 'dc', 'full', '-d', '-c', '-f', '-r', '-recursive', '-all', '-s'];
    /** after `-s` the criteria are offered, with the directions; ls takes no directory */
    const criteria = SORT_WORDS.flatMap((name) => [name, `${name}:asc`, `${name}:desc`]);
    return startingWith(before.at(-1) === '-s' ? criteria : words, partial);
  },
};
