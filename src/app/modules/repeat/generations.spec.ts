import { DAY, HOUR } from './schedule';
import {
  GENERATIONS,
  generationOf,
  generationsOf,
  HISTOGRAM_WIDTH,
  parseStatus,
  renderFull,
  STATUS_USAGE,
} from './generations';

describe('generations', () => {
  /** a card that rested `rest` ms */
  const card = (rest: number) => ({ prev: 1000, next: 1000 + rest });
  const days = (count: number) => Math.round(count * DAY);

  describe('generationOf', () => {
    it('the labels are 0, 1d, 2d, 4d ... 1024d, 2048d', () => {
      expect(GENERATIONS).toEqual(['0', '1d', '2d', '4d', '8d', '16d', '32d', '64d', '128d', '256d', '512d', '1024d', '2048d']);
    });

    it('under a day is 0: a new card, a reset one, 23:59:59', () => {
      for (const rest of [0, 1, HOUR, DAY - 1, -5]) expect(GENERATIONS[generationOf(rest)]).toBe('0');
      expect(GENERATIONS[generationOf(NaN)]).toBe('0');
    });

    it('one day is 1d, the nearest power of two by the rounded exponent', () => {
      const label = (count: number) => GENERATIONS[generationOf(days(count))];
      expect(label(1)).toBe('1d');
      expect(label(1.4)).toBe('1d');
      expect(label(1.5)).toBe('2d');
      expect(label(2)).toBe('2d');
      expect(label(2.9)).toBe('4d');
      expect(label(3)).toBe('4d');
      expect(label(5)).toBe('4d');
      expect(label(6)).toBe('8d');
      expect(label(100)).toBe('128d');
      expect(label(1024)).toBe('1024d');
      expect(label(1500)).toBe('2048d');
    });

    it('everything above the last step is the last bucket', () => {
      expect(GENERATIONS[generationOf(days(2048))]).toBe('2048d');
      expect(GENERATIONS[generationOf(days(5000))]).toBe('2048d');
      expect(GENERATIONS[generationOf(days(1e9))]).toBe('2048d');
    });
  });

  describe('generationsOf', () => {
    it('counts, total, children (<= 24h) and adults (> 24h): exactly 24h is a child', () => {
      const found = generationsOf([card(0), card(DAY), card(DAY + 1), card(days(4)), card(days(4))]);
      expect(found.total).toBe(5);
      expect(found.children).toBe(2);
      expect(found.adults).toBe(3);
      expect(found.counts[generationOf(0)]).toBe(1);
      expect(found.counts[GENERATIONS.indexOf('1d')]).toBe(2);
      expect(found.counts[GENERATIONS.indexOf('4d')]).toBe(2);
      expect(found.counts.reduce((sum, count) => sum + count, 0)).toBe(5);
    });

    it('median and mean: odd, even, and one card', () => {
      expect(generationsOf([card(HOUR), card(3 * HOUR), card(10 * HOUR)]).median).toBe(3 * HOUR);
      expect(generationsOf([card(HOUR), card(3 * HOUR)]).median).toBe(2 * HOUR);
      expect(generationsOf([card(HOUR), card(3 * HOUR), card(8 * HOUR)]).mean).toBe(4 * HOUR);
      const one = generationsOf([card(5 * HOUR)]);
      expect(one.median).toBe(5 * HOUR);
      expect(one.mean).toBe(5 * HOUR);
    });

    it('the peak is the biggest generation, the first one on a tie', () => {
      const found = generationsOf([card(days(1024)), card(days(1024)), card(days(1000)), card(days(2)), card(0)]);
      expect(GENERATIONS[found.peak as number]).toBe('1024d');
      const tie = generationsOf([card(days(4)), card(days(1))]);
      expect(GENERATIONS[tie.peak as number]).toBe('1d');
    });

    it('an empty scope: zeros, no peak, no NaN', () => {
      const found = generationsOf([]);
      expect(found).toEqual(jasmine.objectContaining({ total: 0, children: 0, adults: 0, median: 0, mean: 0 }));
      expect(found.peak).toBeUndefined();
      expect(found.counts.every((count) => count === 0)).toBeTrue();
    });
  });

  describe('parseStatus', () => {
    it('-f and --full are the same boolean flag, before or after the path', () => {
      expect(parseStatus([])).toEqual({ full: false, path: undefined });
      expect(parseStatus(['-f'])).toEqual({ full: true, path: undefined });
      expect(parseStatus(['--full'])).toEqual({ full: true, path: undefined });
      expect(parseStatus(['-f', 'French'])).toEqual({ full: true, path: 'French' });
      expect(parseStatus(['French', '--full'])).toEqual({ full: true, path: 'French' });
      expect(parseStatus(['-F'])).toEqual({ full: true, path: undefined });
    });

    it('an unknown flag, two paths, a value on the flag and = are errors with the usage', () => {
      expect(() => parseStatus(['-x'])).toThrowError(STATUS_USAGE);
      expect(() => parseStatus(['--terms'])).toThrowError(STATUS_USAGE);
      expect(() => parseStatus(['a', 'b'])).toThrowError(STATUS_USAGE);
      expect(() => parseStatus(['-f:1'])).toThrowError(/takes no value/);
      expect(() => parseStatus(['--full=1'])).toThrowError(/after a colon/);
      expect(() => parseStatus(['-5'])).toThrowError(STATUS_USAGE);
    });
  });

  describe('renderFull', () => {
    const backbone = [
      ...Array.from({ length: 7 }, () => card(days(1024))),
      ...Array.from({ length: 2 }, () => card(days(2))),
      card(0),
    ];
    const barRows = (lines: string[]) => lines.filter((line) => /[\u25b0\u25b1]/.test(line));

    it('prints the summary and one aligned bar per non-empty generation', () => {
      const lines = renderFull(generationsOf(backbone));
      const text = lines.join('\n');
      expect(text).toContain('Full state (by steps)');
      expect(text).toMatch(/Total cards\s+10/);
      expect(text).toMatch(/Children\s+1 \(rest <= 24h\)/);
      expect(text).toMatch(/Adults\s+9 \(rest > 24h\)/);
      expect(text).toMatch(/Median rest\s+\d+:\d\d:\d\d/);
      expect(text).toMatch(/Mean rest\s+\d+:\d\d:\d\d/);
      expect(text).toMatch(/Peak\s+1024d\s+70% \(7\)/);
      expect(barRows(lines).length).toBe(3);
      expect(text).not.toMatch(/^\s+4d /m);
    });

    it('the labels, the bars, the percents and the counts are in the same columns', () => {
      const rows = barRows(renderFull(generationsOf(backbone)));
      expect(new Set(rows.map((row) => row.search(/[\u25b0\u25b1]/))).size).toBe(1);
      expect(new Set(rows.map((row) => row.length)).size).toBe(1);
      for (const row of rows) expect([...row.matchAll(/[\u25b0\u25b1]/g)].length).toBe(HISTOGRAM_WIDTH);
      expect(rows[0]).toMatch(/^ {6}0 /);
      expect(rows[2]).toMatch(/^ {2}1024d /);
    });

    it('the dominant bar is the fullest; a rare generation is not shown as 0%', () => {
      const big = [...Array.from({ length: 1000 }, () => card(days(1024))), card(days(2))];
      const rows = barRows(renderFull(generationsOf(big)));
      expect(rows[0]).toContain('<1%');
      expect(rows[0]).toMatch(/\u25b0\u25b1{19}/);
      expect(rows[1]).toMatch(/\u25b0{19}/);
    });

    it('monochrome: no colour emoji, no NaN; an empty scope says no cards', () => {
      const text = renderFull(generationsOf(backbone)).join('\n');
      expect(text).not.toMatch(/[\u{1F300}-\u{1FAFF}\u2705\u274c]/u);
      expect(text).not.toContain('NaN');
      const empty = renderFull(generationsOf([])).join('\n');
      expect(empty).toMatch(/Total cards\s+0/);
      expect(empty).toMatch(/Peak\s+-/);
      expect(empty).toContain('no cards');
      expect(empty).not.toContain('NaN');
      expect(empty).not.toMatch(/[\u25b0\u25b1]/);
    });

    it('every line starts with the indent of the dashboard', () => {
      for (const line of renderFull(generationsOf(backbone))) expect(line === '' || line.startsWith('  ')).toBeTrue();
    });
  });
});
