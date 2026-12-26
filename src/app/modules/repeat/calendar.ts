import { Review } from '../database/services/db';
import { percent, summarize } from './stats';

/**
 * The calendar view of the review log: `stats -c`. Pure: the time is given, nothing is read here.
 * Days are local days, like `today` in stats.
 *
 * What is counted as "repeated" is an attempt, the same as in stats: a right answer (`right`,
 * `same`), a wrong one (`wrong`) or a start over (`fail`). `postpone` is not an attempt and is only
 * shown in its own column. So `repeated = right + wrong + fail`: an answer is a line of the log, a
 * card answered three times in a day is 3 (the log has no other unit).
 */

export const CALENDAR_USAGE = 'Usage: stats [-c|-calendar] [-d=MM.YYYY|-d=DD.MM.YYYY] [path]';

/** a month (`07.2026`) or a day (`22.03.2026`) as the user typed it */
export type CalendarDate =
  | { kind: 'month'; year: number; month: number }
  | { kind: 'day'; year: number; month: number; day: number };

export interface StatsArgs {
  calendar: boolean;
  /** undefined: the current month */
  date?: CalendarDate;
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
 * Read a date typed as MM.YYYY (a month) or DD.MM.YYYY (a day)
 * @throws Error with the reason: a bad shape, a month out of 1 to 12, a day that is not in the month
 */
export function parseCalendarDate(text: string): CalendarDate {
  const parts = text.split('.');
  const shape = `Bad date "${text}": use MM.YYYY for a month (07.2026) or DD.MM.YYYY for a day (22.03.2026)`;
  if ((parts.length !== 2 && parts.length !== 3) || !parts.every((part) => /^\d+$/.test(part))) throw new Error(shape);
  const [yearText, monthText] = [parts[parts.length - 1], parts[parts.length - 2]];
  if (yearText.length !== 4 || monthText.length > 2 || (parts.length === 3 && parts[0].length > 2)) throw new Error(shape);
  const year = Number(yearText);
  const month = Number(monthText);
  if (month < 1 || month > 12) throw new Error(`Bad date "${text}": the month is from 01 to 12`);
  if (parts.length === 2) return { kind: 'month', year, month };
  const day = Number(parts[0]);
  if (day < 1 || day > daysIn(year, month))
    throw new Error(`Bad date "${text}": ${monthName(month)} ${year} has ${daysIn(year, month)} days`);
  return { kind: 'day', year, month, day };
}

/**
 * The arguments of `stats`: a path (at most one), `-c` or `-calendar`, and `-d=<date>` (`-d <date>`
 * works too). A date without `-c` is an error, so a typo does not silently print the plain table
 * @throws Error with the usage line
 */
export function parseStatsArgs(args: string[]): StatsArgs {
  const result: StatsArgs = { calendar: false };
  let dateText: string | undefined;
  for (let at = 0; at < args.length; at++) {
    const word = args[at];
    if (word === '-c' || word === '-calendar') result.calendar = true;
    else if (word.startsWith('-d=') || word === '-d') {
      if (dateText !== undefined) throw new Error(`${CALENDAR_USAGE} (-d is given twice)`);
      dateText = word === '-d' ? (args[++at] ?? '') : word.slice(3);
    } else if (word.startsWith('-')) throw new Error(`Unknown option "${word}". ${CALENDAR_USAGE}`);
    else if (result.path === undefined) result.path = word;
    else throw new Error(CALENDAR_USAGE);
  }
  if (dateText !== undefined) {
    if (!result.calendar) throw new Error(`-d needs the calendar: stats -c -d=${dateText || 'MM.YYYY'}`);
    result.date = parseCalendarDate(dateText);
  }
  return result;
}

/** the date that stands for "now": this month */
export function currentMonth(now: number): CalendarDate {
  const date = new Date(now);
  return { kind: 'month', year: date.getFullYear(), month: date.getMonth() + 1 };
}

/** the lines of the log that fall into the local time span [from, to) */
function within(reviews: Review[], year: number, month: number, day: number): Review[] {
  const from = new Date(year, month - 1, day).getTime();
  const to = new Date(year, month - 1, day + 1).getTime();
  return reviews.filter((review) => review.at >= from && review.at < to);
}

/** attempts: what the calendar calls repeated */
export function repeated(row: { right: number; wrong: number; fail: number }): number {
  return row.right + row.wrong + row.fail;
}

export interface CalendarDay {
  /** `01.07.2026` */
  date: string;
  weekday: string;
  repeated: number;
  right: number;
  wrong: number;
  fail: number;
  postponed: number;
  accuracy?: number;
}

/** one row per day of the month, in order, empty days included */
export function monthRows(reviews: Review[], year: number, month: number): CalendarDay[] {
  const rows: CalendarDay[] = [];
  for (let day = 1; day <= daysIn(year, month); day++) {
    const period = summarize('', within(reviews, year, month, day), 0);
    rows.push({
      date: formatDay(year, month, day),
      weekday: WEEKDAYS[new Date(year, month - 1, day).getDay()],
      repeated: repeated(period),
      right: period.right,
      wrong: period.wrong,
      fail: period.fail,
      postponed: period.postponed,
      accuracy: period.accuracy,
    });
  }
  return rows;
}

/** the header of the month: what is counted, so the numbers are never ambiguous */
export function monthCaption(year: number, month: number): string {
  return ` * ${monthName(month)} ${year}: repeated = right + wrong + fail (answers of the review log; postponing is not counted)`;
}

/** the total row of a month, as a plain row of a table */
export function monthTotal(rows: CalendarDay[]): CalendarDay {
  const total: CalendarDay = { date: 'total', weekday: '', repeated: 0, right: 0, wrong: 0, fail: 0, postponed: 0 };
  for (const row of rows) {
    total.repeated += row.repeated;
    total.right += row.right;
    total.wrong += row.wrong;
    total.fail += row.fail;
    total.postponed += row.postponed;
  }
  if (total.repeated > 0) total.accuracy = total.right / total.repeated;
  return total;
}

export const MONTH_HEAD = ['date', 'day', 'repeated', 'right', 'wrong', 'fail', 'accuracy', 'postponed'];

/** the cells of a table row; a zero is `-`, so the busy days stand out */
export function monthCells(row: CalendarDay): string[] {
  const count = (value: number) => (value === 0 ? '-' : String(value));
  return [
    row.date,
    row.weekday,
    count(row.repeated),
    count(row.right),
    count(row.wrong),
    count(row.fail),
    percent(row.accuracy),
    count(row.postponed),
  ];
}

/** the widest a bar is, in characters */
export const BAR_WIDTH = 32;

/** a bar of `value` out of `max`, at least one block for a value above zero */
export function bar(value: number, max: number, width = BAR_WIDTH): string {
  if (value <= 0 || max <= 0) return '';
  return '█'.repeat(Math.max(1, Math.round((value / max) * width)));
}

/** the hours of a day, 00 to 23: how many answers fell into each (postponing is not an answer) */
export function dayHours(reviews: Review[], year: number, month: number, day: number): number[] {
  const hours = new Array<number>(24).fill(0);
  for (const review of within(reviews, year, month, day)) {
    if (review.kind === 'postpone') continue;
    hours[new Date(review.at).getHours()]++;
  }
  return hours;
}

/**
 * A day as a text histogram: a line per hour with a bar of the answers, then the total
 *   09:00  ████████████████  8
 * @returns the lines, the last one is the total of the day
 */
export function dayBars(reviews: Review[], year: number, month: number, day: number): string[] {
  const hours = dayHours(reviews, year, month, day);
  const max = Math.max(...hours);
  const period = summarize('', within(reviews, year, month, day), 0);
  const date = formatDay(year, month, day);
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()];
  return [
    ` * ${date} ${weekday}: repeated = right + wrong + fail (answers of the review log; postponing is not counted), by the hour`,
    '',
    ...hours.map(
      (value, hour) => `${String(hour).padStart(2, '0')}:00  ${bar(value, max).padEnd(BAR_WIDTH)}  ${value === 0 ? '-' : value}`
    ),
    '',
    `Repeated on ${date}: ${repeated(period)} (${period.right} right, ${period.wrong} wrong, ${period.fail} fail, ${percent(period.accuracy)} accuracy), ${period.postponed} postponed`,
  ];
}

/** the line of the plain `stats` that tells the calendar exists */
export const CALENDAR_HINT =
  'More: stats -c (this month by days), stats -c -d=MM.YYYY (a month), stats -c -d=DD.MM.YYYY (a day as bars)';

