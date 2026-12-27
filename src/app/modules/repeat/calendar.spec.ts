import { Review, ReviewKind } from '../database/services/db';
import {
  BAR_CHARS,
  BLOCK,
  NARROW_CHARS,
  CALENDAR_HINT,
  calendarChart,
  calendarView,
  dayChart,
  dayHours,
  daysIn,
  histogram,
  monthChart,
  parseCalendarDate,
  parseStatsArgs,
  scaleOf,
  yearChart,
} from './calendar';

describe('calendar', () => {
  const at = (day: number, hour: number, minute = 0, month = 3, year = 2026) =>
    new Date(year, month - 1, day, hour, minute).getTime();
  const review = (kind: ReviewKind, time: number): Review => ({ card: 'c1', at: time, kind, rest: 0, tip: false });
  /** n answers at the same time */
  const many = (n: number, time: number, kind: ReviewKind = 'right') => Array.from({ length: n }, () => review(kind, time));
  /** the rows of the plot: the lines that have the Y axis `|` */
  const plot = (lines: string[]) => lines.filter((line) => / \|( |$)/.test(line));
  /** how many rows of a column (bar number `index`, from 0) are filled */
  const column = (lines: string[], index: number, chars = BAR_CHARS) =>
    plot(lines).filter((line) => line.slice(line.indexOf('|') + 2 + index * (chars + 1)).startsWith(BLOCK)).length;

  describe('parseCalendarDate', () => {
    it('reads a year YYYY, a month MM.YYYY and a day DD.MM.YYYY', () => {
      expect(parseCalendarDate('2026')).toEqual({ kind: 'year', year: 2026 });
      expect(parseCalendarDate('07.2026')).toEqual({ kind: 'month', year: 2026, month: 7 });
      expect(parseCalendarDate('7.2026')).toEqual({ kind: 'month', year: 2026, month: 7 });
      expect(parseCalendarDate('22.03.2026')).toEqual({ kind: 'day', year: 2026, month: 3, day: 22 });
    });

    it('refuses what is not a date, with a reason', () => {
      for (const text of ['', 'x', '26', '07-2026', '13.2026', '00.2026', '07.26', '32.03.2026', '00.03.2026', '1.2.3.2026', '1969', '12345']) {
        expect(() => parseCalendarDate(text)).withContext(text).toThrowError(/Bad date/);
      }
      expect(() => parseCalendarDate('13.2026')).toThrowError(/month is from 01 to 12/);
      expect(() => parseCalendarDate('1969')).toThrowError(/year is from 1970/);
    });

    it('knows the length of a month: 29.02 exists only in a leap year', () => {
      expect(daysIn(2026, 2)).toBe(28);
      expect(daysIn(2028, 2)).toBe(29);
      expect(parseCalendarDate('29.02.2028').kind).toBe('day');
      expect(() => parseCalendarDate('29.02.2026')).toThrowError(/February 2026 has 28 days/);
      expect(() => parseCalendarDate('31.04.2026')).toThrowError(/April 2026 has 30 days/);
    });
  });

  describe('parseStatsArgs', () => {
    const plain = { calendar: false, today: false, year: false };

    it('plain stats and stats [path] are not the calendar', () => {
      expect(parseStatsArgs([])).toEqual(plain);
      expect(parseStatsArgs(['French'])).toEqual({ ...plain, path: 'French' });
    });

    it('-c and -calendar, with a date, -y, -t and a path, in any order', () => {
      expect(parseStatsArgs(['-c'])).toEqual({ ...plain, calendar: true });
      expect(parseStatsArgs(['-calendar'])).toEqual({ ...plain, calendar: true });
      expect(parseStatsArgs(['-c', '-d:07.2026']).date).toEqual({ kind: 'month', year: 2026, month: 7 });
      expect(parseStatsArgs(['-c', '--date:07.2026']).date).toEqual({ kind: 'month', year: 2026, month: 7 });
      expect(parseStatsArgs(['-c', '--calendar'])).toEqual({ ...plain, calendar: true });
      expect(parseStatsArgs(['-d:22.03.2026', 'French', '-calendar'])).toEqual({
        ...plain,
        calendar: true,
        path: 'French',
        date: { kind: 'day', year: 2026, month: 3, day: 22 },
      });
      expect(parseStatsArgs(['-c', '-y'])).toEqual({ ...plain, calendar: true, year: true });
      expect(parseStatsArgs(['-c', '-t'])).toEqual({ ...plain, calendar: true, today: true });
      expect(parseStatsArgs(['-c', '-y', '-d:2025']).date).toEqual({ kind: 'year', year: 2025 });
      expect(parseStatsArgs(['-c', '-d:2025']).date).toEqual({ kind: 'year', year: 2025 });
    });

    it('-d, -t and -y need -c: no silent plain table', () => {
      expect(() => parseStatsArgs(['-d:07.2026'])).toThrowError(/-d needs the calendar/);
      expect(() => parseStatsArgs(['-t'])).toThrowError(/-t needs the calendar/);
      expect(() => parseStatsArgs(['-y'])).toThrowError(/-y needs the calendar/);
    });

    it('-t can not go with -d or -y; -y takes only a year', () => {
      expect(() => parseStatsArgs(['-c', '-t', '-d:22.03.2026'])).toThrowError(/-t \(today\) and -d: can not be used together/);
      expect(() => parseStatsArgs(['-c', '-t', '-y'])).toThrowError(/-t \(today\) and -y \(year\) can not be used together/);
      expect(() => parseStatsArgs(['-c', '-y', '-d:07.2026'])).toThrowError(/-y shows a year/);
      expect(() => parseStatsArgs(['-c', '-y', '-d:22.03.2026'])).toThrowError(/-y shows a year/);
    });

    it('refuses a bad date, an unknown flag, two paths, -d twice, -d without a value', () => {
      expect(() => parseStatsArgs(['-c', '-d:13.2026'])).toThrowError(/Bad date/);
      expect(() => parseStatsArgs(['-c', '-d:'])).toThrowError(/Bad date/);
      expect(() => parseStatsArgs(['-c', '-d'])).toThrowError(/Bad date/);
      expect(() => parseStatsArgs(['-c', '-d', '07.2026'])).toThrowError(/Bad date/);
      expect(() => parseStatsArgs(['-c', '-d=07.2026'])).toThrowError(/-d:07.2026/);
      expect(() => parseStatsArgs(['-c', '-r'])).toThrowError(/Unknown option/);
      expect(() => parseStatsArgs(['-c:x'])).toThrowError(/takes no value/);
      expect(() => parseStatsArgs(['-x'])).toThrowError(/Unknown option "-x"/);
      expect(() => parseStatsArgs(['a', 'b'])).toThrowError(/Usage: stats/);
      expect(() => parseStatsArgs(['-c', '-d:07.2026', '-d:08.2026'])).toThrowError(/twice/);
    });

    it('calendarView: today, the date, the current year, else the current month', () => {
      const now = at(15, 12, 0, 12, 2026);
      const view = (args: string[]) => calendarView(parseStatsArgs(args), now);
      expect(view(['-c'])).toEqual({ kind: 'month', year: 2026, month: 12 });
      expect(view(['-c', '-y'])).toEqual({ kind: 'year', year: 2026 });
      expect(view(['-c', '-t'])).toEqual({ kind: 'day', year: 2026, month: 12, day: 15 });
      expect(view(['-c', '-d:07.2025'])).toEqual({ kind: 'month', year: 2025, month: 7 });
      expect(view(['-c', '-d:2024'])).toEqual({ kind: 'year', year: 2024 });
    });
  });

  describe('scale of the Y axis', () => {
    it('a small maximum is drawn at its own size, one row per repeat', () => {
      expect(scaleOf(3)).toEqual({ top: 3, step: 1 });
      expect(scaleOf(10)).toEqual({ top: 10, step: 1 });
    });

    it('a large maximum is rounded to a step of 1, 2, 5, 10, 20, 50 ... with at most 10 rows', () => {
      expect(scaleOf(11)).toEqual({ top: 12, step: 2 });
      expect(scaleOf(40)).toEqual({ top: 40, step: 5 });
      expect(scaleOf(37)).toEqual({ top: 40, step: 5 });
      expect(scaleOf(100)).toEqual({ top: 100, step: 10 });
      expect(scaleOf(101)).toEqual({ top: 120, step: 20 });
      expect(scaleOf(480)).toEqual({ top: 500, step: 50 });
      for (const max of [11, 19, 23, 57, 99, 250, 1234, 99999]) {
        const { top, step } = scaleOf(max);
        expect(top).withContext(String(max)).toBeGreaterThanOrEqual(max);
        expect(top / step).withContext(String(max)).toBeLessThanOrEqual(10);
        expect([1, 2, 5]).toContain(Number(String(step)[0]));
      }
    });

    it('an empty log gives a small empty plot, no division by zero', () => {
      expect(scaleOf(0)).toEqual({ top: 5, step: 1 });
      const lines = histogram([{ label: '1', value: 0 }, { label: '2', value: 0 }]);
      expect(plot(lines).length).toBe(5);
      expect(lines.join('').includes(BLOCK)).toBeFalse();
      expect(lines.some((line) => /^0 \+-+/.test(line))).toBeTrue();
    });
  });

  describe('histogram', () => {
    it('draws a bar as high as its value, the Y axis down to 0, the X axis under it', () => {
      const lines = histogram([
        { label: '1', value: 1 },
        { label: '2', value: 3 },
        { label: '3', value: 0 },
      ]);
      expect(lines).toEqual([
        '3 |     ███',
        '2 |     ███',
        '1 | ███ ███',
        '0 +-------------',
        '      1   2   3',
      ]);
    });

    it('the labels of the Y axis are as wide as the biggest, so the axis stays straight', () => {
      const lines = histogram([{ label: '1', value: 40 }]);
      expect(lines[0]).toMatch(/^40 \| ███$/);
      expect(lines[lines.length - 2]).toMatch(/^ 0 \+-+$/);
      expect(new Set(plot(lines).map((line) => line.indexOf('|'))).size).toBe(1);
    });

    it('a value above zero is at least one block high, even beside a big one', () => {
      const lines = histogram([{ label: 'a', value: 1 }, { label: 'b', value: 480 }]);
      expect(column(lines, 0)).toBe(1);
      expect(column(lines, 1)).toBe(10);
    });

    it('a narrow bar is 2 wide and its label is aligned to the right', () => {
      const lines = histogram([{ label: '9', value: 1 }, { label: '10', value: 1 }], NARROW_CHARS);
      expect(lines[0]).toBe('1 | ██ ██');
      expect(lines[lines.length - 1]).toBe('     9 10');
    });

    it('a bar reaches the row that holds its value: 37 with a step of 5 fills 8 rows', () => {
      const lines = histogram([{ label: 'a', value: 37 }, { label: 'b', value: 40 }]);
      expect(column(lines, 0)).toBe(8);
      expect(column(lines, 1)).toBe(8);
    });

    it('every bar is as wide as the others and the labels are centred under them', () => {
      const lines = histogram([{ label: '1', value: 2 }, { label: '10', value: 2 }, { label: 'Jan', value: 2 }]);
      const axis = lines[lines.length - 1];
      expect(axis).toBe('      1  10 Jan');
      expect(lines[0].length).toBeLessThanOrEqual(lines[lines.length - 2].length);
    });

    it('labels only every n-th bar when asked', () => {
      const bars = [1, 2, 3, 4, 5, 6].map((n) => ({ label: String(n), value: 1 }));
      const lines = histogram(bars, BAR_CHARS, 3);
      expect(lines[lines.length - 1].trim().split(/\s+/)).toEqual(['1', '4']);
    });
  });


  describe('month: a bar per day', () => {
    const log = [
      ...many(2, at(1, 9)),
      ...many(1, at(1, 23, 59), 'wrong'),
      review('postpone', at(1, 11)),
      ...many(1, at(15, 0, 0), 'fail'),
      ...many(4, at(31, 23, 59), 'same'),
      /** the neighbour months are not in March */
      ...many(9, at(28, 23, 59, 2)),
      ...many(9, at(1, 0, 0, 4)),
    ];
    const lines = monthChart(log, 2026, 3);

    it('has a title with the month and the year, and says what repeated is', () => {
      expect(lines[0]).toBe(' * Repeats - March 2026');
      expect(lines[1]).toContain('repeated = right + wrong + fail');
      expect(lines[1]).toContain('postponing is not repeated');
    });

    it('a bar per day of the month: 31 for March, 28 for February 2026, 29 in a leap year', () => {
      /** the X axis is `+` and a dash per character: NARROW_CHARS + 1 for every bar and one more */
      const days = (month: number, year: number) => {
        const axis = monthChart([], year, month).find((line) => /^\s*0 \+-+$/.test(line)) as string;
        return (axis.split('+')[1].length - 1) / (NARROW_CHARS + 1);
      };
      expect(days(3, 2026)).toBe(31);
      expect(days(2, 2026)).toBe(28);
      expect(days(2, 2028)).toBe(29);
    });

    it('counts attempts only: right, same, wrong, fail; postponing and other months are not in a bar', () => {
      expect(column(lines, 0, NARROW_CHARS)).toBe(3);
      expect(column(lines, 14, NARROW_CHARS)).toBe(1);
      expect(column(lines, 30, NARROW_CHARS)).toBe(4);
      expect(column(lines, 1, NARROW_CHARS)).toBe(0);
    });

    it('labels every day of the month, 1 to 31, each under its own bar', () => {
      const axis = lines.find((line) => /^\s+1\s+2\s/.test(line)) as string;
      expect(axis.trim().split(/\s+/)).toEqual(Array.from({ length: 31 }, (_, day) => String(day + 1)));
      /** the labels end in the same column as their bars: `9` and `10` are right-aligned, one cell apart */
      const cell = NARROW_CHARS + 1;
      const first = lines.find((line) => / \| /.test(line)) as string;
      const origin = first.indexOf('|') + 2;
      expect(axis.slice(origin + 8 * cell, origin + 9 * cell)).toBe(' 9 ');
      expect(axis.slice(origin + 9 * cell, origin + 10 * cell)).toBe('10 ');
    });

    it('ends with the total of the month in one line: repeated, right, wrong, fail, accuracy, postponed', () => {
      expect(lines[lines.length - 1]).toBe(
        'Repeated in March 2026: 8 (6 right, 1 wrong, 1 fail, 75% accuracy), 1 postponed'
      );
    });

    it('an empty month is an empty plot with its total, no division by zero', () => {
      const empty = monthChart([], 2026, 3);
      expect(empty.join('').includes(BLOCK)).toBeFalse();
      expect(plot(empty).length).toBe(5);
      expect(empty[empty.length - 1]).toBe('Repeated in March 2026: 0 (0 right, 0 wrong, 0 fail, - accuracy), 0 postponed');
    });

    it('a big month is scaled in steps, not a row per repeat', () => {
      const busy = monthChart([...many(480, at(10, 9)), ...many(1, at(11, 9))], 2026, 3);
      expect(plot(busy).length).toBe(10);
      expect(plot(busy)[0]).toMatch(/^500 \|/);
      expect(Math.max(...busy.map((line) => line.length))).toBeLessThan(110);
      expect(column(busy, 10, NARROW_CHARS)).toBe(1);
    });
  });

  describe('year: a bar per month', () => {
    const log = [...many(5, at(3, 9, 0, 1)), ...many(2, at(20, 9, 0, 3)), ...many(1, at(31, 23, 59, 12)), ...many(7, at(1, 0, 0, 1, 2027))];
    const lines = yearChart(log, 2026);

    it('has a title with the year, twelve bars Jan..Dec and the total of the year', () => {
      expect(lines[0]).toBe(' * Repeats - 2026');
      const axis = lines.find((line) => /Jan/.test(line)) as string;
      expect(axis.trim().split(/\s+/)).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
      expect(lines[lines.length - 1]).toBe('Repeated in 2026: 8 (8 right, 0 wrong, 0 fail, 100% accuracy), 0 postponed');
    });

    it('a bar is the sum of the month; the next year and the empty months are not in it', () => {
      expect(column(lines, 0)).toBe(5);
      expect(column(lines, 1)).toBe(0);
      expect(column(lines, 2)).toBe(2);
      expect(column(lines, 11)).toBe(1);
    });

    it('an empty year has an empty plot', () => {
      const empty = yearChart([], 2026);
      expect(empty.join('').includes(BLOCK)).toBeFalse();
      expect(empty[empty.length - 1]).toContain('Repeated in 2026: 0');
    });
  });


  describe('day: a bar per hour', () => {
    const log = [
      ...many(2, at(22, 9, 5)),
      review('wrong', at(22, 9, 59)),
      review('right', at(22, 9, 59)),
      review('fail', at(22, 14, 0)),
      review('postpone', at(22, 14, 30)),
      review('right', at(21, 23, 59)),
      review('right', at(23, 0, 0)),
      review('right', at(22, 23, 30)),
    ];

    it('counts the answers of every hour, not postponing, not the other days', () => {
      const hours = dayHours(log, 2026, 3, 22);
      expect(hours.length).toBe(24);
      expect(hours[9]).toBe(4);
      expect(hours[14]).toBe(1);
      expect(hours[23]).toBe(1);
      expect(hours.reduce((sum, value) => sum + value, 0)).toBe(6);
    });

    it('draws 24 bars, labels 00 03 06 09 12 15 18 21 23, and the total of the day', () => {
      const lines = dayChart(log, 2026, 3, 22);
      expect(lines[0]).toBe(' * Repeats - 22.03.2026 Sun, by the hour');
      expect(column(lines, 9, NARROW_CHARS)).toBe(4);
      expect(column(lines, 14, NARROW_CHARS)).toBe(1);
      expect(column(lines, 23, NARROW_CHARS)).toBe(1);
      expect(column(lines, 8, NARROW_CHARS)).toBe(0);
      const axis = lines.find((line) => /\b00\b/.test(line)) as string;
      expect(axis.trim().split(/\s+/)).toEqual(['00', '03', '06', '09', '12', '15', '18', '21', '23']);
      expect(lines[lines.length - 1]).toBe(
        'Repeated on 22.03.2026: 6 (4 right, 1 wrong, 1 fail, 67% accuracy), 1 postponed'
      );
    });

    it('an empty day is an empty plot and says 0', () => {
      const lines = dayChart([], 2026, 3, 22);
      expect(lines.join('').includes(BLOCK)).toBeFalse();
      expect(lines[lines.length - 1]).toBe('Repeated on 22.03.2026: 0 (0 right, 0 wrong, 0 fail, - accuracy), 0 postponed');
    });
  });

  it('calendarChart picks the chart of the view', () => {
    expect(calendarChart([], { kind: 'year', year: 2026 })[0]).toBe(' * Repeats - 2026');
    expect(calendarChart([], { kind: 'month', year: 2026, month: 7 })[0]).toBe(' * Repeats - July 2026');
    expect(calendarChart([], { kind: 'day', year: 2026, month: 3, day: 22 })[0]).toContain('22.03.2026');
  });

  it('the hint of the plain stats names the calendar, the year and today', () => {
    expect(CALENDAR_HINT).toContain('stats -c');
    expect(CALENDAR_HINT).toContain('stats -c -y');
    expect(CALENDAR_HINT).toContain('stats -c -t');
    expect(CALENDAR_HINT).toContain('--date:MM.YYYY');
    expect(CALENDAR_HINT).toContain('--date:DD.MM.YYYY');
  });
});

