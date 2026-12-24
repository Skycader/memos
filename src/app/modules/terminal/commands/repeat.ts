import { Card, Directory } from '../../database/services/db';
import {
  ageOf,
  DEFAULT_POSTPONE,
  formatSpan,
  mask,
  matches,
  needOf,
  nullify,
  parseSpan,
  planRound,
  postpone,
  same,
  similarity,
  succeed,
} from '../../repeat/schedule';
import { CardView, Chip, CommandContext, TerminalCommand } from './command';
import { cd } from './navigation';
import { LEECH_TAG } from '../../repeat/meta';
import { dueOrder, parseQueue, queueTable } from '../../repeat/queue';
import { percent, periods } from '../../repeat/stats';
import { renderTable } from '../services/table';

/** how a card is asked: `type` the answer is typed, `flip` the user looks at it and says if they knew */
type Mode = 'type' | 'flip';

/** the commands of the mode, `/help` first; Tab completes them */
const MODE_COMMANDS = ['/help', '/postpone', '/nullify', '/same', '/tip', '/exit'];
const FLIP_COMMANDS = ['/help', '/show', '/know', '/forgot', '/postpone', '/nullify', '/tip', '/exit'];

/** what the user can type to leave the mode, with or without the slash */
const LEAVE = ['exit', 'done', '/exit', '/done'];

const FLIP_HELP = [
  'Think of the answer, then look at it. Commands of the mode:',
  '  /show             show the answer',
  '  /know             I knew it: a right answer (after /show)',
  '  /forgot           I did not know it: a wrong answer, the card stays and is shown again',
  '  /postpone [time]  move the next repeat later (10m, or 30m, 2h, 1d)',
  '  /nullify          start the card over, due at once',
  '  /tip              the tip of the card, or the answer with letters hidden',
  '  /help             this list',
  '  /exit             leave (exit, done and Esc too)',
].join('\n');

const MODE_HELP = [
  'Type the answer and press Enter. Commands of the mode:',
  '  /postpone [time]  move the next repeat later (10m, or 30m, 2h, 1d)',
  '  /nullify          start the card over, due at once',
  '  /same             a right answer, the rest is not made longer',
  '  /tip              the tip of the card, or the answer with letters hidden',
  '  /help             this list',
  '  /exit             leave (exit, done and Esc too)',
].join('\n');

/**
 * What the screen shows of a card: the sides that are shown, the field to type, the directory,
 * and the numbers (need, age)
 */
function viewOf(
  card: Card,
  dir: Directory,
  round: { answer: number; shown: number[] },
  now: number,
  mode: Mode = 'type'
): CardView {
  const name = (index: number) => dir.fields[index] ?? `Side ${index + 1}`;
  const need = needOf(card, now);
  return {
    shown: round.shown.map((index) => ({ name: name(index), value: card.contents[index] })),
    want: name(round.answer),
    answer: card.contents[round.answer],
    dir: `${dir.icon} ${dir.title}`.trim(),
    rank: '',
    need: `${Math.round(need * 100)}%`,
    age: formatSpan(ageOf(card, now)),
    late: need >= 1,
    commands: mode === 'flip' ? FLIP_COMMANDS : MODE_COMMANDS,
  };
}

/**
 * The cards due now under a directory: the higher priority first, then the most needed.
 * The priorities are inherited from the whole tree, also from the directories above `owner`
 */
async function dueCards(ctx: CommandContext, owner: string, now: number) {
  const all = await ctx.core.cardsUnder(owner);
  const priorities = await ctx.core.priorities();
  const due = dueOrder(all.map(({ card, dir }) => ({ card, dir })), now, priorities);
  const soon = all.filter(({ card }) => card.next > now).map(({ card }) => card.next);
  const aside = all.filter(({ card }) => card.spec.suspended).length;
  return { total: all.length, due, nextAt: soon.length ? Math.min(...soon) : undefined, priorities, aside };
}

/** how a round of one card went */
interface Outcome {
  /** the user left the mode */
  leave: boolean;
  result?: 'right' | 'moved';
  /** wrong answers given to the card on the way */
  misses: number;
}

