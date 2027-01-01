import { Review } from '../database/services/db';
import { noValue, readOption, rejectEquals } from '../core/models/options';
import { percent, Period, summarize } from './stats';

/**
 * The calendar view of the review log: `stats -c`, as vertical ASCII histograms. Pure: the time is
 * given, nothing is read here. Days are local days, like `today` in stats.
 *
 *   month (default)  one bar per day of the month        stats -c [--date:MM.YYYY]
 *   year             one bar per month                   stats -c -y [--date:YYYY]
 *   day              one bar per hour of the day         stats -c -t | --date:DD.MM.YYYY
 *
 * What is counted as "repeated" is an attempt, the same as in stats: a right answer (`right`,
 * `same`), a wrong one (`wrong`) or a start over (`fail`). `postpone` is not an attempt: it is not
 * in a bar, it is only counted apart in the total line. So `repeated = right + wrong + fail`: an
 * answer is a line of the log, a card answered three times in a day is 3.
 */

export const CALENDAR_USAGE =
  'Usage: stats [-c|--calendar] [-y | -t | -d:YYYY|MM.YYYY|DD.MM.YYYY] [path]';

/** the first year that can be asked for (the log has times from 1970 on) */
export const MIN_YEAR = 1970;

/** a year (`2026`), a month (`07.2026`) or a day (`22.03.2026`) as the user typed it */
export type CalendarDate =
  | { kind: 'year'; year: number }
  | { kind: 'month'; year: number; month: number }
  | { kind: 'day'; year: number; month: number; day: number };

