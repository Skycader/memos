import { COMMANDS, findCommand } from '../terminal/commands';

/**
 * The console help of `window.memos`: the startup banner and `memos.help([topic])`.
 * The text is made by pure functions (`bannerText`, `helpText`), so it is tested without a console; `printBanner` and
 * `printHelp` only colour those lines with `%c` for DevTools. The list of terminal commands is never copied here: it is
 * read from the registry (`COMMANDS`), so a new command shows up by itself
 */

/** the colours of the Memos dark theme */
export const COLORS = {
  bg: '#1e1e1e',
  fg: '#d4d4d4',
  green: '#57ab5a',
  dim: '#7a7a7a',
  border: '#3a3a3a',
};

const FONT = "font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace; font-size: 12px;";
export const STYLES = {
  base: `background: ${COLORS.bg}; color: ${COLORS.fg}; ${FONT}`,
  badge: `background: ${COLORS.green}; color: ${COLORS.bg}; font-weight: bold; ${FONT}`,
  head: `background: ${COLORS.bg}; color: ${COLORS.green}; font-weight: bold; ${FONT}`,
  dim: `background: ${COLORS.bg}; color: ${COLORS.dim}; ${FONT}`,
  frame: `background: ${COLORS.bg}; color: ${COLORS.border}; ${FONT}`,
};

/** the width of the banner frame between its two vertical lines */
const INNER = 51;

/** `│  text   │` with the text padded to the frame */
const framed = (text: string) => `│${text.padEnd(INNER)}│`;

/** the lines of the startup panel */
export function bannerLines(): string[] {
  return [
    `┌─ MEMOS ${'─'.repeat(INNER - 8)}┐`,
    framed('  window.memos  ·  Dexie in the global scope'),
    framed(''),
    framed('  db        .directory  .card  .review'),
    framed('  helpers   intervalOf  needOf  rottenOf  ...'),
    framed('  help      memos.help()  → commands, fields,'),
    framed('                           recipes'),
    `└${'─'.repeat(INNER)}┘`,
  ];
}

/** the startup panel as plain text (what is shown when the console has no CSS) */
export function bannerText(): string {
  return bannerLines().join('\n');
}

/** one section of the reference: a title and its lines */
export interface Section {
  title: string;
  lines: string[];
  /** a note after the title, dim */
  hint?: string;
  /** the topic is not known: one friendly line, no header around it */
  unknown?: boolean;
}

/** the notes about the indexes: the one thing that trips up a `where` */
const INDEX_NOTE = [
  'Only indexed keys work in where() / orderBy():',
  '  directory: id, owner, title, [owner+title]     card: id, owner     review: id, card, at, uid',
  'next, prev, priority and spec are NOT indexed: read them with filter() / and() / sortBy() (they work in memory);',
  "where('next') or orderBy('next') is a SchemaError.",
];