/**
 * Show one card until it is answered, moved or the user leaves. Everything that happens to the
 * card is written to the review log (`how` says how it was asked)
 */
async function askOne(
  ctx: CommandContext,
  first: Card,
  dir: Directory,
  round: { answer: number; shown: number[] },
  mode: Mode = 'type'
): Promise<Outcome> {
  let card = first;
  let tip = false;
  let misses = 0;
  /** flip: the answer was looked at, now the user says if they knew it */
  let seen = false;

  for (;;) {
    const at = Date.now();
    const line = (await ctx.prompt(viewOf(card, dir, round, at, mode))).trim();
    if (line === '') continue;
    if (LEAVE.includes(line.toLowerCase())) return { leave: true, misses };
    const how = { tip, mode, at };

    try {
      if (!line.startsWith('/')) {
        if (mode === 'flip') {
          ctx.err('Flip mode: look at the answer with /show, then say /know or /forgot (type /help)');
          continue;
        }
        const answer = card.contents[round.answer];
        if (matches(line, answer)) {
          card = await ctx.core.record(card.id, 'right', succeed(at, card, tip), { ...how, kind: 'right' });
          ctx.chips([
            { text: 'success', kind: 'ok', icon: 'check' },
            { text: formatSpan(card.next - at), kind: 'time' },
          ]);
          return { leave: false, result: 'right', misses };
        }
        /** only said: the schedule stays, the card stays, and the right answer is not shown */
        misses++;
        await ctx.core.logReview(card.id, 'wrong', how);
        ctx.chips([
          { text: 'wrong', kind: 'err', icon: 'cross' },
          { text: `${Math.round(similarity(line, answer) * 100)}% of the right answer`, kind: 'plain' },
        ]);
        continue;
      }

      const [command, ...rest] = line.split(/\s+/);
      const name = command.toLowerCase();
      if (name === '/help') {
        ctx.out(mode === 'flip' ? FLIP_HELP : MODE_HELP);
      } else if (name === '/show' && mode === 'flip') {
        ctx.out(`Answer: ${card.contents[round.answer]}`);
        seen = true;
      } else if ((name === '/know' || name === '/forgot') && mode === 'flip') {
        if (!seen) {
          ctx.err('Look at the answer first: /show');
          continue;
        }
        if (name === '/know') {
          card = await ctx.core.record(card.id, 'right', succeed(at, card, tip), { ...how, kind: 'right' });
          ctx.chips([
            { text: 'success', kind: 'ok', icon: 'check' },
            { text: formatSpan(card.next - at), kind: 'time' },
          ]);
          return { leave: false, result: 'right', misses };
        }
        /** the same as a wrong answer typed: counted and logged, the schedule stays, the card comes again */
        misses++;
        await ctx.core.logReview(card.id, 'wrong', how);
        ctx.chips([{ text: 'forgot', kind: 'err', icon: 'cross' }]);
        seen = false;
        tip = false;
      } else if (name === '/tip') {
        /** the tip of the card, if it has one; else the answer with its letters hidden */
        ctx.out(`Tip: ${card.spec.tip ?? mask(card.contents[round.answer])}`);
        tip = true;
      } else if (name === '/postpone') {
        const span = rest.length ? parseSpan(rest.join('')) : DEFAULT_POSTPONE;
        card = await ctx.core.reschedule(card.id, postpone(card, span));
        await ctx.core.logReview(card.id, 'postpone', how);
        ctx.chips([
          { text: 'moved', kind: 'warn', icon: 'move' },
          { text: formatSpan(card.next - at), kind: 'time' },
        ]);
        return { leave: false, result: 'moved', misses };
      } else if (name === '/nullify') {
        /** the rest is lost down to zero: that is a fail */
        card = await ctx.core.record(card.id, 'fail', nullify(at), { ...how, kind: 'fail' });
        ctx.out('Started over: the card is due at once');
        if (card.spec.suspended)
          ctx.chips([
            { text: 'leech', kind: 'warn', icon: 'move' },
            { text: 'put aside after many fails: rewrite it, remove it, or edit <id> suspended:no', kind: 'plain' },
          ]);
        return { leave: false, result: 'moved', misses };
      } else if (name === '/same' && mode === 'type') {
        card = await ctx.core.record(card.id, 'right', same(at, card), { ...how, kind: 'same' });
        ctx.chips([
          { text: 'success', kind: 'ok', icon: 'check' },
          { text: formatSpan(card.next - at), kind: 'time' },
        ]);
        return { leave: false, result: 'moved', misses };
      } else {
        ctx.err(`No such command of the mode: ${command} (type /help)`);
      }
    } catch (e: any) {
      ctx.err(e?.message ?? 'Unexpected error');
    }
  }
}

