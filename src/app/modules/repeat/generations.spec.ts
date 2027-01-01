import { DAY, HOUR } from './schedule';
import {
  BUCKETS,
  bucketOf,
  CHART_ROWS,
  daysText,
  generationsOf,
  LABELS,
  parseStatus,
  renderFull,
  STATUS_USAGE,
} from './generations';

describe('generations (status -f)', () => {
  /** a card that rested `rest` ms */
  const card = (rest: number) => ({ prev: 1000, next: 1000 + rest });
  const days = (count: number) => count * DAY;
  const label = (rest: number) => LABELS[bucketOf(rest)];
  /** the chart of the owner's image: 17 19 114 171 358 657 586 263 0 */
  const imageCounts = [17, 19, 114, 171, 358, 657, 586, 263, 0];
  const imageCards = imageCounts.flatMap((count, at) => Array.from({ length: count }, () => card(BUCKETS[at].from + DAY)));
  const chartRows = (lines: string[]) => lines.filter((line) => /^ {2} *\d+ \|/.test(line));

  describe('bucketOf', () => {
    it('the labels are <7d 7-30d 1-3m 3-6m 6-12m 1-2y 2-3y 3-5y >5y', () => {
      expect(LABELS).toEqual(['<7d', '7-30d', '1-3m', '3-6m', '6-12m', '1-2y', '2-3y', '3-5y', '>5y']);
    });

    it('the ranges are half-open: 7d, 30d, 90d, 180d, 365d, 730d, 1095d, 1825d start the next bucket', () => {
      expect(label(0)).toBe('<7d');
      expect(label(days(7) - 1)).toBe('<7d');
      expect(label(days(7))).toBe('7-30d');
      expect(label(days(30) - 1)).toBe('7-30d');
      expect(label(days(30))).toBe('1-3m');
      expect(label(days(90) - 1)).toBe('1-3m');
      expect(label(days(90))).toBe('3-6m');
      expect(label(days(180) - 1)).toBe('3-6m');
      expect(label(days(180))).toBe('6-12m');
      expect(label(days(365) - 1)).toBe('6-12m');
      expect(label(days(365))).toBe('1-2y');
      expect(label(days(730))).toBe('2-3y');
      expect(label(days(1095) - 1)).toBe('2-3y');
      expect(label(days(1095))).toBe('3-5y');
      expect(label(days(1825) - 1)).toBe('3-5y');
      expect(label(days(1825))).toBe('>5y');
      expect(label(days(100000))).toBe('>5y');
    });

    it('a broken or negative rest is in the first bucket', () => {
      expect(label(-5)).toBe('<7d');
      expect(label(NaN)).toBe('<7d');
      expect(label(Infinity)).toBe('<7d');
    });
  });

  describe('generationsOf', () => {
    it('counts all 9 buckets, total, children (<= 24h) and adults (> 24h): exactly 24h is a child', () => {
      const found = generationsOf([card(0), card(DAY), card(DAY + 1), card(days(3)), card(days(7)), card(days(2000))]);
      expect(found.total).toBe(6);
      expect(found.children).toBe(2);
      expect(found.adults).toBe(4);
      expect(found.counts.length).toBe(9);
      expect(found.counts).toEqual([4, 1, 0, 0, 0, 0, 0, 0, 1]);
    });

    it('median and mean: odd, even, and one card', () => {
      expect(generationsOf([card(HOUR), card(3 * HOUR), card(10 * HOUR)]).median).toBe(3 * HOUR);
      expect(generationsOf([card(HOUR), card(3 * HOUR)]).median).toBe(2 * HOUR);
      expect(generationsOf([card(HOUR), card(3 * HOUR), card(8 * HOUR)]).mean).toBe(4 * HOUR);
      const one = generationsOf([card(5 * HOUR)]);
      expect(one.median).toBe(5 * HOUR);
      expect(one.mean).toBe(5 * HOUR);
    });

    it('the peak is the biggest bucket, the first one on a tie', () => {
      expect(LABELS[generationsOf(imageCards).peak as number]).toBe('1-2y');
      expect(LABELS[generationsOf([card(days(40)), card(days(1))]).peak as number]).toBe('<7d');
    });

    it('an empty scope: zeros, no peak, no NaN', () => {
      const found = generationsOf([]);
      expect(found).toEqual(jasmine.objectContaining({ total: 0, children: 0, adults: 0, median: 0, mean: 0 }));
      expect(found.peak).toBeUndefined();
      expect(found.counts).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    });
  });

  describe('daysText', () => {
    it('days with one decimal', () => {
      expect(daysText(days(623.5))).toBe('623.5d');
      expect(daysText(0)).toBe('0.0d');
      expect(daysText(days(2))).toBe('2.0d');
      expect(daysText(HOUR * 12)).toBe('0.5d');
    });
  });

  describe('parseStatus', () => {
    it('-f and --full are the same boolean flag, before or after the path', () => {
      expect(parseStatus([])).toEqual({ full: false, path: undefined });
      expect(parseStatus(['-f'])).toEqual({ full: true, path: undefined });
      expect(parseStatus(['--full'])).toEqual({ full: true, path: undefined });
      expect(parseStatus(['-f', 'French'])).toEqual({ full: true, path: 'French' });
      expect(parseStatus(['French', '--full'])).toEqual({ full: true, path: 'French' });
    });

    it('an unknown flag, two paths, a value on the flag and = are errors', () => {
      expect(() => parseStatus(['-x'])).toThrowError(STATUS_USAGE);
      expect(() => parseStatus(['--terms'])).toThrowError(STATUS_USAGE);
      expect(() => parseStatus(['a', 'b'])).toThrowError(STATUS_USAGE);
      expect(() => parseStatus(['-5'])).toThrowError(STATUS_USAGE);
      expect(() => parseStatus(['-f:1'])).toThrowError(/takes no value/);
      expect(() => parseStatus(['--full=1'])).toThrowError(/after a colon/);
    });
  });

  describe('renderFull', () => {
    const lines = renderFull(generationsOf(imageCards));
    const text = lines.join('\n');
    const rows = chartRows(lines);
    const cell = (row: string, bucket: number) => row.slice(row.indexOf('|') + 1 + bucket * 7, row.indexOf('|') + 1 + (bucket + 1) * 7);

    it('the summary: total, children, adults, median, mean in days with one decimal, the peak and its share', () => {
      expect(text).toContain('Full state (by rest)');
      expect(text).toMatch(/Total cards\s+2185/);
      expect(text).toMatch(/Children\s+\d+ \(rest <= 24h\)/);
      expect(text).toMatch(/Adults\s+\d+ \(rest > 24h\)/);
      expect(text).toMatch(/Median rest\s+\d+\.\dd/);
      expect(text).toMatch(/Mean rest\s+\d+\.\dd/);
      expect(text).toMatch(/Peak\s+1-2y {2}30% \(657\)/);
    });

    it('the y-axis: 14 rows, the top is the largest count, the ticks step by max / rows', () => {
      expect(rows.length).toBe(CHART_ROWS);
      const ticks = rows.map((row) => Number(/^ +(\d+) \|/.exec(row)?.[1]));
      expect(ticks).toEqual([657, 610, 563, 516, 469, 422, 375, 329, 282, 235, 188, 141, 94, 47]);
    });

    it('the axis |, the baseline +---, the labels of all 9 buckets and the counts under them', () => {
      const at = lines.findIndex((line) => /^ +\+-{63}$/.test(line));
      expect(at).toBe(lines.indexOf(rows[rows.length - 1]) + 1);
      const labels = lines[at + 1];
      const counts = lines[at + 2];
      expect(labels.trim().split(/\s+/)).toEqual(LABELS);
      expect(counts.trim().split(/\s+/)).toEqual(imageCounts.map(String));
      expect(lines.length).toBe(at + 3);
    });

    it('every bar stands above its label and count, the height follows the count', () => {
      const at = lines.findIndex((line) => /^ +\+-+$/.test(line));
      const labels = lines[at + 1];
      const counts = lines[at + 2];
      const base = lines[at].indexOf('+') + 1;
      imageCounts.forEach((count, bucket) => {
        const height = rows.filter((row) => cell(row, bucket).includes('\u2588')).length;
        expect(height).toBe(count === 0 ? 0 : Math.max(1, Math.round((count * CHART_ROWS) / 657)));
        const bar = rows.find((row) => cell(row, bucket).includes('\u2588'));
        if (!bar) return;
        const column = cell(bar, bucket).indexOf('\u2588') + base + bucket * 7;
        expect(labels.slice(base + bucket * 7, base + (bucket + 1) * 7)).toContain(LABELS[bucket]);
        expect(counts.slice(base + bucket * 7, base + (bucket + 1) * 7)).toContain(String(count));
        expect(column).toBeGreaterThanOrEqual(base + bucket * 7);
        expect(column).toBeLessThan(base + (bucket + 1) * 7);
      });
      expect(rows[0]).toContain('\u2588\u2588');
      expect(cell(rows[0], 5)).toContain('\u2588');
      expect(cell(rows[0], 6)).not.toContain('\u2588');
    });

    it('monospace: the rows of the chart are in the same columns; monochrome, no colour emoji, no NaN', () => {
      expect(new Set(rows.map((row) => row.indexOf('|'))).size).toBe(1);
      expect(text).not.toMatch(/[\u{1F300}-\u{1FAFF}\u2705\u274c]/u);
      expect(text).not.toContain('NaN');
      for (const line of lines) expect(line === '' || line.startsWith('  ')).toBeTrue();
    });

    it('a count of 0 is still printed under its label, and a non-empty bucket has at least one row of bar', () => {
      const few = renderFull(generationsOf([...Array.from({ length: 1000 }, () => card(days(400))), card(days(10))]));
      const fewRows = chartRows(few);
      expect(fewRows.filter((row) => cell(row, 1).includes('\u2588')).length).toBe(1);
      expect(few[few.length - 1].trim().split(/\s+/)).toEqual(['0', '1', '0', '0', '0', '1000', '0', '0', '0']);
    });

    it('wide counts widen the columns and keep the alignment', () => {
      const wide = renderFull(generationsOf(Array.from({ length: 123456 }, () => card(days(1)))));
      const labels = wide[wide.length - 2];
      const counts = wide[wide.length - 1];
      expect(counts).toContain('123456');
      expect(labels.trim().split(/\s+/)).toEqual(LABELS);
      expect(counts.indexOf('123456') + 3).toBeGreaterThan(labels.indexOf('<7d'));
    });

    it('an empty scope: zeros, no bars, the ticks are 0, no NaN', () => {
      const empty = renderFull(generationsOf([]));
      const emptyText = empty.join('\n');
      expect(emptyText).toMatch(/Total cards\s+0/);
      expect(emptyText).toMatch(/Peak\s+-/);
      expect(emptyText).toMatch(/Mean rest\s+0\.0d/);
      expect(emptyText).not.toContain('\u2588');
      expect(emptyText).not.toContain('NaN');
      expect(chartRows(empty).length).toBe(CHART_ROWS);
      expect(empty[empty.length - 2].trim().split(/\s+/)).toEqual(LABELS);
      expect(empty[empty.length - 1].trim().split(/\s+/)).toEqual(Array(9).fill('0'));
    });
  });
});