export interface StatsArgs {
  calendar: boolean;
  /** a date given with -d: or --date:; undefined: see calendarView */
  date?: CalendarDate;
  /** -t: today */
  today: boolean;
  /** -y: the year */
  year: boolean;
  path?: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** `March` for 3 */
export const monthName = (month: number): string => MONTHS[month - 1];

/** how many days a month has (the year matters for February) */
export function daysIn(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** `22.03.2026` */
export function formatDay(year: number, month: number, day: number): string {
  return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.${year}`;
}

/**
 * Read a date typed as YYYY (a year), MM.YYYY (a month) or DD.MM.YYYY (a day)
 * @throws Error with the reason: a bad shape, a year before 1970, a month out of 1 to 12, a day that is not in the month
 */
export function parseCalendarDate(text: string): CalendarDate {
  const parts = text.split('.');
  const shape = `Bad date "${text}": use YYYY for a year (2026), MM.YYYY for a month (07.2026) or DD.MM.YYYY for a day (22.03.2026)`;
  if (parts.length > 3 || !parts.every((part) => /^\d+$/.test(part))) throw new Error(shape);
  const yearText = parts[parts.length - 1];
  if (yearText.length !== 4 || parts.slice(0, -1).some((part) => part.length > 2)) throw new Error(shape);
  const year = Number(yearText);
  if (year < MIN_YEAR) throw new Error(`Bad date "${text}": the year is from ${MIN_YEAR}`);
  if (parts.length === 1) return { kind: 'year', year };
  const month = Number(parts[parts.length - 2]);
  if (month < 1 || month > 12) throw new Error(`Bad date "${text}": the month is from 01 to 12`);
  if (parts.length === 2) return { kind: 'month', year, month };
  const day = Number(parts[0]);
  if (day < 1 || day > daysIn(year, month))
    throw new Error(`Bad date "${text}": ${monthName(month)} ${year} has ${daysIn(year, month)} days`);
  return { kind: 'day', year, month, day };
}

/**
 * The arguments of `stats`: a path (at most one), `-c` or `--calendar` (`-calendar` too), and what to show:
 * `-t` today, `-y` the year, `-d:<date>` or `--date:<date>` (a colon between the name and the date). The flags `-t`, `-y` and
 * `-d` need `-c`, so a typo does not silently print the plain table; `-t` can not go with `-d` or `-y`, and
 * `-y` takes only a year in `-d`
 * @throws Error with the reason
 */
export function parseStatsArgs(args: string[]): StatsArgs {
  const result: StatsArgs = { calendar: false, today: false, year: false };
  let dateText: string | undefined;
  for (const word of args) {
    rejectEquals(word);
    const option = readOption(word);
    if (option === undefined) {
      if (result.path !== undefined) throw new Error(CALENDAR_USAGE);
      result.path = word;
    } else if (option.flag === '-c' || option.flag === '-calendar' || option.flag === '--calendar') {
      noValue(option, CALENDAR_USAGE);
      result.calendar = true;
    } else if (option.flag === '-t') {
      noValue(option, CALENDAR_USAGE);
      result.today = true;
    } else if (option.flag === '-y') {
      noValue(option, CALENDAR_USAGE);
      result.year = true;
    } else if (option.flag === '-d' || option.flag === '--date') {
      if (dateText !== undefined) throw new Error(`${CALENDAR_USAGE} (${option.flag} is given twice)`);
      /** the date is checked below; a missing one is a bad date with the shapes in the message */
      dateText = option.value ?? '';
    } else throw new Error(`Unknown option "${word}". ${CALENDAR_USAGE}`);
  }
  if (!result.calendar) {
    if (dateText !== undefined) throw new Error(`-d needs the calendar: stats -c -d:${dateText || 'MM.YYYY'}`);
    if (result.today) throw new Error('-t needs the calendar: stats -c -t');
    if (result.year) throw new Error('-y needs the calendar: stats -c -y');
  }
  if (result.today && dateText !== undefined)
    throw new Error('-t (today) and -d: can not be used together: choose one day');
  if (result.today && result.year) throw new Error('-t (today) and -y (year) can not be used together: choose one');
  if (dateText !== undefined) {
    result.date = parseCalendarDate(dateText);
    if (result.year && result.date.kind !== 'year')
      throw new Error(`-y shows a year: use -d:YYYY (for example -d:2026), not "${dateText}"`);
  }
  return result;
}

/** what to draw: today, the date asked for, the current year (-y), else the current month */
export function calendarView(args: StatsArgs, now: number): CalendarDate {
  const date = new Date(now);
  const year = date.getFullYear();
  if (args.today) return { kind: 'day', year, month: date.getMonth() + 1, day: date.getDate() };
  if (args.date) return args.date;
  if (args.year) return { kind: 'year', year };
  return { kind: 'month', year, month: date.getMonth() + 1 };
}

/** attempts: what the calendar calls repeated */
export function repeated(row: { right: number; wrong: number; fail: number }): number {
  return row.right + row.wrong + row.fail;
}

/** the line of the plain `stats` that tells the calendar exists */
export const CALENDAR_HINT =
  'More: stats -c (this month by days, as bars), stats -c -y (the year), stats -c -t (today by the hour), ' +
  'stats -c --date:MM.YYYY (a month), stats -c --date:DD.MM.YYYY (a day)';


/** one bar of a histogram: its label on the X axis and what it counts */
export interface Bar {
  label: string;
  /** repeated: right + wrong + fail */
  value: number;
}

/** the most rows a plot has: a small maximum is drawn at its own size, a larger one is rounded to a step */
export const PLOT_ROWS = 10;

/**
 * the width of a bar in characters, and the gap after it. 3 is for the months of a year (`Jan`); the days of a
 * month and the hours of a day are 2 wide (`31`, `23`), so 31 labelled bars take about 100 columns
 */
export const BAR_CHARS = 3;
export const NARROW_CHARS = 2;
export const BAR_GAP = 1;

/** the block a bar is drawn with */
export const BLOCK = '█';

/**
 * A scale for the Y axis: `top` (the number at the top row) and `step` (how much a row is worth).
 * The step is 1, 2, 5, 10, 20, 50 ... so the labels read well, and there are at most PLOT_ROWS rows.
 * A maximum of 0 gives a small empty plot (top 5, step 1), never a division by zero
 */
export function scaleOf(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 5, step: 1 };
  if (max <= PLOT_ROWS) return { top: max, step: 1 };
  const raw = max / PLOT_ROWS;
  const power = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((unit) => unit * power).find((value) => value >= raw) as number;
  return { top: Math.ceil(max / step) * step, step };
}

/**
 * The lines of a vertical histogram, the axes included:
 *
 *   20 |     ███
 *   10 | ███ ███
 *    0 +---------
 *        1   2
 *
 * Every bar is `barChars` wide and every label sits under its bar (right-aligned, so `1` and `31` end in
 * the same column), so the columns line up in a monospace font. A bar fills the rows it reaches (rows of `step`); a value above zero fills at
 * least the first row, so a day with data is never lost. Every row is labelled (there are at most
 * PLOT_ROWS of them); the row of 0 is the axis
 * @param bars what to draw, in order
 * @param barChars how wide a bar is
 * @param labelEvery label every n-th bar only (the others are blank); 1 is all of them
 */
export function histogram(bars: Bar[], barChars = BAR_CHARS, labelEvery = 1): string[] {
  const { top, step } = scaleOf(Math.max(0, ...bars.map((bar) => bar.value)));
  const rows = top / step;
  const width = String(top).length;
  const cell = barChars + BAR_GAP;
  const lines: string[] = [];
  for (let row = rows; row >= 1; row--) {
    const level = row * step;
    const body = bars
      .map((bar) => {
        const filled = bar.value > 0 && (bar.value > level - step || row === 1);
        return (filled ? BLOCK : ' ').repeat(barChars) + ' '.repeat(BAR_GAP);
      })
      .join('');
    lines.push(`${String(level).padStart(width)} | ${body}`.trimEnd());
  }
  lines.push(`${'0'.padStart(width)} +${'-'.repeat(bars.length * cell + 1)}`);
  const axis = bars
    .map((bar, at) => {
      const text = at % labelEvery === 0 ? bar.label.slice(0, barChars) : '';
      return text.padStart(barChars).padEnd(cell);
    })
    .join('');
  lines.push(`${' '.repeat(width)}   ${axis}`.trimEnd());
  return lines;
}


/** the total line: repeated and what it is made of, and the postponed apart */
export function totalLine(name: string, period: Period): string {
  return (
    `${name}: ${repeated(period)} (${period.right} right, ${period.wrong} wrong, ${period.fail} fail, ` +
    `${percent(period.accuracy)} accuracy), ${period.postponed} postponed`
  );
}

/** the reviews that fall into the local time span [from, to) */
function within(reviews: Review[], from: Date, to: Date): Review[] {
  return reviews.filter((review) => review.at >= from.getTime() && review.at < to.getTime());
}

/** the title and the note of a histogram: what the bars count, so the numbers are never ambiguous */
function caption(title: string): string[] {
  return [
    ` * ${title}`,
    '   repeated = right + wrong + fail (the answers of the review log); postponing is not repeated',
    '',
  ];
}

/** the days of a month as bars, `1`..`31`, the total of the month under them */
export function monthChart(reviews: Review[], year: number, month: number): string[] {
  const bars: Bar[] = [];
  for (let day = 1; day <= daysIn(year, month); day++) {
    const found = summarize('', within(reviews, new Date(year, month - 1, day), new Date(year, month - 1, day + 1)), 0);
    bars.push({ label: String(day), value: repeated(found) });
  }
  const total = summarize('', within(reviews, new Date(year, month - 1, 1), new Date(year, month, 1)), 0);
  return [
    ...caption(`Repeats - ${monthName(month)} ${year}`),
    ...histogram(bars, NARROW_CHARS),
    '   days of the month',
    '',
    totalLine(`Repeated in ${monthName(month)} ${year}`, total),
  ];
}

/** the months of a year as bars, `Jan`..`Dec`, the total of the year under them */
export function yearChart(reviews: Review[], year: number): string[] {
  const bars: Bar[] = MONTHS.map((name, at) => {
    const found = summarize('', within(reviews, new Date(year, at, 1), new Date(year, at + 1, 1)), 0);
    return { label: name.slice(0, 3), value: repeated(found) };
  });
  const total = summarize('', within(reviews, new Date(year, 0, 1), new Date(year + 1, 0, 1)), 0);
  return [
    ...caption(`Repeats - ${year}`),
    ...histogram(bars),
    '   months of the year',
    '',
    totalLine(`Repeated in ${year}`, total),
  ];
}

/** the hours of a day, 00..23: how many answers fell into each (postponing is not an answer) */
export function dayHours(reviews: Review[], year: number, month: number, day: number): number[] {
  const hours = new Array<number>(24).fill(0);
  for (const review of within(reviews, new Date(year, month - 1, day), new Date(year, month - 1, day + 1))) {
    if (review.kind === 'postpone' || review.kind === 'manual') continue;
    hours[new Date(review.at).getHours()]++;
  }
  return hours;
}

/** the hours that carry a label on the axis: 00 03 06 ... 21 and 23 (the bars count all 24 hours) */
export const HOUR_LABELS = [0, 3, 6, 9, 12, 15, 18, 21, 23];

/** a day as bars by the hour, the total of the day under them */
export function dayChart(reviews: Review[], year: number, month: number, day: number): string[] {
  const bars: Bar[] = dayHours(reviews, year, month, day).map((value, hour) => ({
    label: HOUR_LABELS.includes(hour) ? String(hour).padStart(2, '0') : '',
    value,
  }));
  const total = summarize('', within(reviews, new Date(year, month - 1, day), new Date(year, month - 1, day + 1)), 0);
  const date = formatDay(year, month, day);
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()];
  return [
    ...caption(`Repeats - ${date} ${weekday}, by the hour`),
    ...histogram(bars, NARROW_CHARS),
    '   hours of the day',
    '',
    totalLine(`Repeated on ${date}`, total),
  ];
}

/** the chart that `stats -c` prints for what was asked, as lines */
export function calendarChart(reviews: Review[], view: CalendarDate): string[] {
  if (view.kind === 'year') return yearChart(reviews, view.year);
  if (view.kind === 'month') return monthChart(reviews, view.year, view.month);
  return dayChart(reviews, view.year, view.month, view.day);
}

