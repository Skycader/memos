import { Card, Directory } from '../../database/services/db';
import {
  ageOf,
  deltaOf,
  intervalOf,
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
  signedSpan,
  similarity,
  succeed,
} from '../../repeat/schedule';
import { CardView, Chip, CommandContext, TerminalCommand } from './command';
import { LEECH_TAG } from '../../repeat/meta';
import { dueOrder, parseQueue, queueTable } from '../../repeat/queue';
import { ASK_USAGE, chooseAudit, parseAsk } from '../../repeat/audit';
import { readOption } from '../../core/models/options';
import { percent, periods, pointsText } from '../../repeat/stats';
import { CALENDAR_HINT, calendarChart, calendarView, parseStatsArgs } from '../../repeat/calendar';
import { renderStatus, statusOf } from '../../repeat/status';
import { generationsOf, parseStatus, renderFull } from '../../repeat/generations';
import { renderTable } from '../services/table';
import { anyNames, pathNames, startingWith } from './targets';

/** the commands of the mode, `/help` first; Tab completes them */
const MODE_COMMANDS = ['/help', '/postpone', '/nullify', '/forgot', '/same', '/tip', '/exit'];

/** what the user can type to leave the mode, with or without the slash */
const LEAVE = ['exit', 'done', '/exit', '/done'];

const MODE_HELP = [
  'Type the answer and press Enter. Commands of the mode:',
  '  /postpone [time]  move the next repeat later (10m, or 30m, 2h, 1d)',
  '  /nullify          start the card over, due at once',
  '  /forgot           the same, and then type the right answer back (it is the gray hint)',
  '  /same             a right answer, the rest is not made longer',
  '  /tip              the tip of the card, or the answer with letters hidden',
  '  /help             this list',
  '  /exit             leave (exit, done and Esc too)',
].join('\n');

/** the same, in the auditor: a right answer keeps the rest the card had */
const AUDIT_HELP = [
  'Type the answer and press Enter. This card is not due yet, you are checking it. Commands of the mode:',
  '  /postpone [time]  move the next repeat later (10m, or 30m, 2h, 1d)',
  '  /nullify          start the card over, due at once (a fail)',
  '  /forgot           the same, and then type the right answer back (it is the gray hint)',
  '  /same             a right answer (the same as typing it)',
  '  /tip              the tip of the card, or the answer with letters hidden',
  '  /help             this list',
  '  /exit             leave (exit, done and Esc too)',
].join('\n');

/**
 * The chips of a right answer: the green success chip and the points earned, `+03:13:44` (green), or lost, `-03:13:44` (red,
 * /same after a long wait can be shorter than the rest before). No animation
 */
function gainChips(delta: number): Chip[] {
  return [
    { text: 'success', kind: 'ok', icon: 'check' },
    { text: signedSpan(delta), kind: delta < 0 ? 'err' : 'ok' },
  ];
}

/** the chip of a start over: the rest that was lost, `-30:00:00`, red */
function lossChip(before: Card, after: Card): Chip {
  return { text: `-${formatSpan(intervalOf(before) - intervalOf(after))}`, kind: 'err' };
}

/**
 * What the screen shows of a card: the sides that are shown, the field to type, the directory,
 * and the numbers (need, age)
 */
