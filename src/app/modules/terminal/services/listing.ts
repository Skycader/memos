import { Card, Directory } from '../../database/services/db';
import { formatSpan, intervalOf } from '../../repeat/schedule';
import { cellWidth, renderTable } from './table';

/**
 * What `ls` prints: a table of directories and a table of cards. Pure: the time is given.
 * `full` adds what a card carries besides its sides (the meta fields and counters)
 */

/** an empty cell: a field that is not set */
const NONE = '-';

/** the widest a side of a card, a title or a tip may be in a cell when the width of the screen is not known */
const SIDE_WIDTH = 28;
const TIP_WIDTH = 24;

/** a side is never cut narrower than this, whatever the screen */
const SIDE_MIN = 12;

/** the title of a block, in the look of `help` */
const caption = (title: string) => ` * ${title}`;

/**
 * Directories: id, icon, name (the title), sides, and the priority when any of them has one.
 * The icon has a column of its own, always there, `-` when the directory has none (`mkdir` makes
 * a directory without an icon, `edit <title> icon:🌎` gives one): it is the same in the plain
 * and in the full listing
 * @param full the priority column is always there
 */
export function dirTable(dirs: Directory[], full = false): string[] {
  const withPriority = full || dirs.some((dir) => dir.priority !== undefined);
  const head = ['id', 'icon', 'name', 'sides', ...(withPriority ? ['prio'] : [])];
  const rows = dirs.map((dir) => [
    dir.id,
    dir.icon || NONE,
    dir.title,
    dir.fields.join(', ') || NONE,
    ...(withPriority ? [dir.priority === undefined ? NONE : String(dir.priority)] : []),
  ]);
  return [caption('Directories'), '', ...renderTable(head, rows, [], 40)];
}

/** the side of a card as a cell: a question only side keeps the `?` it is typed with */
function sideCell(card: Card, index: number): string {
  const value = card.contents[index] ?? '';
  return card.spec.qfields?.includes(index) ? '?' + value : value;
}

/** when the card comes back: `due` or `in dd:hh:mm` */
export function nextCell(card: Card, now: number): string {
  return card.next <= now ? 'due' : `in ${formatSpan(card.next - now)}`;
}

/**
 * Cards: id, one column per side (named after the sides of the directory), when the card comes
 * back, and the priority when any card has one.
 * With `full` also: the rest (`next - prev`), the priority, the longest rest allowed (max),
 * the own growth (coef), the counters (laps, fails, rew = early repeats of `ask r`, best = the longest rest it ever had),
 * the tags and the tip
 * @param fields the names of the sides of the directory
 * @param columns the width of the screen in characters: the sides share what the other columns leave, so on a wide screen a
 * text is cut later or not at all (`show <id>` prints a card whole). Not given: a side is cut at 28
 */
export function cardTable(cards: Card[], fields: string[], now: number, full = false, columns?: number): string[] {
  const sides = Math.max(fields.length, ...cards.map((card) => card.contents.length));
  const names = Array.from({ length: sides }, (_, at) => fields[at] || `Side ${at + 1}`);
  const withPriority = !full && cards.some((card) => card.priority !== undefined);

  const head = [
    'id',
    ...names,
    'next',
    ...(full
      ? ['rest', 'prio', 'max', 'coef', 'laps', 'fails', 'rew', 'best', 'tags', 'tip', 'aside']
      : withPriority
        ? ['prio']
        : []),
  ];
  const span = (value: number | undefined) => (value === undefined || value <= 0 ? NONE : formatSpan(value));
  const rows = cards.map((card) => [
    card.id,
    ...names.map((_, at) => sideCell(card, at)),
    nextCell(card, now),
    ...(full
      ? [
          formatSpan(intervalOf(card)),
          card.priority === undefined ? NONE : String(card.priority),
          span(card.spec.maxInterval),
          card.spec.coef === undefined ? NONE : String(card.spec.coef),
          String(card.spec.laps ?? 0),
          String(card.spec.fails ?? 0),
          String(card.spec.review ?? 0),
          span(card.spec.maxReached),
          card.spec.tags?.length ? card.spec.tags.map((tag) => '#' + tag).join(' ') : NONE,
          card.spec.tip ?? NONE,
          card.spec.suspended ? 'yes' : NONE,
        ]
      : withPriority
        ? [card.priority === undefined ? NONE : String(card.priority)]
        : []),
  ]);

  /** numbers read better on the right */
  const align = head.map((title) =>
    ['laps', 'fails', 'rew', 'prio', 'coef'].includes(title) ? ('r' as const) : ('l' as const)
  );
  /** the columns 1..sides are the sides of the card */
  const isSide = (at: number) => at >= 1 && at <= sides;
  const widthOf = (at: number) => Math.max(cellWidth(head[at]), ...rows.map((row) => cellWidth(row[at])));
  /** what the other columns take (at most their own limit) and the gaps of two between all the columns */
  const others = head.reduce(
    (sum, title, at) => (isSide(at) ? sum : sum + Math.min(widthOf(at), title === 'tip' ? TIP_WIDTH : 40)),
    2 * (head.length - 1)
  );
  /** the sides share the rest of the line; without a screen width they are cut at SIDE_WIDTH as they always were */
  const sideWidth =
    columns === undefined ? SIDE_WIDTH : Math.max(SIDE_MIN, Math.floor((columns - others) / Math.max(1, sides)));
  const widths = head.map((title, at) => (title === 'tip' ? TIP_WIDTH : isSide(at) ? sideWidth : SIDE_WIDTH));
  return [caption('Cards'), '', ...renderTable(head, rows, align, widths)];
}
