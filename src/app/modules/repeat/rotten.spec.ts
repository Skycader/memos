import { rottenOf } from './rotten';
import { HOUR, MIN_INTERVAL, MINUTE, needOf } from './schedule';

describe('rottenOf', () => {
  const NOW = 1_000_000_000_000;
  /** a card with a rest of `rest` hours that became due `late` hours ago (negative: in so many hours) */
  const card = (rest: number, late: number) => ({ next: NOW - late * HOUR, prev: NOW - late * HOUR - rest * HOUR });

  it('6 h late with a rest of 24 h is 25%, 10 h late with a rest of 100 h is 10%', () => {
    expect(rottenOf(card(24, 6), NOW)).toBeCloseTo(0.25, 10);
    expect(rottenOf(card(100, 10), NOW)).toBeCloseTo(0.1, 10);
    expect(rottenOf(card(24, 6), NOW)).toBeGreaterThan(rottenOf(card(100, 10), NOW));
  });

  it('is 0 while the card is not due, and at the very moment it is', () => {
    expect(rottenOf(card(24, -5), NOW)).toBe(0);
    expect(rottenOf(card(24, 0), NOW)).toBe(0);
  });

  it('a rest shorter than MIN_INTERVAL counts as MIN_INTERVAL', () => {
    const fresh = { prev: NOW - 2 * MINUTE, next: NOW - MINUTE };
    expect(rottenOf(fresh, NOW)).toBeCloseTo(MINUTE / MIN_INTERVAL, 10);
    expect(rottenOf({ prev: NOW, next: NOW - MINUTE }, NOW)).toBeCloseTo(MINUTE / MIN_INTERVAL, 10);
  });

  it('is not needOf: it does not divide by the growth', () => {
    const late = card(24, 6);
    expect(needOf(late, NOW)).toBeCloseTo(0.125, 10);
    expect(rottenOf(late, NOW)).toBeCloseTo(2 * needOf(late, NOW), 10);
    expect(needOf(late, NOW, 4)).toBeCloseTo(0.0625, 10);
    expect(rottenOf(late, NOW)).toBeCloseTo(0.25, 10);
  });

  it('can be above 1: a card that waited longer than its whole rest', () => {
    expect(rottenOf(card(10, 30), NOW)).toBeCloseTo(3, 10);
  });
});
