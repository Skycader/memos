import { CardSPEC } from '../core/models/spec.model';
import { Review, ReviewKind } from '../database/services/db';
import { LEECH_FAILS, LEECH_TAG, markLeech, parseSuspended, applyMeta, tally } from './meta';
import { DAY, HOUR } from './schedule';
import { percent, periods, startOfDay, summarize } from './stats';

describe('stats', () => {
  /** a fixed noon, so "today" does not depend on when the test runs */
  const NOW = new Date(2026, 5, 15, 12, 0, 0).getTime();
  const review = (kind: ReviewKind, at: number, extra: Partial<Review> = {}): Review => ({
    card: 'c1',
    at,
    kind,
    rest: 0,
    tip: false,
    mode: 'type',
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

  it('counts the flip answers and the answers after a tip', () => {
    const log = [
      review('right', NOW, { mode: 'flip' }),
      review('wrong', NOW, { mode: 'flip', tip: true }),
      review('right', NOW, { tip: true }),
      review('postpone', NOW, { mode: 'flip', tip: true }),
    ];
    const row = summarize('x', log, 0);
    expect(row.flipped).toBe(2);
    expect(row.tips).toBe(2);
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

  it('a card is not a leech before the limit, and is one at it: tag and put aside', () => {
    let now = spec();
    for (let i = 1; i < LEECH_FAILS; i++) now = tally(now, 'fail');
    expect(now.fails).toBe(LEECH_FAILS - 1);
    expect(now.suspended).toBeUndefined();
    expect(now.tags).toBeUndefined();

    now = tally(now, 'fail');
    expect(now.fails).toBe(LEECH_FAILS);
    expect(now.suspended).toBeTrue();
    expect(now.tags).toEqual([LEECH_TAG]);
  });

  it('keeps the other tags, sorted', () => {
    const result = markLeech(spec({ fails: LEECH_FAILS, tags: ['food'] }));
    expect(result.tags).toEqual(['food', LEECH_TAG]);
  });

  it('a card taken back is not put aside again by the next fail', () => {
    const back = applyMeta(spec({ fails: LEECH_FAILS, tags: [LEECH_TAG], suspended: true }), { suspended: false });
    expect(back.suspended).toBeUndefined();
    const again = tally(back, 'fail');
    expect(again.fails).toBe(LEECH_FAILS + 1);
    expect(again.suspended).toBeUndefined();
  });

  it('a right answer is never a leech', () => {
    const result = tally(spec({ fails: 20 }), 'right', HOUR);
    expect(result.suspended).toBeUndefined();
  });

  it('parseSuspended reads yes and no in a few ways, nothing else', () => {
    for (const word of ['yes', 'ON', 'true', '1']) expect(parseSuspended(word)).toBeTrue();
    for (const word of ['no', 'off', 'False', '0']) expect(parseSuspended(word)).toBeFalse();
    expect(() => parseSuspended('')).toThrowError(/yes or no/);
    expect(() => parseSuspended('maybe')).toThrowError(/yes or no/);
  });

  it('applyMeta puts a card aside and takes it back', () => {
    expect(applyMeta(spec(), { suspended: true }).suspended).toBeTrue();
    const back = applyMeta(spec({ suspended: true }), { suspended: false });
    expect('suspended' in back).toBeFalse();
  });
});