function viewOf(
  card: Card,
  dir: Directory,
  round: { answer: number; shown: number[] },
  now: number,
  audit = false,
  retype = false
): CardView {
  const name = (index: number) => dir.fields[index] ?? `Side ${index + 1}`;
  const need = needOf(card, now);
  return {
    shown: round.shown.map((index) => ({ name: name(index), value: card.contents[index] })),
    want: name(round.answer),
    /** after /forgot the gray hint is the whole right answer, whole, never cut */
    ...(retype ? { hint: card.contents[round.answer] } : {}),
    answer: card.contents[round.answer],
    dir: `${dir.icon} ${dir.title}`.trim(),
    rank: audit ? 'audit' : '',
    need: `${Math.round(need * 100)}%`,
    age: formatSpan(ageOf(card, now)),
    late: need >= 1,
    commands: MODE_COMMANDS,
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
  return { total: all.length, due, nextAt: soon.length ? Math.min(...soon) : undefined, priorities };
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
 * card is written to the review log (`how` says when, and whether a tip was used)
 * @param audit the card is not due (`ask -r`): a right answer keeps `prev` and `next` as they are
 * (succeed() would cut a long rest down to the age of the card), the rest is a normal fail
 */
async function askOne(
  ctx: CommandContext,
  first: Card,
  dir: Directory,
  round: { answer: number; shown: number[] },
  audit = false
): Promise<Outcome> {
  let card = first;
  let tip = false;
  let misses = 0;
  /**
   * After `/forgot` (the fail is already written) the card stays until its right answer is typed back. That is a drill:
   * no line of the log, no change of the schedule
   */
  let retype = false;

  /** a right answer of the auditor: the same schedule, one more early repeat and the next pair of sides */
  const confirm = async (at: number, how: { tip: boolean; at: number }): Promise<Outcome> => {
    card = await ctx.core.record(card.id, 'audit', { prev: card.prev, next: card.next }, { ...how, kind: 'right' });
    ctx.chips([
      { text: 'success', kind: 'ok', icon: 'check' },
      { text: formatSpan(card.next - at), kind: 'time' },
    ]);
    return { leave: false, result: 'right', misses };
  };

  for (;;) {
    const at = Date.now();
    const line = (await ctx.prompt(viewOf(card, dir, round, at, audit, retype))).trim();
    if (line === '') continue;
    /** leaving after /forgot keeps the fail that is written: the card counts as moved */
    if (LEAVE.includes(line.toLowerCase())) return retype ? { leave: true, result: 'moved', misses } : { leave: true, misses };
    const how = { tip, at };

    try {
      if (retype) {
        /** only the answer, /help and /tip: whatever else would write the log or move the schedule a second time */
        if (!line.startsWith('/')) {
          /** right: the card is done; wrong: the same card and the same hint, nothing is written */
          if (matches(line, card.contents[round.answer])) return { leave: false, result: 'moved', misses };
          continue;
        }
        const word = line.split(/\s+/)[0].toLowerCase();
        if (word !== '/help' && word !== '/tip') {
          ctx.err('Type the answer shown in gray first (the card was started over), or /exit to leave');
          continue;
        }
      }
      if (!line.startsWith('/')) {
        const answer = card.contents[round.answer];
        if (matches(line, answer)) {
          if (audit) return await confirm(at, how);
          const was = card;
          card = await ctx.core.record(card.id, 'right', succeed(at, card, tip), { ...how, kind: 'right' });
          ctx.chips(gainChips(deltaOf(was, card)));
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
        ctx.out(audit ? AUDIT_HELP : MODE_HELP);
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
      } else if (name === '/nullify' || name === '/forgot') {
        /** the rest is lost down to zero: that is a fail, one line of the log (`/forgot` is the same fail) */
        const wasLeech = card.spec.tags?.includes(LEECH_TAG) ?? false;
        const lost = card;
        card = await ctx.core.record(card.id, 'fail', nullify(at), { ...how, kind: 'fail' });
        ctx.out('Started over: the card is due at once');
        ctx.chips([lossChip(lost, card)]);
        /** /forgot reminds: the right answer, whole, never cut */
        if (name === '/forgot') ctx.out(`Answer: ${card.contents[round.answer]}`);
        /** said once, when the tag is given: the card stays in the queue */
        if (!wasLeech && card.spec.tags?.includes(LEECH_TAG))
          ctx.chips([
            { text: 'leech', kind: 'warn', icon: 'move' },
            { text: 'tagged after many fails: rewrite it, lower its priority or postpone it', kind: 'plain' },
          ]);
        /** /forgot: the card stays, the right answer is to be typed back (the gray hint shows it) */
        if (name === '/forgot') {
          retype = true;
          continue;
        }
        return { leave: false, result: 'moved', misses };
      } else if (name === '/same') {
        if (audit) return await confirm(at, how);
        const was = card;
        card = await ctx.core.record(card.id, 'right', same(at, card), { ...how, kind: 'same' });
        ctx.chips(gainChips(deltaOf(was, card)));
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
    const { total, due, nextAt, priorities } = await dueCards(ctx, owner, now);

    const chips: Chip[] = [
      { text: `due: ${due.length}`, kind: due.length > 0 ? 'warn' : 'dim' },
      { text: `total: ${total}`, kind: 'plain' },
    ];
    if (due.length === 0 && nextAt !== undefined) {
      chips.push({ text: `next in ${formatSpan(nextAt - now)}`, kind: 'time' });
    }
    ctx.chips(chips);

    if (limit > 0 && due.length > 0) ctx.out(queueTable(due, limit, now, priorities));
  },
  async complete(partial, ctx, before = []) {
    /** `full` or a number first, a directory last (a path is the last word of the line) */
    const words = before.includes('full') ? [] : startingWith(['full'], partial);
    return [...words, ...(await pathNames(partial, ctx))];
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
    'Only the schedule changes (and the early repeat count review goes back to 0): the sides stay',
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
      await ctx.core.reschedule(id, nullify(now), true, true);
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
    const done = await ctx.core.rescheduleMany(cards, nullify(now), true, true);
    ctx.out(`Nullified ${done} card${done === 1 ? '' : 's'} under ${what}`);
  },
  async complete(partial, ctx, before = []) {
    /** one target: a card (id) or a directory (title, id) of the current directory */
    if (before.length > 0) return [];
    return startingWith(await anyNames(ctx), partial);
  },
};

/**
 * `ask -r [--max[:N]] [--count:N] [path]`: audit cards that are not due. Only the choice of the card is random
 */
async function audit(parsed: { max: boolean; count: number; path?: string }, ctx: CommandContext): Promise<void> {
  const { max, count, path } = parsed;
  const here = ctx.terminal.getPath();
  const target = path !== undefined ? await ctx.terminal.resolve(here, path) : here;
  const owner = target.at(-1)?.id ?? '/';
  const now = Date.now();

  const all = await ctx.core.cardsUnder(owner);
  const picked = chooseAudit(all, now, { max, count });
  if (picked.length === 0) {
    ctx.out('Nothing to audit now');
    return;
  }

  const done = { right: 0, moved: 0, misses: 0 };
  let left = picked.length;
  for (const { card, dir } of picked) {
    const round = planRound(card);
    if (!round) {
      left--;
      continue;
    }
    const outcome = await askOne(ctx, card, dir, round, true);
    done.misses += outcome.misses;
    if (outcome.leave) break;
    if (outcome.result) done[outcome.result]++;
    left--;
  }

  const tone = (amount: number, colour: Chip['kind']): Chip['kind'] => (amount > 0 ? colour : 'dim');
  ctx.chips([
    { text: `Audit: ${done.right} right`, kind: tone(done.right, 'ok'), icon: 'check' },
    { text: `${done.misses} wrong`, kind: tone(done.misses, 'err'), icon: 'cross' },
    { text: `${done.moved} moved`, kind: tone(done.moved, 'warn'), icon: 'move' },
    { text: `${left} left`, kind: left > 0 ? 'plain' : 'dim', icon: 'left' },
  ]);
}

export const ask: TerminalCommand = {
  name: 'ask',
  group: 'repeat',
  usage: 'ask [path] | ask -r|--random|--review [--max[:N]] [--count:N] [path]',
  description: 'repeat the cards that are due, one by one; ask -r checks cards that are not due',
  why:
    'Enters the repetition mode: shows a card that is due, you type the answer, and the card ' +
    'comes back later, the later the more you know it. The cards under the path are asked ' +
    '(the current directory by default), the most overdue first, each once.',
  examples: [
    'ask  # the cards of this directory and of the ones below it',
    'ask French  # only the cards of French',
    'ask -r  # the auditor: one random card that is NOT due, to check that it is still known (--random and --review do the same)',
    'ask -r --max:3 French  # the 3 cards of French with the longest rest, the least audited first',
    'ask -r --count:5  # 5 random cards that are not due',
    '/postpone 60m  # inside: put this card off for an hour',
    '/forgot  # inside: start the card over (a fail), then type the right answer back (it is the gray hint)',
    '/help  # inside: the commands of the mode',
    'exit  # inside: leave (done does the same)',
  ],
  notes: [
    'The card shows the field and the directory, the side to translate, how much the card is ' +
      'needed (100% is as late as it was expected), how long it has lived (dd:hh:mm) and the commands',
    'A right answer makes the next rest twice the time the card stood since its last repeat (1.5 times after /tip): a card of 16 minutes comes back after 32; a wrong one only says how much of the right answer matches, the card stays and nothing is written',
    '/postpone moves only the next repeat; /same is a right answer that keeps the rest as it was; /nullify starts the card over quietly, /forgot does the same (one fail) and prints the right answer whole, never cut, then the card stays until that answer is typed back',
    'After /forgot the fail is already written and the card stays: the gray hint of the empty input is the whole right answer instead of the field name, and it has to be typed (the same forgiving check as an answer: case, spaces). A wrong line keeps the same card and the same hint; the retype writes no second line of the log and does not touch the schedule, /same, /postpone and /nullify are refused meanwhile; /help and /tip work, Esc or /exit leave (the fail stays)',
    'A side that is question only is always shown and never asked to be typed',
    'The side to type is never random: a card walks all ordered pairs of its sides, 1>2, 2>1 for two sides; 1>2, 1>3, 2>1, 2>3, 3>1, 3>2 for three (the side before > is shown, after it is typed). The place in the cycle is kept on the card (spec.round): it moves on only after a right answer (/same too), a wrong answer shows the same pair again, /postpone, /nullify and null keep it',
    'Letters are compared in any case, spaces around and between words do not count',
    'Every answer, wrong one and /postpone is written to the review log (see stats); a card that was started over 8 times becomes a leech: it gets the tag leech and stays in the queue (lower its priority or postpone it if you want it less often)',
    'ask -r [--max[:N]] [--count:N] [path] (-r, --random and --review are one flag) is the auditor: it takes only cards that are NOT due, the blind spot of ask (a card recalled after 150 days rests 300, and a forgotten one would be found 290 days late). Plain ask -r draws at random (never the same card twice in a call); --max takes the longest rest (next - prev) first, then the least audited (review), then the id; --max:3 takes 3 cards, --count:3 draws 3 at random; 1 card by default. The value is after a colon; the old ask r and ask random are not read',
    'In ask -r a right answer changes neither prev nor next (the rest is confirmed, not made longer or shorter): spec.review grows by 1 and spec.round moves to the next pair of sides, laps does not. A wrong answer is only written to the review log. /nullify is a standard fail: the card is due at once, fails + 1, a leech after 8. The review count goes back to 0 on a fail and on a right answer in the official ask; a wrong answer, /postpone and null leave it. Random is only the choice of the card, never of the side',
    'While the mode lasts every line is an answer or a /command, not a command of the terminal',
  ],
  async run(args, ctx) {
    const parsed = parseAsk(args);
    if (parsed.audit) return await audit(parsed, ctx);

    const here = ctx.terminal.getPath();
    const target = parsed.path !== undefined ? await ctx.terminal.resolve(here, parsed.path) : here;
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
      const outcome = await askOne(ctx, card, dir, round);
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
  async complete(partial, ctx, before = []) {
    /** `ask [path]`: the flags first, the path last (one path at most); after -r the options of the auditor too */
    const typed = before.map((word) => readOption(word)?.flag);
    const audit = typed.some((flag) => ['-r', '--random', '--review'].includes(flag ?? ''));
    const typedPath = before.some((word) => readOption(word) === undefined);
    if (partial.startsWith('-')) {
      /** a value after a colon is typed by the user: `--max:` stays open, a number is not completed */
      if (partial.includes(':')) return [];
      const flags = audit
        ? ['--max', '--max:', '--count:'].filter((flag) => !typed.includes(flag.replace(':', '')))
        : ['-r', '--random', '--review'];
      return startingWith(flags, partial);
    }
    return typedPath ? [] : await pathNames(partial, ctx);
  },
};

export const stats: TerminalCommand = {
  name: 'stats',
  group: 'repeat',
  usage: 'stats [-c|--calendar] [-y | -t | -d:YYYY|MM.YYYY|DD.MM.YYYY] [path]',
  description: 'how the repetition went: today, 7 days, all the time; -c as bar charts',
  why:
    'Reads the review log (every answer, wrong answer and postponing of ask) and prints how many cards were ' +
    'answered right and wrong, the share of right answers, and how many were given after a tip, and the points: ' +
    'income (the rest earned by right answers), expense (the rest lost by starting over) and net. ' +
    'With -c it is a calendar of vertical bar charts: the days of a month, the months of a year or the hours of a day. ' +
    'Only reads: nothing is changed.',
  examples: [
    'stats  # the cards of this directory and of the ones below it',
    'stats French  # only French',
    'stats /  # everything',
    'stats -c  # this month: a bar per day',
    'stats --calendar French  # the same, only French',
    'stats -c --date:07.2026  # July 2026, a bar per day (-d:07.2026 does the same)',
    'stats -c -y  # this year: a bar per month',
    'stats -c -y -d:2025  # the year 2025 (stats -c -d:2025 does the same)',
    'stats -c -t  # today: a bar per hour',
    'stats -c --date:22.03.2026  # 22 March 2026: a bar per hour',
  ],
  notes: [
    'An attempt is an answer: right (also /same), wrong or a start over (/nullify); postponing is not an attempt',
    'accuracy = right / all attempts; a card answered right after two wrong answers is 1 right and 2 wrong',
    'today is since midnight, 7 days is today and the six days before it',
    'income is the sum of what the rests grew (a right answer +03:13:44), expense is the sum of what was lost (/nullify, /forgot, null: -30:00:00), net = income - expense; a hand-made edit next: / prev: counts in them, but is not an attempt; /postpone, a wrong answer and a right one in ask -r are 0',
    'balance is the total rest of all the cards of the path right now, the same as the total of status: it is counted from the cards, so removing a card lowers it',
    'It also says how many cards are leeches (tagged after 8 start-overs)',
    '-c (or --calendar) draws vertical bars: X is the day, the month or the hour, Y is how many were repeated, scaled to the biggest bar in steps of 1, 2, 5, 10, 20, 50 ...; a day with data is at least one block high',
    'repeated = right + wrong + fail: the answers of the review log, a card answered three times counts three; postponing is not repeated, it is only counted apart in the total line under the chart',
    'Without a date -c is the current month; -y is the current year; -t is today; -d:MM.YYYY (or --date:MM.YYYY) is a month, -d:YYYY (or -y -d:YYYY) a year, -d:DD.MM.YYYY a day: the value is after a colon. The days are local days',
    '-d (--date), -y and -t need -c; -t can not be used with -d or -y; -y takes only a year in -d; a date that does not exist (13.2026, 31.04.2026) is an error',
    'The path is the same as in the plain stats: the cards under it, the current directory by default',
  ],
  async run(args, ctx) {
    const parsed = parseStatsArgs(args);
    const here = ctx.terminal.getPath();
    const target = parsed.path !== undefined ? await ctx.terminal.resolve(here, parsed.path) : here;
    const owner = target.at(-1)?.id ?? '/';
    const cards = await ctx.core.cardsUnder(owner);
    const log = await ctx.core.reviews(0, cards.map(({ card }) => card.id));
    const now = Date.now();

    if (parsed.calendar) {
      ctx.out(calendarChart(log, calendarView(parsed, now)).join('\n'));
      return;
    }

    const rows = periods(log, now).map((row) => {
      const points = pointsText(row);
      return [
        row.name,
        String(row.right),
        String(row.wrong),
        String(row.fail),
        percent(row.accuracy),
        String(row.postponed),
        String(row.tips),
        points.income,
        points.expense,
        points.net,
      ];
    });
    const table = renderTable(
      ['period', 'right', 'wrong', 'fail', 'accuracy', 'postponed', 'tip', 'income', 'expense', 'net'],
      rows,
      ['l', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r']
    );
    /** the balance is not a period: the total power of the cards that are in the database now (the same as status) */
    const balance = cards.reduce((sum, { card }) => sum + intervalOf(card), 0);
    const leeches = cards.filter(({ card }) => card.spec.tags?.includes(LEECH_TAG)).length;
    ctx.out(
      [
        ...table,
        '',
        `balance: ${formatSpan(balance)} (the total rest of the ${cards.length} card${cards.length === 1 ? '' : 's'} now; removing a card lowers it)`,
        `${cards.length} card${cards.length === 1 ? '' : 's'}, ${leeches} leech${leeches === 1 ? '' : 'es'}`,
        '',
        CALENDAR_HINT,
      ].join('\n')
    );
  },
  async complete(partial, ctx, before = []) {
    /** the date of -d: is typed by the user: only the flags and the one path are offered */
    if (partial.startsWith('-')) return partial.includes(':') ? [] : startingWith(['-c', '--calendar', '-y', '-t', '-d:', '--date:'], partial);
    /** one path at most: a path that is already typed is not offered twice */
    const typedPath = before.some((word) => readOption(word) === undefined);
    return typedPath ? [] : await pathNames(partial, ctx);
  },
};

export const status: TerminalCommand = {
  name: 'status',
  group: 'repeat',
  usage: 'status [-f|--full] [path]',
  description: 'a dashboard of the deck: due, next, reviewed today, integrity; -f adds the full state',
  why:
    'One compact screen about the state of the cards under the path (the current directory by default, the ' +
    'directories below it too): how many are due, when the next one comes, what was reviewed today and how much of ' +
    'the accumulated rest is safe. With -f (--full) it adds the full state of the base: a summary and a vertical histogram of ' +
    'the cards by the time range of their rest. Only reads: nothing is changed.',
  examples: [
    'status  # the cards of this directory and of the ones below it',
    'status French  # only French',
    'status /  # everything',
    'status -f  # the dashboard, then the summary and the vertical histogram of the time ranges',
    'status --full /  # the same flag written long, for the whole base',
  ],
  notes: [
    'Next: due now when something is due, else in dd:hh:mm to the nearest card',
    'Today (the local day) counts reviewed = right (also /same) + fail (/nullify). wrong is not shown: it is not a state of a card; postponed is not a review, it is counted apart',
    'Due is next <= now; every card of the path counts, in the power too',
    'Power of a card is its rest (next - prev); a new card has none. integrity = (total power - power of the due cards) / total power, 100% when there is no power. 20 cards of 5 h with 2 due: at risk 10 h, integrity 90%',
    'Due shows due / total; its bar and percent are the resting share (the cards that are not due), so a fuller bar is healthier',
    'Adults are the cards with a rest longer than 24 h (exactly 24 h is not an adult; a new card has no rest). The line is N / total cards (rest > 24h), the bar is N / total: fuller is better',
    'weakest is the adult with the shortest rest (then more fails, older born, smaller id): the icon of its directory, the id, the rest and the fails; children (rest <= 24 h) are never named, and with no adults there is no weakest',
    'The bars are 10 characters wide: ▰ filled, ▱ empty; a share above 0 fills at least one, below 100% leaves at least one empty',
    '-f and --full are the same boolean flag (no colon). Bare status prints the compact dashboard only; with the flag the same dashboard is followed by the full section. An unknown flag or two paths are an error',
    'Full section: total cards, children (rest <= 24 h), adults (rest > 24 h), the median and the mean rest in days (623.5d), the peak range and its share, then a vertical histogram: a y-axis of counts (14 rows, the top is the largest bucket), █ bars on a +--- baseline, the labels of all 9 ranges under it and the count of each (0 too) under the labels',
    'Ranges of the rest (half-open, 1m = 30 d, 1y = 365 d): <7d, 7-30d, 1-3m, 3-6m, 6-12m, 1-2y, 2-3y, 3-5y, >5y (from 1825 d). No split by directory, no points, no queue',
  ],
  async run(args, ctx) {
    const { full, path } = parseStatus(args);
    const here = ctx.terminal.getPath();
    const target = path !== undefined ? await ctx.terminal.resolve(here, path) : here;
    const owner = target.at(-1)?.id ?? '/';
    const cards = await ctx.core.cardsUnder(owner);
    const log = await ctx.core.reviews(0, cards.map(({ card }) => card.id));
    const now = Date.now();
    /** every card carries the icon of its directory, so `weakest` can show it */
    const found = statusOf(
      cards.map(({ card, dir }) => ({ ...card, ...(dir?.icon ? { icon: dir.icon } : {}) })),
      log,
      now
    );
    const lines = renderStatus(path ?? ctx.terminal.pwd(), found, now);
    if (full) lines.push('', ...renderFull(generationsOf(cards.map(({ card }) => card))));
    ctx.out(lines.join('\n'));
  },
  async complete(partial, ctx, before = []) {
    /** `-f` / `--full` (once), then one path at most, never a card */
    if (partial.startsWith('-')) {
      const typedFlag = before.some((word) => ['-f', '--full'].includes(readOption(word)?.flag ?? ''));
      return typedFlag || partial.includes(':') ? [] : startingWith(['-f', '--full'], partial);
    }
    const typedPath = before.some((word) => readOption(word) === undefined);
    return typedPath ? [] : await pathNames(partial, ctx);
  },
};
