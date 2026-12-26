import { Card } from '../../database/services/db';
import { formatSpan, intervalOf } from '../../repeat/schedule';
import { cellWidth } from './table';
import { nextCell } from './listing';

/**
 * `show <id>`: one card as a block, every side whole (a table cuts a long text with `…`, this never does).
 * Pure: the time is given.
 *
 *   * Card Lzad  in 🇩🇪 German
 *
 *   Original     [answer]        Ich lese kurz die Nachrichten
 *   Translation  [question only] I quickly read the newspaper
 *
 *   next   due
 *   rest   00:00:05  (prev 22.03.2026 12:00, next 22.03.2026 12:05)
 *   ...
 */

/** the label of a side's role, the same words `edit` prints */
export const roleOf = (card: Card, index: number): string =>
  card.spec.qfields?.includes(index) ? '[question only]' : '[answer]';

/**
 * The lines of a card
 * @param fields the names of the sides of its directory (a missing name is `Side N`)
 * @param where the path of its directory, as `pwd` prints it, with icons if the caller wants them
 */
export function cardBlock(card: Card, fields: string[], where: string, now: number): string[] {
  const names = card.contents.map((_, at) => fields[at] || `Side ${at + 1}`);
  const nameWidth = Math.max(...names.map((name) => cellWidth(name)), 0);
  const pad = (text: string, width: number) => text + ' '.repeat(Math.max(0, width - cellWidth(text)));
  const roleWidth = Math.max(...card.contents.map((_, at) => roleOf(card, at).length), 0);

  /** a value with line breaks keeps them: the lines under the first go under the value */
  const indent = ' '.repeat(2 + nameWidth + 2 + roleWidth + 2);
  const sides = card.contents.map((value, at) => {
    const [first, ...rest] = (value === '' ? '(empty)' : value).split('\n');
    return [`  ${pad(names[at], nameWidth)}  ${pad(roleOf(card, at), roleWidth)}  ${first}`, ...rest.map((line) => indent + line)];
  });

  const spec = card.spec;
  const date = (ms: number) => new Date(ms).toLocaleString('sv-SE').slice(0, 16);
  const span = (value: number | undefined) => (value === undefined || value <= 0 ? '-' : formatSpan(value));
  const facts: [string, string][] = [
    ['next', `${nextCell(card, now)}  (${date(card.next)})`],
    ['rest', `${formatSpan(intervalOf(card))}  (last repeat ${date(card.prev)})`],
    ['prio', card.priority === undefined ? '-' : String(card.priority)],
    ['max', span(spec.maxInterval)],
    ['coef', spec.coef === undefined ? '-' : String(spec.coef)],
    ['laps', String(spec.laps ?? 0)],
    ['fails', String(spec.fails ?? 0)],
    ['tags', spec.tags?.length ? spec.tags.map((tag) => '#' + tag).join(' ') : '-'],
    ['tip', spec.tip ?? '-'],
    ['aside', spec.suspended ? 'yes' : '-'],
  ];
  const keyWidth = Math.max(...facts.map(([key]) => key.length));
  return [
    ` * Card ${card.id}  in ${where}`,
    '',
    ...sides.flat(),
    '',
    ...facts.map(([key, value]) => `  ${key.padEnd(keyWidth)}  ${value}`),
  ];
}