export const queue: TerminalCommand = {
  name: 'queue',
  aliases: ['que'],
  group: 'repeat',
  usage: 'queue [full|N] [path]',
  description: 'show how many cards are due now',
  why:
    'Answers "how many are waiting?" without entering the repetition mode. Counts the cards ' +
    'under the path (the current directory by default) the way ask does, and only reads: nothing is changed.',
  examples: [
    'queue  # due now, the total, and when the next card comes if none is due',
    'que full  # a table of the first 10 due cards (f works too)',
    'que 20  # the first 20 due cards',
    'que 20 French  # the same, only under French',
  ],
  notes: [
    'The order is the one of ask: the most needed first, equal need by id',
    'Columns: id, question (the side ask would show), need (as in ask), wait (dd:hh:mm since the card became due)',
    'An empty queue is not an error',
  ],
  async run(args, ctx) {
    const { limit, path } = parseQueue(args);
    const here = ctx.terminal.getPath();
    const target = path !== undefined ? await ctx.terminal.resolve(here, path) : here;
    const owner = target.at(-1)?.id ?? '/';
    const now = Date.now();
    const { total, due, nextAt, priorities, aside } = await dueCards(ctx, owner, now);

    const chips: Chip[] = [
      { text: `due: ${due.length}`, kind: due.length > 0 ? 'warn' : 'dim' },
      { text: `total: ${total}`, kind: 'plain' },
    ];
    if (due.length === 0 && nextAt !== undefined) {
      chips.push({ text: `next in ${formatSpan(nextAt - now)}`, kind: 'time' });
    }
    ctx.chips(chips);

    if (limit > 0 && due.length > 0) ctx.out(queueTable(due, limit, now, priorities));
    if (aside > 0) ctx.out(`${aside} card${aside === 1 ? ' is' : 's are'} put aside (suspended), see ls full`);
  },
  async complete(partial, ctx) {
    const words = ['full'].filter((name) => name.startsWith(partial));
    return [...words, ...(await (cd.complete as NonNullable<typeof cd.complete>)(partial, ctx))];
  },
};

