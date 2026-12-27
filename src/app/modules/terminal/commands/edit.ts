import { isIcon } from '../../core/models/title';
import { formatSpan, formatTime } from '../../repeat/schedule';
import { parseCardEdits, parseDirectoryEdits } from '../services/edits';
import { sidesWarning } from '../services/move';
import { parseSides } from '../services/sides';
import { CommandContext, TerminalCommand } from './command';
import { anyNames, cardNames, dirNames, pathNames, startingWith } from './targets';

export const mkdir: TerminalCommand = {
  name: 'mkdir',
  group: 'edit',
  usage: 'mkdir [icon] <title> [sides...]',
  description: 'create a directory, with an emoji icon if you give one',
  why:
    'A directory is a deck: it holds cards and other directories. The sides you name here ' +
    'are the sides every card in it has, for example Original and Translation. A directory ' +
    'that only holds other directories needs no sides. An emoji before the title is its icon.',
  examples: [
    'mkdir 🇩🇪 German Original Translation  # the icon 🇩🇪, the title German, two sides',
    'mkdir German Original Translation  # no icon (the first word is not an emoji), two sides',
    'mkdir German  # no icon and no sides',
    'mkdir 🌎 `My French` Original Translation  # backticks for a title with spaces',
    'mkdir Languages  # no sides: a place for other directories',
  ],
  notes: [
    'The directory is created in the current one (see pwd); use cd to choose where',
    'The first word is the icon only when it is exactly one emoji (a flag, a picture); otherwise it is the title and the directory has no icon (give one later with edit <title> icon:🌎)',
    'That is why a title can not be one character and can not hold an emoji or special characters: only letters, digits, spaces (in backticks), - and _ are allowed, and no / . or ..',
    'A title must be unique within its directory',
  ],
  async run(args, ctx) {
    const icon = args[0] !== undefined && isIcon(args[0]) ? args[0] : '';
    const [title, ...sides] = icon ? args.slice(1) : args;
    if (!title) throw new Error('Usage: mkdir [icon] <title> [sides...]  (mkdir 🇩🇪 German Original Translation)');
    const id = await ctx.core.mkdir(ctx.terminal.getCDI(), icon, title, sides);
    ctx.chips([
      { text: '📁 directory added', kind: 'ok' },
      { text: `🏷 ${id}`, kind: 'ok' },
    ]);
  },
};

export const touch: TerminalCommand = {
  name: 'touch',
  group: 'edit',
  usage: 'touch <sides...>',
  description: 'create a card',
  why:
    'A card is one thing to learn. Its sides are the values, for example a word and ' +
    'its translation. touch puts a new card in the current directory.',
  examples: [
    'touch chat cat  # two sides',
    'touch `Un chat` `A cat`  # backticks for sides with spaces',
    'touch ?`Un chat` `A cat`  # ? before a side: it is only shown, never typed in',
    'touch ??why because  # ?? is one ordinary ?, the side is ?why',
    'touch say "hi"  # a double quote is an ordinary character',
    'touch bonjour /bɔ̃ʒuʁ/ hello  # three sides, for a directory with three',
  ],
  notes: [
    'Give as many sides as the directory has (ls shows them in [brackets])',
    'Not allowed in the root (/): cd into a directory first',
    'A ? before a side makes it question only: study shows it as the question and never asks you to type it, so use it for pictures, sounds, long texts or a text with a gap to fill',
    'A card needs at least one side without ?, that one is the answer',
    'A side that is just ? is an ordinary side; to start a side with ? write ??',
  ],
  async run(args, ctx) {
    if (args.length === 0) throw new Error('Usage: touch <sides...>');
    const owner = ctx.terminal.getCDI();
    if (owner === '/')
      throw new Error('Cards can not be created in root (/): cd into a directory first');
    const { sides, questionOnly } = parseSides(args);
    const id = await ctx.core.touch(sides, owner, questionOnly);
    ctx.chips([
      { text: '🗃 card added', kind: 'ok' },
      { text: `🏷 ${id}`, kind: 'ok' },
    ]);
  },
};