const TOPICS: Record<string, { title: string; lines: string[] }> = {
  cards: {
    title: 'memos.db.card',
    lines: [
      'Fields:',
      '  id         4 characters, the name of the card in commands (ls, show, edit)',
      '  owner      id of the directory it lies in (never the root)',
      '  contents   the sides, text, in the order of the fields of the directory',
      '  next       when it is due, unix ms           prev   when it was last repeated, unix ms (rest = next - prev)',
      '  priority   optional whole number, the bigger the earlier; none: the directory decides',
      '  spec       { status, qfields?, coef?, maxInterval?, tip?, tags?, laps?, fails?, maxReached?, round?, review?, born? }',
      '',
      ...INDEX_NOTE,
      '',
      'Chains:',
      "  await memos.db.card.where('owner').equals(dirId).toArray()",
      "  await memos.db.card.filter(c => c.next <= Date.now()).sortBy('next')    // due now, soonest first",
      "  await memos.db.card.filter(c => (c.spec.tags ?? []).includes('leech')).toArray()",
      '  await memos.db.card.filter(c => (c.priority ?? 0) >= 10).toArray()',
      '  await memos.db.card.count()',
    ],
  },
  reviews: {
    title: 'memos.db.review',
    lines: [
      'Fields (one line of the review log per answer):',
      '  id       the number of the line, given by the database',
      '  card     id of the card',
      '  at       when, unix ms',
      '  kind     right | same | wrong | fail | postpone | manual   (manual: a hand-made change of the schedule, no attempt)',
      '  rest     the rest the card got after it, ms (0 for wrong, fail, postpone)',
      '  tip      a tip was used before the answer',
      '  uid      the portable unique id: the unix ms of the event, -2, -3 on a tie',
      '  delta    the signed change of the rest, ms: intervalAfter - intervalBefore (a loss is negative)',
      '',
      ...INDEX_NOTE,
      '',
      'Chains:',
      "  await memos.db.review.where('at').above(Date.now() - 30 * 86400000).toArray()    // the last 30 days",
      "  await memos.db.review.where('card').equals(cardId).sortBy('at')",
      '  (await memos.db.review.toArray()).reduce((sum, r) => sum + (r.delta ?? 0), 0)     // net points',
      '  await memos.db.review.count()',
    ],
  },
  directories: {
    title: 'memos.db.directory',
    lines: [
      'Fields:',
      "  id        4 characters; the root '/' is not stored",
      "  owner     id of the directory above, '/' for the top level",
      '  icon      an emoji or text',
      '  title     unique within its directory, no /',
      '  fields    the names of the sides of its cards',
      '  priority  optional whole number, inherited by what lies below',
      '  born      optional, the creation time, unix ms (read only by convention)',
      '',
      ...INDEX_NOTE,
      '',
      'Chains:',
      '  await memos.db.directory.toArray()',
      "  await memos.db.directory.where('owner').equals('/').toArray()                      // the top level",
      "  await memos.db.directory.where('[owner+title]').equals(['/', 'German']).first()",
      "  await memos.db.directory.where('title').startsWithIgnoreCase('ger').toArray()",
    ],
  },
  examples: {
    title: 'Recipes',
    lines: [
      '// waves by generation (the same buckets as status -f)',
      "const LABELS = ['<7d', '7-30d', '1-3m', '3-6m', '6-12m', '1-2y', '2-3y', '3-5y', '>5y'];",
      'const waves = LABELS.map(() => 0);',
      'for (const c of await memos.db.card.toArray()) waves[memos.helpers.generationOf(memos.helpers.intervalOf(c))]++;',
      'console.table(LABELS.map((label, i) => ({ wave: label, cards: waves[i] })));',
      '',
      '// the ten most rotten cards (rottenOf: the share of its own rest spent past the due moment)',
      'const now = Date.now();',
      'console.table((await memos.db.card.toArray())',
      '  .map(c => ({ id: c.id, rotten: +memos.helpers.rottenOf(c, now).toFixed(2), rest: memos.helpers.formatSpan(memos.helpers.intervalOf(c)) }))',
      '  .sort((a, b) => b.rotten - a.rotten).slice(0, 10));',
      '',
      '// by tag and by priority',
      "await memos.db.card.filter(c => (c.spec.tags ?? []).includes('leech')).toArray();",
      'await memos.db.card.filter(c => (c.priority ?? 0) >= 10).toArray();',
      '',
      '// a page of 5 cards (offset / limit go with an index: owner or id)',
      "await memos.db.card.orderBy('owner').offset(10).limit(5).toArray();",
      '',
      '// write a card (this is the real database: keep spec, next and prev in shape)',
      "const card = await memos.db.card.get('bsJi');",
      'await memos.db.card.put({ ...card, next: Date.now() + 7 * 86400000 });',
    ],
  },
};

/** other names of a table topic */
const TOPIC_ALIASES: Record<string, string> = {
  card: 'cards',
  review: 'reviews',
  directory: 'directories',
  dirs: 'directories',
  example: 'examples',
  recipes: 'examples',
};

/** the card of one terminal command, from the registry: the same fields `help <command>` shows */
function commandSection(name: string): Section | undefined {
  const command = findCommand(name);
  if (!command) return undefined;
  return {
    title: [command.name, ...(command.aliases ?? [])].join(', '),
    lines: [
      `Usage: ${command.usage}`,
      command.description,
      '',
      command.why,
      '',
      'Examples:',
      ...command.examples.map((line) => `  ${line}`),
      ...(command.notes?.length ? ['', 'Notes:', ...command.notes.map((line) => `  - ${line}`)] : []),
    ],
  };
}

/** what `memos.help()` with no topic shows: every command of the registry, the console API, a quick start */
function overview(): Section[] {
  const width = Math.max(...COMMANDS.map((command) => command.name.length)) + 2;
  return [
    {
      title: 'Terminal commands',
      hint: "(the list of `help` in the terminal; memos.help('ls') gives one command)",
      lines: COMMANDS.map((command) => `  ${command.name.padEnd(width)}${command.description}`),
    },
    {
      title: 'Console API',
      lines: [
        '  memos.db.directory / .card / .review               Dexie tables, every native chain works (read and write)',
        '  memos.Dexie                                        the Dexie class',
        '  memos.helpers                                      intervalOf, needOf, rottenOf, generationOf, formatSpan, ...',
        "  memos.help('ls')                                   one terminal command, by name or alias",
        "  memos.help('cards' | 'reviews' | 'directories')    the fields of a table and ready chains",
        "  memos.help('examples')                             ready recipes",
        '  directory fields:  id, owner, icon, title, fields, priority, born',
        '  card fields:       id, owner, contents, next, prev, priority, spec',
        '  review fields:     id, card, at, kind, rest, tip, uid, delta',
        "  only indexed keys work in where() / orderBy(), see memos.help('cards')",
      ],
    },
    {
      title: 'Quick start',
      lines: [
        '  const cards = await memos.db.card.toArray()',
        "  const due = await memos.db.card.filter(c => c.next <= Date.now()).sortBy('next')",
        '  memos.helpers.rottenOf(cards[0], Date.now())',
      ],
    },
  ];
}