export const nullifyCommand: TerminalCommand = {
  name: 'nullify',
  aliases: ['null'],
  group: 'repeat',
  usage: 'nullify <card id | directory>',
  description: 'start a card or all the cards of a directory over, due at once',
  why:
    'Resets the schedule of a card (or of every card under a directory) as if it was made just now: ' +
    'it is due at once. The same as /nullify inside ask, but from the terminal, for example to test a directory.',
  examples: [
    'null Lzad  # one card, by the id that ls shows: no questions asked',
    'nullify French  # every card of French and below it (asks to type confirm)',
    'null aB3x  # a directory by its id',
  ],
  notes: [
    'A directory is named by its title or id, a card by its id; a title in the current directory wins, as in edit',
    'A card is reset at once, without confirmation',
    'A directory asks you to type confirm; anything else (or Esc) changes nothing',
    'A directory is reset in one transaction: all its cards or none, cards outside it are not touched',
    'Only the schedule changes: the sides stay',
  ],
  async run(args, ctx) {
    const what = args.at(0);
    if (!what || args.length !== 1) throw new Error('Usage: nullify <card id | directory> (see ids in ls)');

    const here = ctx.terminal.getCDI();
    const titled = (await ctx.core.lsdir(here, 0)).find((dir) => dir.title === what);
    const kind = titled ? 'dir' : await ctx.core.whatIs(what, here);
    if (kind === undefined)
      throw new Error(`There is no card or directory "${what}" here (see ls; a card is named by its id)`);
    const id = titled?.id ?? what;
    const now = Date.now();

    if (kind === 'card') {
      await ctx.core.reschedule(id, nullify(now));
      ctx.out(`Nullified card ${id}`);
      return;
    }

    const cards = (await ctx.core.cardsUnder(id)).map(({ card }) => card.id);
    if (cards.length === 0) {
      ctx.out(`Nothing to nullify: no cards under ${what}`);
      return;
    }
    const agreed = await ctx.confirm({
      notes: [
        `This starts over ${cards.length} card${cards.length === 1 ? '' : 's'} under ${what} ` +
          'and makes them all due now; the old schedule is lost:',
        `${await ctx.core.pathOf(id)}`,
      ],
      word: 'confirm',
    });
    if (!agreed) {
      ctx.out('Cancelled: nothing was changed');
      return;
    }
    const done = await ctx.core.rescheduleMany(cards, nullify(now));
    ctx.out(`Nullified ${done} card${done === 1 ? '' : 's'} under ${what}`);
  },
  async complete(partial, ctx) {
    const here = ctx.terminal.getCDI();
    const dirs = await ctx.core.lsdir(here, 0);
    const names = [...(await ctx.core.cardIds(here)), ...dirs.map((dir) => dir.id), ...dirs.map((dir) => dir.title)];
    return names.filter((name) => name.startsWith(partial));
  },
};

export const ask: TerminalCommand = {
  name: 'ask',
  group: 'repeat',
  usage: 'ask [flip] [path]',
  description: 'repeat the cards that are due, one by one',
  why:
    'Enters the repetition mode: shows a card that is due, you type the answer, and the card ' +
    'comes back later, the later the more you know it. The cards under the path are asked ' +
    '(the current directory by default), the most overdue first, each once.',
  examples: [
    'ask  # the cards of this directory and of the ones below it',
    'ask French  # only the cards of French',
    'ask flip  # look at the card, think, /show the answer and say /know or /forgot',
    'ask flip French  # the same, only the cards of French',
    '/postpone 60m  # inside: put this card off for an hour',
    '/help  # inside: the commands of the mode',
    'exit  # inside: leave (done does the same)',
  ],
  notes: [
    'The card shows the field and the directory, the side to translate, how much the card is ' +
      'needed (100% is as late as it was expected), how long it has lived (dd:hh:mm) and the commands',
    'A right answer makes the next rest twice the time the card stood since its last repeat (1.5 times after /tip): a card of 16 minutes comes back after 32; a wrong one only says how much of the right answer matches, the card stays and nothing is written',
    '/postpone moves only the next repeat; /same is a right answer that keeps the rest as it was',
    'A side that is question only is always shown and never asked to be typed',
    'Letters are compared in any case, spaces around and between words do not count',
    'flip: there is nothing to type: /show shows the answer, /know is a right answer (the rest grows), /forgot is a wrong one (the card stays and comes again); good for long answers, the check is your honesty',
    'Every answer, wrong one and /postpone is written to the review log (see stats); a card that was started over 8 times becomes a leech: it gets the tag leech and is put aside (suspended), out of ask and queue',
    'While the mode lasts every line is an answer or a /command, not a command of the terminal',
  ],
  async run(args, ctx) {
    const mode: Mode = args[0]?.toLowerCase() === 'flip' ? 'flip' : 'type';
    const rest = mode === 'flip' ? args.slice(1) : args;
    if (rest.length > 1) throw new Error('Usage: ask [flip] [path]');

    const here = ctx.terminal.getPath();
    const target = rest.length === 1 ? await ctx.terminal.resolve(here, rest[0]) : here;
    const owner = target.at(-1)?.id ?? '/';
    const now = Date.now();
    const { total, due, nextAt } = await dueCards(ctx, owner, now);

    if (due.length === 0) {
      ctx.out(
        total === 0
          ? 'There are no cards here'
          : `Nothing to repeat now, the next card is due in ${formatSpan((nextAt ?? now) - now)}`
      );
      return;
    }

    const count = { right: 0, moved: 0, misses: 0 };
    let left = due.length;
    for (const { card, dir } of due) {
      const round = planRound(card);
      /** a card with nothing to type or nothing to show can not be asked */
      if (!round) {
        left--;
        continue;
      }
      const outcome = await askOne(ctx, card, dir, round, mode);
      count.misses += outcome.misses;
      if (outcome.leave) break;
      if (outcome.result) count[outcome.result]++;
      left--;
    }

    /** a zero fades, anything more takes its colour */
    const tone = (amount: number, colour: Chip['kind']): Chip['kind'] => (amount > 0 ? colour : 'dim');
    ctx.chips([
      { text: `Done: ${count.right} right`, kind: tone(count.right, 'ok'), icon: 'check' },
      { text: `${count.misses} wrong`, kind: tone(count.misses, 'err'), icon: 'cross' },
      { text: `${count.moved} moved`, kind: tone(count.moved, 'warn'), icon: 'move' },
      { text: `${left} left`, kind: left > 0 ? 'plain' : 'dim', icon: 'left' },
    ]);
  },
  async complete(partial, ctx) {
    const words = ['flip'].filter((name) => name.startsWith(partial));
    return [...words, ...(await (cd.complete as NonNullable<typeof cd.complete>)(partial, ctx))];
  },
};