export const edit: TerminalCommand = {
  name: 'edit',
  group: 'edit',
  usage: 'edit <id or title> <N:value | N:? | N:! | icon:X | name:X ...>',
  description: 'change a card, or the sides, icon and name of a directory',
  why:
    'Fixes a card or a directory without removing it and typing it again. A side is named by its ' +
    'place, counted from 1: 1 is the first side, 2 the second, and so on. The id of a card changes ' +
    'its values; the id of a directory changes the names of its sides and can add or take out a side ' +
    'in the directory and in all its cards at once.',
  examples: [
    'edit Lzad 1:chien  # card: the first side becomes chien',
    'edit Lzad 2:`A dog`  # backticks for a value with spaces',
    'edit Lzad 1:chien 2:dog  # several sides at once',
    'edit Lzad 3:  # nothing after the colon: the side becomes empty',
    'edit Lzad 2:?  # card: side 2 becomes question only (shown, never asked for), its value stays',
    'edit Lzad 2:!  # card: side 2 becomes a side to answer again, its value stays',
    'edit Lzad 2:?dog  # card: the value dog, and side 2 is question only',
    'edit Lzad 2:!dog  # card: the value dog, and side 2 is a side to answer',
    'edit Lzad 2:??dog  # card: the value is ?dog (?? is one literal ?), a side to answer',
    'edit Lzad 2:!!dog  # card: the value is !dog, a side to answer',
    'edit Lzad 2:? 3:!answer max:7d  # several sides and fields in one command',
    'edit Lzad 2:10:30  # only the first colon counts, the value is 10:30',
    'edit Lzad next:now  # the card may be repeated at once',
    'edit Lzad next:-1m  # next becomes one minute before now (the card is due)',
    'edit Lzad next:1h  # next becomes one hour after now',
    'edit Lzad prev:now  # the last repeat was just now',
    'edit Lzad prev:-2h next:now  # the times and the sides can go together',
    'edit aB3x 1:Name 2:Phone  # directory: rename its sides, the cards do not change',
    'edit aB3x 3:Email  # directory: add a third side, every card gets an empty one',
    'edit aB3x 3:empty  # take side 3 out, only if no card has a value in it',
    'edit aB3x 3:drop  # take side 3 out with its values in all cards (asks to confirm)',
    'edit French icon:🇨🇵  # directory by its title: give it an icon',
    'edit French icon:  # nothing after the colon: no icon',
    'edit French name:`My French`  # rename the directory itself, the id stays',
    'edit French name:Francais icon:🇫🇷 1:Mot  # all together, in one step',
    'edit Lzad max:1d  # card: its rest never grows past a day (30m, 2h, 01:00:00; max: removes it)',
    'edit Lzad coef:1.5  # card: its own growth instead of 2 (coef:default goes back)',
    'edit Lzad tip:`der Hund, masculine`  # card: the text /tip shows (tip: removes it)',
    'edit Lzad suspended:yes  # card: put aside, out of ask and queue (suspended:no takes it back; a leech is put aside by itself)',
    'edit Lzad tags:food,street  # card: these tags exactly (a comma between, no #)',
    'edit Lzad tags:-food,-street  # card: take these tags out (the minus means take out)',
    'edit Lzad tags:  # card: clear all the tags',
    'edit German priority:30  # directory: studied before the ones with a smaller priority',
    'edit Lzad priority:50  # card: its own priority, over the one of its directory',
    'edit German priority:  # nothing after the colon (or default): inherit again',
  ],
  notes: [
    'A directory is named by its title or its id, a card by its id; ls shows them (ls c for cards, ls d for directories); Tab completes them',
    'Numbers are the sides (of a card: its values; of a directory: their names); icon: and name: are the directory itself and are not for cards; next: and prev: are for cards only',
    'Directory: icon: sets the icon, nothing after the colon takes it away; name: sets the title, which must be unique in its directory and can not contain /',
    'priority: is for cards and directories: a whole number, the bigger the earlier it is asked (like a z-index), 0 when nothing is set anywhere; a card or directory without one takes the priority of the directory above; priority: or priority:default removes it',
    'Card meta: max: is the longest rest (the next rest is cut to it after a right answer), coef: is the growth of the rest (above 0; with /tip it is a quarter less, never below 1), tip: is the text of /tip, tags: is a list with a comma (tags:food,street sets exactly these, tags:-food,-street takes them out, tags: clears; no #, no +), found by find --tags:food and ls --tags:food; they live on the card, not in a side',
    'Card: only the sides you name change; the id and the schedule stay, and so do the roles of the sides you do not name',
    'Card, the first character after N: is the role of the side: ? question only (shown, never asked for), ! a side to answer. Alone (2:? and 2:!) it changes the role and keeps the value; before a text (2:?dog, 2:!dog) it sets the value too',
    'Card: ?? and !! at the start are one literal ? and one literal !, the value is ?dog or !dog and the side is a side to answer. A lone ? is a mark here, not a value (touch is different): the value ? is written 2:??',
    'Card: a plain value (2:dog) puts the value and makes the side a side to answer: an ordinary edit takes question only off; to change the text and keep question only write 2:?dog. 2: empties the side, also a side to answer',
    'Card: at least one side must stay a side to answer: Every side is question only is an error and nothing is changed',
    'Card: next: and prev: set when it may be repeated and when it was repeated last: now, 1m, -1m, +2h, 1d; the time is counted from now, not from the old value; s, m, h, d are seconds, minutes, hours, days',
    'Card: it has as many sides as its directory, edit does not add or remove them (edit the directory)',
    'Directory: a name at a place that exists renames the side, the cards go by place and are not touched',
    'Directory: a name at the place right after the last side adds it; places can not be skipped',
    'Directory: N:empty takes the side out only if no card has a value in it; otherwise it keeps the side and says how many cards have one',
    'Directory: N:drop takes the side out and erases its values in every card; you have to type drop to confirm',
    'Directory: the first two sides can not be removed: a card has at least two',
    'Directory: when sides are taken out the later ones move up, with their values and their question only marks',
    'Everything is checked first: if one change is wrong, nothing is changed; cards and directory are written together',
    'There is no undo: the old values are printed so they can be put back; export first if in doubt',
  ],
  async run(args, ctx) {
    const [what, ...words] = args;
    if (!what || words.length === 0)
      throw new Error('Usage: edit <id or title> <N:value | icon:X | name:X ...> (see ids in ls)');

    /** a directory is named by its title or id; a title in this directory wins, as in cd */
    const here = ctx.terminal.getCDI();
    const titled = (await ctx.core.lsdir(here, 0)).find((dir) => dir.title === what);
    const kind = titled ? 'dir' : await ctx.core.whatIs(what, here);
    if (kind === undefined)
      throw new Error(`There is no card or directory "${what}" here (see ls; a card is named by its id)`);
    const id = titled?.id ?? what;

    if (kind === 'card') {
      const { sides, times, priority, meta } = parseCardEdits(words);
      const now = Date.now();
      const lines: string[] = [];

      /** the sides first: if one is wrong nothing is written, not even the times */
      let changed = 0;
      if (sides.length > 0) {
        const { before, after } = await ctx.core.editCard(id, sides);
        /** a role is told when it changed; the text only when it changed. `[question only]` / `[answer]` */
        const role = (state: typeof before, place: number) => (state.questionOnly.includes(place) ? '[question only]' : '[answer]');
        for (const [index, value] of after.contents.entries()) {
          const place = index + 1;
          const textChanged = value !== before.contents[index];
          const roleChanged = before.questionOnly.includes(place) !== after.questionOnly.includes(place);
          if (!textChanged && !roleChanged) continue;
          changed++;
          const was = show(before.contents[index]);
          if (!roleChanged) lines.push(`  side ${place}: ${was} -> ${show(value)}`);
          else if (!textChanged) lines.push(`  side ${place}: ${show(value)} ${role(before, place)} -> ${role(after, place)}`);
          else lines.push(`  side ${place}: ${was} ${role(before, place)} -> ${show(value)} ${role(after, place)}`);
        }
      }

      if (times.next !== undefined || times.prev !== undefined) {
        const was = (await ctx.core.card(id))!;
        const card = await ctx.core.reschedule(id, {
          next: times.next === undefined ? undefined : now + times.next,
          prev: times.prev === undefined ? undefined : now + times.prev,
        });
        if (times.next !== undefined)
          lines.push(`  next: ${formatTime(was.next)} -> ${formatTime(card.next)}`);
        if (times.prev !== undefined)
          lines.push(`  prev: ${formatTime(was.prev)} -> ${formatTime(card.prev)}`);
        changed++;
      }

      if (meta !== undefined) {
        const { before, after } = await ctx.core.editCardMeta(id, meta);
        const shownSpan = (value: number | undefined) => (value === undefined ? 'none' : formatSpan(value));
        const shownText = (value: string | undefined) => (value === undefined ? 'none' : show(value));
        const shownTags = (value: string[] | undefined) => (value?.length ? value.join(',') : 'none');
        const note = (name: string, was: string, now: string) => {
          if (was === now) return;
          lines.push(`  ${name}: ${was} -> ${now}`);
          changed++;
        };
        if (meta.maxInterval !== undefined) note('max', shownSpan(before.maxInterval), shownSpan(after.maxInterval));
        if (meta.coef !== undefined) note('coef', String(before.coef ?? 'default'), String(after.coef ?? 'default'));
        if (meta.tip !== undefined) note('tip', shownText(before.tip), shownText(after.tip));
        if (meta.tags !== undefined) note('tags', shownTags(before.tags), shownTags(after.tags));
        if (meta.suspended !== undefined)
          note('suspended', before.suspended ? 'yes' : 'no', after.suspended ? 'yes' : 'no');
      }

      if (priority !== undefined) {
        const was = await ctx.core.setCardPriority(id, priority);
        const shownWas = was === undefined ? 'inherited' : String(was);
        const shownNow = priority === null ? 'inherited' : String(priority);
        if (shownWas !== shownNow) {
          lines.push(`  priority: ${shownWas} -> ${shownNow}`);
          changed++;
        }
      }

      ctx.out(
        [
          `Edited card ${id}`,
          ...(changed > 0 ? lines : ['  nothing differs: the values and the roles were the same']),
        ].join('\n')
      );
      return;
    }

    /** a directory: look first, ask if values are going to be erased, then do it */
    const { sides: edits, meta } = parseDirectoryEdits(words);
    const plan = await ctx.core.planDirectory(id, edits);
    const erasing = plan.removed.filter((side) => side.mode === 'drop');
    if (erasing.length > 0) {
      const lost = erasing.map(
        (side) =>
          `side ${side.position} (${side.name}): ${side.withData} of ${plan.cards} ` +
          `card${plan.cards === 1 ? '' : 's'} ${side.withData === 1 ? 'has' : 'have'} a value`
      );
      const agreed = await ctx.confirm({
        notes: [
          'This takes out the side from the directory and erases it from all its cards, for good:',
          ...lost,
        ],
        word: 'drop',
      });
      if (!agreed) {
        ctx.out('Cancelled: nothing was changed');
        return;
      }
    }

    const before = await ctx.core.dir(id);
    const done = await ctx.core.editDirectory(id, edits, meta);
    const shownPriority = (value: number | null | undefined) =>
      value === undefined || value === null ? 'inherited' : String(value);
    const report = [
      ...(meta.priority !== undefined && (meta.priority ?? undefined) !== before?.priority
        ? [`  priority: ${shownPriority(before?.priority)} -> ${shownPriority(meta.priority)}`]
        : []),
      ...(meta.name !== undefined && meta.name !== before?.title
        ? [`  name: ${show(before?.title ?? '')} -> ${show(meta.name)}`]
        : []),
      ...(meta.icon !== undefined && meta.icon !== before?.icon
        ? [`  icon: ${show(before?.icon ?? '')} -> ${show(meta.icon)}`]
        : []),
      ...done.renamed.map((side) => `  side ${side.position}: ${show(side.from)} -> ${show(side.to)}`),
      ...done.added.map(
        (side) =>
          `  side ${side.position} added: ${show(side.name)} ` +
          `(${done.cards} card${done.cards === 1 ? '' : 's'} got an empty value)`
      ),
      ...done.removed.map((side) =>
        side.mode === 'empty'
          ? `  ✓ Clear: side ${side.position} (${side.name}) is taken out, no card had a value in it`
          : `  side ${side.position} (${side.name}) is taken out; ` +
            `${side.withData} card${side.withData === 1 ? '' : 's'} lost a value`
      ),
    ];
    ctx.out(
      [
        `Edited directory ${id}: [${done.fields.join(', ')}]`,
        ...(report.length > 0 ? report : ['  nothing differs: the values were the same']),
      ].join('\n')
    );
  },
  async complete(partial, ctx, before = []) {
    /** only the first word is a target (a card id, a directory title or id): after it come N:value words */
    if (before.length > 0 || /^\d+:/.test(partial)) return [];
    return startingWith(await anyNames(ctx), partial);
  },
};

