import { Review, ReviewKind } from '../database/services/db';
import {
  bar,
  BAR_WIDTH,
  CALENDAR_HINT,
  dayBars,
  dayHours,
  daysIn,
  monthCells,
  monthRows,
  monthTotal,
  parseCalendarDate,
  parseStatsArgs,
} from './calendar';

describe('calendar', () => {
  const at = (day: number, hour: number, minute = 0, month = 3, year = 2026) =>
    new Date(year, month - 1, day, hour, minute).getTime();
  const review = (kind: ReviewKind, time: number, tip = false): Review => ({ card: 'c1', at: time, kind, rest: 0, tip });

  describe('parseCalendarDate', () => {
    it('reads a month MM.YYYY and a day DD.MM.YYYY', () => {
      expect(parseCalendarDate('07.2026')).toEqual({ kind: 'month', year: 2026, month: 7 });
      expect(parseCalendarDate('7.2026')).toEqual({ kind: 'month', year: 2026, month: 7 });
      expect(parseCalendarDate('22.03.2026')).toEqual({ kind: 'day', year: 2026, month: 3, day: 22 });
    });

    it('refuses what is not a date, with a reason', () => {
      for (const text of ['', 'x', '2026', '07-2026', '13.2026', '00.2026', '07.26', '32.03.2026', '00.03.2026', '1.2.3.2026']) {
        expect(() => parseCalendarDate(text)).toThrowError(/Bad date/);
      }
      expect(() => parseCalendarDate('13.2026')).toThrowError(/month is from 01 to 12/);
    });

    it('knows the length of a month: 29.02 exists only in a leap year', () => {
      expect(daysIn(2026, 2)).toBe(28);
      expect(daysIn(2028, 2)).toBe(29);
      expect(parseCalendarDate('29.02.2028').kind).toBe('day');
      expect(() => parseCalendarDate('29.02.2026')).toThrowError(/February 2026 has 28 days/);
    });
  });

  describe('parseStatsArgs', () => {
    it('plain stats and stats [path] are not the calendar', () => {
      expect(parseStatsArgs([])).toEqual({ calendar: false });
      expect(parseStatsArgs(['French'])).toEqual({ calendar: false, path: 'French' });
    });

    it('-c and -calendar, with or without a date and a path, in any order', () => {
      expect(parseStatsArgs(['-c'])).toEqual({ calendar: true });
      expect(parseStatsArgs(['-calendar'])).toEqual({ calendar: true });
      expect(parseStatsArgs(['-c', '-d=07.2026'])).toEqual({
        calendar: true,
        date: { kind: 'month', year: 2026, month: 7 },
      });
      expect(parseStatsArgs(['-d=22.03.2026', 'French', '-calendar'])).toEqual({
        calendar: true,
        path: 'French',
        date: { kind: 'day', year: 2026, month: 3, day: 22 },
      });
      expect(parseStatsArgs(['-c', '-d', '07.2026']).date).toEqual({ kind: 'month', year: 2026, month: 7 });
    });

    it('refuses a date without -c, a bad date, an unknown flag, two paths, -d twice', () => {
      expect(() => parseStatsArgs(['-d=07.2026'])).toThrowError(/needs the calendar/);
      expect(() => parseStatsArgs(['-c', '-d=13.2026'])).toThrowError(/Bad date/);
      expect(() => parseStatsArgs(['-c', '-d='])).toThrowError(/Bad date/);
      expect(() => parseStatsArgs(['-c', '-d'])).toThrowError(/Bad date/);
      expect(() => parseStatsArgs(['-x'])).toThrowError(/Unknown option "-x"/);
      expect(() => parseStatsArgs(['a', 'b'])).toThrowError(/Usage: stats/);
      expect(() => parseStatsArgs(['-c', '-d=07.2026', '-d=08.2026'])).toThrowError(/twice/);
    });
  });

  describe('monthRows', () => {
    const log = [
      review('right', at(1, 9)),
      review('right', at(1, 23, 59)),
      review('wrong', at(1, 10)),
      review('postpone', at(1, 11)),
      review('fail', at(15, 0, 0)),
      review('same', at(31, 23, 59)),
      /** the neighbour months are not in March */
      review('right', at(28, 23, 59, 2)),
      review('right', at(1, 0, 0, 4)),
    ];

    it('has a row per day of the month, in order, empty days too', () => {
      const rows = monthRows(log, 2026, 3);
      expect(rows.length).toBe(31);
      expect(rows[0].date).toBe('01.03.2026');
      expect(rows[0].weekday).toBe('Sun');
      expect(rows[30].date).toBe('31.03.2026');
      expect(monthRows(log, 2026, 2).length).toBe(28);
    });

    it('counts attempts (right, same, wrong, fail) as repeated, and postponing apart', () => {
      const rows = monthRows(log, 2026, 3);
      expect(rows[0]).toEqual(jasmine.objectContaining({ repeated: 3, right: 2, wrong: 1, fail: 0, postponed: 1 }));
      expect(rows[0].accuracy).toBeCloseTo(2 / 3);
      expect(rows[14]).toEqual(jasmine.objectContaining({ repeated: 1, fail: 1 }));
      expect(rows[30]).toEqual(jasmine.objectContaining({ repeated: 1, right: 1 }));
      expect(rows[1].repeated).toBe(0);
      expect(rows[1].accuracy).toBeUndefined();
    });

    it('the days around the month are not counted, the total adds the days up', () => {
      const total = monthTotal(monthRows(log, 2026, 3));
      expect(total.repeated).toBe(5);
      expect(total.postponed).toBe(1);
      expect(total.accuracy).toBeCloseTo(3 / 5);
    });

    it('cells: a zero is -, accuracy is a percent', () => {
      const rows = monthRows(log, 2026, 3);
      expect(monthCells(rows[0])).toEqual(['01.03.2026', 'Sun', '3', '2', '1', '-', '67%', '1']);
      expect(monthCells(rows[1])).toEqual(['02.03.2026', 'Mon', '-', '-', '-', '-', '-', '-']);
    });
  });

  describe('day bars', () => {
    const log = [
      review('right', at(22, 9, 5)),
      review('right', at(22, 9, 40)),
      review('wrong', at(22, 9, 59)),
      review('right', at(22, 9, 59)),
      review('fail', at(22, 14, 0)),
      review('postpone', at(22, 14, 30)),
      review('right', at(21, 23, 59)),
      review('right', at(23, 0, 0)),
    ];

    it('counts answers per local hour, not postponing, not the other days', () => {
      const hours = dayHours(log, 2026, 3, 22);
      expect(hours.length).toBe(24);
      expect(hours[9]).toBe(4);
      expect(hours[14]).toBe(1);
      expect(hours.reduce((sum, value) => sum + value, 0)).toBe(5);
    });

    it('a bar is proportional, at least one block for a non-zero value, none for zero', () => {
      expect(bar(0, 4)).toBe('');
      expect(bar(4, 4)).toBe('█'.repeat(BAR_WIDTH));
      expect(bar(2, 4)).toBe('█'.repeat(BAR_WIDTH / 2));
      expect(bar(1, 1000)).toBe('█');
    });

    it('prints 24 lines of bars, the caption that says what is counted and the total', () => {
      const lines = dayBars(log, 2026, 3, 22);
      expect(lines[0]).toContain('22.03.2026 Sun');
      expect(lines[0]).toContain('repeated = right + wrong + fail');
      const hourLines = lines.filter((line) => /^\d\d:00 /.test(line));
      expect(hourLines.length).toBe(24);
      expect(hourLines[9]).toMatch(/^09:00 {2}█{32} {2}4$/);
      expect(hourLines[14]).toMatch(/^14:00 {2}█{8} +1$/);
      expect(hourLines[0]).toMatch(/^00:00 +-$/);
      expect(lines[lines.length - 1]).toBe(
        'Repeated on 22.03.2026: 5 (3 right, 1 wrong, 1 fail, 60% accuracy), 1 postponed'
      );
    });

    it('an empty day is all dashes and says 0', () => {
      const lines = dayBars([], 2026, 3, 22);
      expect(lines.filter((line) => line.includes('█')).length).toBe(0);
      expect(lines[lines.length - 1]).toBe('Repeated on 22.03.2026: 0 (0 right, 0 wrong, 0 fail, - accuracy), 0 postponed');
    });
  });

  it('the hint of the plain stats names the calendar', () => {
    expect(CALENDAR_HINT).toContain('stats -c');
    expect(CALENDAR_HINT).toContain('-d=MM.YYYY');
    expect(CALENDAR_HINT).toContain('-d=DD.MM.YYYY');
  });
});