/** the sections of the answer to `memos.help(topic)`; an unknown topic is one friendly line, never an error */
export function helpSections(topic?: unknown): Section[] {
  const asked = topic === undefined || topic === null ? '' : String(topic).trim();
  if (asked === '') return overview();
  const key = asked.toLowerCase();
  const table = TOPICS[TOPIC_ALIASES[key] ?? key];
  if (table) return [{ title: table.title, lines: table.lines }];
  /** a command wins over nothing, but a table topic wins over a command of the same name */
  const command = commandSection(key);
  if (command) return [command];
  return [{ title: '', lines: [`No help for "${asked}". Try memos.help()`], unknown: true }];
}

/** the whole answer as plain text: what is printed without CSS, and what the tests read */
export function helpText(topic?: unknown): string {
  const sections = helpSections(topic);
  if (sections[0].unknown) return sections[0].lines[0];
  return [
    'MEMOS · console reference',
    '─'.repeat(56),
    ...sections.flatMap((section) => [
      '',
      section.hint ? `${section.title}   ${section.hint}` : section.title,
      ...section.lines,
    ]),
  ].join('\n');
}

/** can the console colour text with CSS: a browser has a page, a server or a bare runner has not */
const canStyle = (): boolean => typeof window !== 'undefined' && typeof document !== 'undefined';

/** write to the console, if there is one */
function write(...args: unknown[]): void {
  if (typeof console !== 'undefined' && typeof console.log === 'function') console.log(...args);
}

/** the banner is printed once for the life of the page */
let bannerPrinted = false;

/** forget that the banner was printed (for tests) */
export function resetBanner(): void {
  bannerPrinted = false;
}

/**
 * Print the startup panel: the frame is dark, the word MEMOS is a green badge. It is one log call, so the text stays
 * selectable and copyable; without CSS the same text is printed plain
 * @returns true if it was printed now, false if it was printed before (or there is no console)
 */
export function printBanner(): boolean {
  if (bannerPrinted || typeof console === 'undefined') return false;
  bannerPrinted = true;
  if (!canStyle()) {
    write(bannerText());
    return true;
  }
  /** the frame is one colour everywhere (the top, the bottom and both sides); only the words inside are light */
  const [top, ...rest] = bannerLines();
  const bottom = rest.pop() as string;
  const format: string[] = [`%c${top.slice(0, 2)}%c MEMOS %c${top.slice(9)}`];
  const styles: string[] = [STYLES.frame, STYLES.badge, STYLES.frame];
  for (const line of rest) {
    format.push(`%c│%c${line.slice(1, -1)}%c│`);
    styles.push(STYLES.frame, STYLES.base, STYLES.frame);
  }
  format.push(`%c${bottom}`);
  styles.push(STYLES.frame);
  write(format.join('\n'), ...styles);
  return true;
}

/**
 * Print `memos.help([topic])`: a green badge and title, a collapsed group per section of the full reference (an open one for
 * a single topic), dim hints; plain text without CSS. Never throws
 */
export function printHelp(topic?: unknown): void {
  try {
    const sections = helpSections(topic);
    if (sections[0].unknown) {
      write(canStyle() ? `%c${sections[0].lines[0]}` : sections[0].lines[0], ...(canStyle() ? [STYLES.dim] : []));
      return;
    }
    if (!canStyle() || typeof console.groupCollapsed !== 'function') {
      write(helpText(topic));
      return;
    }
    write('%c MEMOS %c console reference', STYLES.badge, STYLES.head);
    for (const section of sections) {
      const open = sections.length === 1 ? console.group : console.groupCollapsed;
      open.call(console, `%c${section.title}%c ${section.hint ?? ''}`, STYLES.head, STYLES.dim);
      write(`%c${section.lines.join('\n')}`, STYLES.base);
      console.groupEnd();
    }
  } catch {
    /** a help line must never break the page */
  }
}