/** a value in the report: in backticks, so an empty one and one with spaces are visible */
const show = (value: string) => '`' + value + '`';

/**
 * The flags of `rm` that make it remove a directory, like `rmdir`: -rf, -fr and -r
 * (there is no confirmation to skip, so -f changes nothing; it is accepted for the habit)
 */
const DIR_FLAGS = ['-rf', '-fr', '-r'];

/**
 * Remove a directory with everything inside, the one way for `rmdir` and `rm -rf`:
 * a title in the current directory wins, otherwise the word is an id
 * @throws Error if there is no such directory
 */
async function removeDirectory(what: string, ctx: CommandContext): Promise<void> {
  const titled = (await ctx.core.lsdir(ctx.terminal.getCDI(), 0)).find((dir) => dir.title === what);
  const id = titled?.id ?? what;
  const removed = await ctx.core.removeDir(id);
  if (removed.dirs === 0) throw new Error(`There is no directory "${what}" here (see ls)`);
  /** we may have just removed the directory we are standing in */
  await ctx.terminal.revalidate();

  /** the directory itself is not "inner": only what was inside it is counted */
  const inner = removed.dirs - 1;
  ctx.out(
    `Removed directory ${what} with ${inner} inner director${inner === 1 ? 'y' : 'ies'} ` +
      `and ${removed.cards} card${removed.cards === 1 ? '' : 's'}`
  );
}