export const stats: TerminalCommand = {
  name: 'stats',
  group: 'repeat',
  usage: 'stats [path]',
  description: 'how the repetition went: today, 7 days, all the time',
  why:
    'Reads the review log (every answer, wrong answer and postponing of ask) and prints how many cards were ' +
    'answered right and wrong, the share of right answers, and how many were asked in flip mode or after a tip. ' +
    'Only reads: nothing is changed.',
  examples: [
    'stats  # the cards of this directory and of the ones below it',
    'stats French  # only French',
    'stats /  # everything',
  ],
  notes: [
    'An attempt is an answer: right (also /same and /know), wrong (also /forgot) or a start over (/nullify); postponing is not an attempt',
    'accuracy = right / all attempts; a card answered right after two wrong answers is 1 right and 2 wrong',
    'today is since midnight, 7 days is today and the six days before it',
    'It also says how many cards are leeches (put aside after 8 start-overs)',
  ],
  async run(args, ctx) {
    if (args.length > 1) throw new Error('Usage: stats [path]');
    const here = ctx.terminal.getPath();
    const target = args.length === 1 ? await ctx.terminal.resolve(here, args[0]) : here;
    const owner = target.at(-1)?.id ?? '/';
    const cards = await ctx.core.cardsUnder(owner);
    const log = await ctx.core.reviews(0, cards.map(({ card }) => card.id));
    const now = Date.now();

    const rows = periods(log, now).map((row) => [
      row.name,
      String(row.right),
      String(row.wrong),
      String(row.fail),
      percent(row.accuracy),
      String(row.postponed),
      String(row.flipped),
      String(row.tips),
    ]);
    const table = renderTable(
      ['period', 'right', 'wrong', 'fail', 'accuracy', 'postponed', 'flip', 'tip'],
      rows,
      ['l', 'r', 'r', 'r', 'r', 'r', 'r', 'r']
    );
    const leeches = cards.filter(({ card }) => card.spec.tags?.includes(LEECH_TAG)).length;
    const aside = cards.filter(({ card }) => card.spec.suspended).length;
    ctx.out(
      [
        ...table,
        '',
        `${cards.length} card${cards.length === 1 ? '' : 's'}, ${leeches} leech${leeches === 1 ? '' : 'es'}, ${aside} put aside`,
      ].join('\n')
    );
  },
  async complete(partial, ctx) {
    return await (cd.complete as NonNullable<typeof cd.complete>)(partial, ctx);
  },
};
