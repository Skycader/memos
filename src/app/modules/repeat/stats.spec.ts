import { CardSPEC } from '../core/models/spec.model';
import { Review, ReviewKind } from '../database/services/db';
import { LEECH_FAILS, LEECH_TAG, markLeech, applyMeta, tally } from './meta';
import { DAY, HOUR } from './schedule';
import { percent, periods, pointsText, startOfDay, summarize } from './stats';

describe('stats', () => {
  /** a fixed noon, so "today" does not depend on when the test runs */
  const NOW = new Date(2026, 5, 15, 12, 0, 0).getTime();
  const review = (kind: ReviewKind, at: number, extra: Partial<Review> = {}): Review => ({
    card: 'c1',
    at,
    kind,
    rest: 0,
    tip: false,
    ...extra,
  });

  it('startOfDay is the local midnight', () => {
    const start = startOfDay(NOW);
    expect(new Date(start).getHours()).toBe(0);
    expect(NOW - start).toBe(12 * HOUR);
  });

  it('counts right (also same), wrong and fail; postponing is not an attempt', () => {
    const log = [
      review('right', NOW),
      review('same', NOW),
      review('wrong', NOW),
      review('fail', NOW),
      review('postpone', NOW),
    ];
    const row = summarize('x', log, 0);
    expect(row).toEqual(
      jasmine.objectContaining({ reviews: 5, right: 2, wrong: 1, fail: 1, postponed: 1 })
    );
    expect(row.accuracy).toBe(0.5);
  });

  it('accuracy is undefined with no attempt, and 1 with right answers only', () => {
    expect(summarize('x', [], 0).accuracy).toBeUndefined();
    expect(summarize('x', [review('postpone', NOW)], 0).accuracy).toBeUndefined();
    expect(summarize('x', [review('right', NOW)], 0).accuracy).toBe(1);
  });

  it('counts the answers after a tip, and there is no count of modes', () => {
    const log = [
      review('right', NOW),
      review('wrong', NOW, { tip: true }),
      review('right', NOW, { tip: true }),
      review('postpone', NOW, { tip: true }),
    ];
    const row = summarize('x', log, 0);
    expect(row.tips).toBe(2);
    expect('flipped' in row).toBeFalse();
  });

  it('periods: today starts at midnight, 7 days is today and six days before, all is everything', () => {
    const log = [
      review('right', NOW),
      review('right', startOfDay(NOW) - 1),
      review('right', startOfDay(NOW) - 6 * DAY),
      review('right', startOfDay(NOW) - 6 * DAY - 1),
    ];
    const [today, week, all] = periods(log, NOW);
    expect([today.name, week.name, all.name]).toEqual(['today', '7 days', 'all']);
    expect([today.right, week.right, all.right]).toEqual([1, 3, 4]);
  });

  it('percent rounds, and a dash is no attempt', () => {
    expect(percent(0.874)).toBe('87%');
    expect(percent(1)).toBe('100%');
    expect(percent(undefined)).toBe('-');
  });
});

describe('leech', () => {
  const spec = (extra: Partial<CardSPEC> = {}): CardSPEC => ({ status: [[], []], ...extra });

  it('a card is not a leech before the limit, and is one at it: the tag only', () => {
    let now = spec();
    for (let i = 1; i < LEECH_FAILS; i++) now = tally(now, 'fail');
    expect(now.fails).toBe(LEECH_FAILS - 1);
    expect(now.tags).toBeUndefined();

    now = tally(now, 'fail');
    expect(now.fails).toBe(LEECH_FAILS);
    expect('suspended' in now).toBeFalse();
    expect(now.tags).toEqual([LEECH_TAG]);
  });

  it('keeps the other tags, sorted', () => {
    const result = markLeech(spec({ fails: LEECH_FAILS, tags: ['food'] }));
    expect(result.tags).toEqual(['food', LEECH_TAG]);
  });

  it('a leech keeps its tag once: the next fail counts and adds nothing', () => {
    const again = tally(spec({ fails: LEECH_FAILS, tags: [LEECH_TAG] }), 'fail');
    expect(again.fails).toBe(LEECH_FAILS + 1);
    expect(again.tags).toEqual([LEECH_TAG]);
  });

  it('a right answer is never a leech', () => {
    const result = tally(spec({ fails: 20 }), 'right', HOUR);
    expect(result.tags).toBeUndefined();
  });

  it('an old suspended key of a card is ignored, and dropped when the meta is written', () => {
    const old = { status: [[], []], suspended: true } as unknown as CardSPEC;
    const after = applyMeta(old, { coef: 2 });
    expect('suspended' in after).toBeFalse();
    expect(after.coef).toBe(2);
  });
});

describe('stats: points of the journal', () => {
  const NOW = new Date(2026, 5, 15, 12, 0, 0).getTime();
  const line = (kind: ReviewKind, at: number, delta: number, extra: Partial<Review> = {}): Review => ({
    card: 'c1',
    at,
    kind,
    rest: 0,
    tip: false,
    delta,
    ...extra,
  });

  it('a day with a gain and a loss: income +3h, expense -1h, net +2h', () => {
    const log = [line('right', NOW, 3 * HOUR), line('fail', NOW, -HOUR)];
    const today = periods(log, NOW)[0];
    expect([today.income, today.expense, today.net]).toEqual([3 * HOUR, HOUR, 2 * HOUR]);
    expect(pointsText(today)).toEqual({ income: '+00:03:00', expense: '-00:01:00', net: '+00:02:00' });
  });

  it('the periods split the points by the day', () => {
    const log = [line('right', NOW, HOUR), line('right', startOfDay(NOW) - DAY, 2 * HOUR), line('fail', startOfDay(NOW) - 10 * DAY, -DAY)];
    const [today, week, all] = periods(log, NOW);
    expect([today.net, week.net, all.net]).toEqual([HOUR, 3 * HOUR, 3 * HOUR - DAY]);
  });

  it('manual lines move income and expense but are no attempt, no review, no tip', () => {
    const log = [line('manual', NOW, 5 * HOUR, { tip: true }), line('manual', NOW, -2 * HOUR)];
    const row = summarize('x', log, 0);
    expect([row.income, row.expense, row.net]).toEqual([5 * HOUR, 2 * HOUR, 3 * HOUR]);
    expect([row.reviews, row.right, row.wrong, row.fail, row.postponed, row.tips]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(row.accuracy).toBeUndefined();
  });

  it('postpone, wrong and the auditor have delta 0: they earn and lose nothing', () => {
    const row = summarize('x', [line('postpone', NOW, 0), line('wrong', NOW, 0), line('right', NOW, 0)], 0);
    expect([row.income, row.expense, row.net]).toEqual([0, 0, 0]);
  });

  it('an empty journal, and an old line with no delta, are zeros and not NaN', () => {
    const old = { card: 'c1', at: NOW, kind: 'right', rest: 1, tip: false } as Review;
    for (const log of [[], [old]]) {
      const row = periods(log, NOW)[2];
      expect([row.income, row.expense, row.net]).toEqual([0, 0, 0]);
      expect(pointsText(row)).toEqual({ income: '00:00:00', expense: '00:00:00', net: '+00:00:00' });
    }
  });

  it('a negative net is written with a minus', () => {
    expect(pointsText(summarize('x', [line('fail', NOW, -DAY)], 0)).net).toBe('-01:00:00');
  });
});