export const rm: TerminalCommand = {
  name: 'rm',
  group: 'edit',
  usage: 'rm <id> | rm -rf <title or id>',
  description: 'remove a card, or with -rf a directory',
  why:
    'Gets rid of one card you do not need. With -rf (also -fr, -r) it removes a directory with everything ' +
    'inside, exactly as rmdir does.',
  examples: [
    'rm Lzad  # the id is shown by ls c',
    'rm -rf French  # a directory by title, the same as rmdir French',
    'rm -rf aB3x  # a directory by id, as shown by ls',
  ],
  notes: [
    'Without a flag: cards only, by id, from any directory (the card does not have to lie in the one you are in); give the id of a directory and rm refuses, pointing you to rmdir and rm -rf',
    'With -rf, -fr or -r: exactly one argument, the title or the id of a directory; it works as rmdir (a title in the current directory wins, the same message, the same errors)',
    'A flag never removes a card: rm -rf with the id of a card says there is no such directory',
    'Tab completes the id of a card in the current directory (any other id can be typed); after -rf it completes the titles and ids of directories',
    'There is no confirmation and no undo: export first if in doubt',
  ],
  async run(args, ctx) {
    if (args[0] !== undefined && args[0].startsWith('-')) {
      if (!DIR_FLAGS.includes(args[0])) throw new Error(`Unknown option "${args[0]}": use rm -rf <title or id>`);
      if (args.length !== 2) throw new Error('Usage: rm -rf <title or id> (see ls)');
      await removeDirectory(args[1], ctx);
      return;
    }
    if (args.length !== 1) throw new Error('Usage: rm <id> (see ids in ls) | rm -rf <title or id>');
    const id = args[0];
    /** a card is removed by its id from wherever you are: the directory you stand in does not matter */
    if ((await ctx.core.removeCard(id)) === 0)
      throw new Error(
        `There is no card with the id ${id} (directories are removed with rmdir or rm -rf)`
      );
    ctx.out(`Removed card ${id}`);
  },
  async complete(partial, ctx, before = []) {
    /** after the flag the word is a directory, otherwise a card */
    if (before.length === 1 && DIR_FLAGS.includes(before[0])) return startingWith(await dirNames(ctx), partial);
    if (before.length > 0) return [];
    if (partial.startsWith('-')) return startingWith(DIR_FLAGS, partial);
    return startingWith(await cardNames(ctx), partial);
  },
};

