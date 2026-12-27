import { Card } from '../../database/services/db';
import { noValue, readOption, rejectEquals, valueOf } from '../../core/models/options';
import { parseTagFilter } from '../../repeat/meta';
import { TerminalCommand } from './command';
import { cardTable } from '../services/listing';
import { cardBlock } from '../services/card-view';
import { cardNames, pathNames, startingWith } from './targets';

const FIND_USAGE = 'Usage: find [--context:<directory>]... [-f] [--tags:<tag,tag>] [<text>]';

/**
 * What `find` was asked for: the text, the tags and the directories to look in (as typed)
 * · every word that is not an option is a part of the text, so `find Un chat` is `find \`Un chat\``
 * · `--context:<directory>` (or `-c:<directory>`; a title, an id or a path) names a directory to search in; it can be
 *   repeated for several. The value is after a colon (`--context:French`), a bare `-c French` is an error
 * · `--tags:food,people`: only the cards that have all of these tags (a plain list, no #); with a text too, both must fit
 * · `-f` the full table
 * Options are read only before the text starts, so a text may hold `-f` or `--context:x`
 */
export function parseFind(args: string[]): {
  text: string;
  directories: string[];
  tags: string[];
  full: boolean;
} {
  const directories: string[] = [];
  let tags: string[] | undefined;
  let full = false;
  let at = 0;
  for (; at < args.length; at++) {
    rejectEquals(args[at], ['--context', '-c', '--tags']);
    const option = readOption(args[at]);
    if (!option) break;
    if (option.flag === '--context' || option.flag === '-c') {
      if (option.value === undefined)
        throw new Error(`${FIND_USAGE} (${option.flag} needs a directory: ${option.flag}:French)`);
      directories.push(valueOf(option, FIND_USAGE));
    } else if (option.flag === '--tags') {
      if (tags !== undefined) throw new Error(`${FIND_USAGE} (--tags is given twice)`);
      tags = parseTagFilter(valueOf(option, FIND_USAGE));
    } else if (option.flag === '-f') {
      noValue(option, FIND_USAGE);
      full = true;
    } else break;
  }
  const text = args.slice(at).join(' ').trim();
  if (text === '' && (tags === undefined || tags.length === 0)) throw new Error(FIND_USAGE);
  return { text, directories, tags: tags ?? [], full };
}

export const find: TerminalCommand = {
  name: 'find',
  group: 'navigation',
  usage: 'find [--context:<directory>]... [-f] [--tags:<tag,tag>] [<text>]',
  description: 'find cards by the text of their sides',
  why:
    'Looks for the text in the sides of the cards, in the current directory and everything under it, ' +
    'and prints the cards of each directory as a table under its full path, every part with its icon.',
  examples: [
    'find Un chat  # the same as find `Un chat`: no quotes needed',
    'find --context:French Un chat  # only in the directories called French (-c:French does the same)',
    'find --context:aB3x Un chat  # only in the directory with this id',
    'find --context:French --context:Spanish chat  # in several directories',
    'find --context:/French/Verbs chat  # a path works too',
    'find --tags:food  # cards with the tag food (set by edit <id> tags:food)',
    'find --tags:food,street  # cards that have both tags',
    'find --tags:food chat  # cards with the tag food whose sides hold chat',
    'find -f --tags:food  # the full table: priority, max, coef, laps, fails, rew, best, tags, tip (see help ls)',
  ],
  notes: [
    'Cards only; the case of letters does not matter, a part of a side is enough',
    '--context: (-c:) takes a title, an id or a path, after a colon; a title is looked for in the whole database, so every directory with that title is searched',
    'Everything after the options is the text, spaces included',
    '--tags:a,b keeps the cards that have all the tags (a comma, no spaces, no #); with a text too the sides must hold it as well. The old find #food is a plain text now',
    'When nothing is found it says so: that is not an error',
  ],
  async run(args, ctx) {
    const { text, directories, tags, full } = parseFind(args);

    /** where to look: the current directory by default, else the named ones */
    const scopes: string[] = [];
    for (const name of directories) {
      if (name.includes('/')) {
        const path = await ctx.terminal.resolve(ctx.terminal.getPath(), name);
        scopes.push(path.at(-1)?.id ?? '/');
        continue;
      }
      const named = await ctx.core.dirsNamed(name);
      if (named.length === 0) throw new Error(`There is no directory "${name}" (see ls)`);
      scopes.push(...named.map((dir) => dir.id));
    }
    if (directories.length === 0) scopes.push(ctx.terminal.getCDI());

    const found = await ctx.core.search(text, scopes, tags);
    if (found.length === 0) {
      ctx.out('Nothing found');
      return;
    }

    /** the cards of one directory go under its full path, as a table of that directory */
    const lines: string[] = [];
    const now = Date.now();
    for (let at = 0; at < found.length; ) {
      const dir = found[at].dir;
      const group: Card[] = [];
      for (; at < found.length && found[at].dir.id === dir.id; at++) group.push(found[at].card as Card);
      /** every part of the path has its icon right before its title: /🌎 Languages/🇫🇷 French */
      if (lines.length > 0) lines.push('');
      lines.push(found[at - group.length].shown, ...cardTable(group, dir.fields, now, full, ctx.columns).slice(2));
    }
    lines.push('', `Found ${found.length} card${found.length === 1 ? '' : 's'}`);
    ctx.out(lines.join('\n'));
  },
  async complete(partial, ctx, before = []) {
    /** the options stand before the text: once the text began there is nothing to complete */
    const optionsOnly = before.every((word) => readOption(word) !== undefined);
    if (!optionsOnly) return [];
    /** after `--context:` comes a directory: a path, a title or an id */
    const context = /^(--context:|-c:)(.*)$/i.exec(partial);
    if (context) return (await pathNames(context[2], ctx)).map((name) => context[1] + name);
    if (partial.includes(':')) return [];
    return startingWith(['--context:', '-c:', '-f', '--tags:'], partial);
  },
};

export const show: TerminalCommand = {
  name: 'show',
  group: 'navigation',
  usage: 'show <card id>',
  description: 'show one card whole: every side in full, its role, the schedule',
  why:
    'A table cuts a long text with a dot dot dot. show prints one card as a block: every side whole, with the name of the side ' +
    'and its role ([answer] or [question only]), then when it comes back, its rest and its fields. Only reads.',
  examples: ['show Lzad  # the card with this id, from any directory'],
  notes: [
    'The id is the one ls shows; the card does not have to be in the current directory',
    'A side with line breaks keeps them; an empty side is shown as (empty)',
    'Directories are not shown: use ls d (an id of a directory is an error that says so)',
  ],
  async run(args, ctx) {
    if (args.length !== 1) throw new Error('Usage: show <card id> (see ids in ls)');
    const id = args[0];
    const card = await ctx.core.card(id);
    if (!card) {
      if (await ctx.core.dir(id))
        throw new Error(`${id} is a directory: show takes a card (ls d lists directories, ls shows a directory's cards)`);
      throw new Error(`There is no card with the id ${id}`);
    }
    const dir = await ctx.core.dir(card.owner);
    ctx.out(cardBlock(card, dir?.fields ?? [], await ctx.core.pathOf(card.owner, true), Date.now()).join('\n'));
  },
  async complete(partial, ctx, before = []) {
    /** one card id, from the current directory (any other id can be typed) */
    return before.length > 0 ? [] : startingWith(await cardNames(ctx), partial);
  },
};