export const rmdir: TerminalCommand = {
  name: 'rmdir',
  group: 'edit',
  usage: 'rmdir <title or id>',
  description: 'remove a directory with everything inside',
  why:
    'Gets rid of a directory you do not need, together with all its cards and sub-directories. ' +
    'rm -rf <title or id> does the same.',
  examples: [
    'rmdir French  # by title, in the current directory',
    'rmdir `My French`  # backticks for a title with spaces',
    'rmdir aB3x  # by id, as shown by ls',
  ],
  notes: [
    'A title in the current directory wins; otherwise the argument is taken as an id',
    'Tab completes the titles and ids of directories in the current directory',
    'Removes everything inside too, at any depth, in one go',
    'Says how many inner directories and cards went with it, for example: Removed directory aB3x with 3 inner directories and 46 cards',
    'rm -rf <title or id> is the same command under another name (-fr and -r work too)',
    'There is no confirmation and no undo: export first if in doubt',
  ],
  async run(args, ctx) {
    const what = args.at(0);
    if (!what || args.length !== 1) throw new Error('Usage: rmdir <title or id> (see ls)');
    await removeDirectory(what, ctx);
  },
  async complete(partial, ctx, before = []) {
    if (before.length > 0) return [];
    return startingWith(await dirNames(ctx), partial);
  },
};

export const mv: TerminalCommand = {
  name: 'mv',
  group: 'edit',
  usage: 'mv <card or directory> <directory>',
  description: 'move a card or a directory into another directory',
  why:
    'Puts a card or a whole directory (with everything inside it) in another place without ' +
    'typing it again. The ids do not change, so nothing that points at them breaks. ' +
    'One thing at a time: the first word is what moves, the second is where to.',
  examples: [
    'mv French Languages  # the directory French goes into Languages',
    'mv aB3x Languages  # the same, by the id that ls shows',
    'mv Lzad French/Verbs  # a card (by id) goes into French/Verbs',
    'mv Lzad kT9p  # the target can be the id of a directory too, wherever it is',
    'mv French /  # a directory goes to the root',
    'mv Verbs ..  # one level up',
  ],
  notes: [
    'What moves: a directory by its title or id, as ls shows them in the current directory; a card by its id',
    'Where to: a path, as in cd (a name, .., /, French/Verbs, /French), or the id of a directory',
    'A card can not go to the root (/): cards live in directories',
    'A directory can not go into itself or into a directory inside it',
    'A directory can not go where there is a directory with the same title',
    'A card is moved even if its sides do not match the sides of the directory, but you get a warning',
    'A directory is moved with its cards and sub-directories; nothing inside it changes',
    'Tab knows the two words: the first completes cards (ids) and directories (titles, ids) of the current directory, the second completes only directories (a path, a title or an id)',
  ],
  async run(args, ctx) {
    if (args.length !== 2) throw new Error('Usage: mv <card or directory> <directory> (see ids in ls)');
    const [what, where] = args;
    const here = ctx.terminal.getCDI();

    /** a directory is named by its title or id; a title in this directory wins, as in cd */
    const titled = (await ctx.core.lsdir(here, 0)).find((dir) => dir.title === what);
    const kind = titled ? 'dir' : await ctx.core.whatIs(what, here);
    if (kind === undefined)
      throw new Error(`There is no card or directory "${what}" here (see ls; a card is named by its id)`);
    const id = titled?.id ?? what;

    const to = await targetOf(where, ctx);
    if (kind === 'dir') {
      await ctx.core.moveDir(id, to);
      /** the directory we stand in may have moved, and the path we hold is the old one */
      await ctx.terminal.revalidate();
      ctx.out(`Moved directory ${what} to ${await ctx.core.pathOf(to)}`);
      return;
    }

    const { target, sides } = await ctx.core.moveCard(id, to);
    ctx.out(`Moved card ${id} to ${await ctx.core.pathOf(to)}`);

    const warning = sidesWarning(sides, target.title, target.fields);
    if (warning) ctx.out(warning);
  },
  async complete(partial, ctx, before = []) {
    /** the first word is what moves (a card or a directory of here), the second is where to (a directory) */
    if (before.length === 0) return startingWith(await anyNames(ctx), partial);
    if (before.length === 1) return await pathNames(partial, ctx);
    return [];
  },
};

/**
 * Where a directory or a card is going: a path as in cd, or the id of a directory anywhere
 * @returns the id of the directory, '/' for the root
 */
async function targetOf(where: string, ctx: CommandContext): Promise<string> {
  try {
    const path = await ctx.terminal.resolve(ctx.terminal.getPath(), where);
    return path.at(-1)?.id ?? '/';
  } catch (error) {
    if (!where.includes('/') && (await ctx.core.dir(where)) !== undefined) return where;
    throw error;
  }
}
