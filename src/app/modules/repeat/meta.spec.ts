import { CardSPEC } from '../core/models/spec.model';
import {
  applyMeta,
  applyTags,
  COEF_MAX,
  markLeech,
  normalizeTag,
  parseCoef,
  parseMaxInterval,
  parseTagFilter,
  parseTags,
  tally,
} from './meta';
import { DAY, GROWTH, GROWTH_WITH_TIP, growthOf, HOUR, intervalOf, MINUTE, same, succeed } from './schedule';

describe('meta', () => {
  const NOW = 1000000000000;
  const spec = (extra: Partial<CardSPEC> = {}): CardSPEC => ({ status: [[], []], ...extra });

  describe('parseMaxInterval', () => {
    it('reads 30m, 2h, 1d and the dd:hh:mm of the chips', () => {
      expect(parseMaxInterval('30m')).toBe(30 * MINUTE);
      expect(parseMaxInterval('1d')).toBe(DAY);
      expect(parseMaxInterval('01:00:00')).toBe(DAY);
      expect(parseMaxInterval('00:02:30')).toBe(2 * HOUR + 30 * MINUTE);
    });

    it('nothing, default and none take the limit away', () => {
      for (const word of ['', 'default', 'NONE']) expect(parseMaxInterval(word)).toBeNull();
    });

    it('refuses what is not a time or is zero', () => {
      expect(() => parseMaxInterval('soon')).toThrowError(/Time looks like/);
      expect(() => parseMaxInterval('0m')).toThrowError(/Time looks like/);
      expect(() => parseMaxInterval('00:00:00')).toThrowError(/zero/);
    });
  });

  describe('parseCoef', () => {
    it('reads a number above 0, with a dot or a comma', () => {
      expect(parseCoef('1.5')).toBe(1.5);
      expect(parseCoef('1,1')).toBe(1.1);
      expect(parseCoef('3')).toBe(3);
    });

    it('nothing and default go back to the global growth (null)', () => {
      expect(parseCoef('')).toBeNull();
      expect(parseCoef('default')).toBeNull();
    });

    it('refuses 0, negative, words, too large and half numbers', () => {
      for (const text of ['0', '-1', 'big', '1.', '.5', '1e2', String(COEF_MAX + 1)])
        expect(() => parseCoef(text)).toThrowError(/Coef is a number/);
    });
  });

  describe('tags', () => {
    it('normalizes: lower case, no # (a tag is food, not #food)', () => {
      expect(normalizeTag('Food')).toBe('food');
      expect(() => normalizeTag('#food')).toThrowError(/A tag is a word/);
      expect(normalizeTag('stra\u00dfe')).toBe('stra\u00dfe');
    });

    it('refuses tags with spaces or symbols', () => {
      expect(() => normalizeTag('a b')).toThrowError(/A tag is a word/);
      expect(() => normalizeTag('#')).toThrowError(/A tag is a word/);
      expect(() => normalizeTag('a,b')).toThrowError(/A tag is a word/);
    });

    it('a list sets, -x takes out, nothing clears; a comma separates, no # and no +', () => {
      expect(parseTags('food,street')).toEqual({ set: ['food', 'street'] });
      expect(parseTags('food')).toEqual({ set: ['food'] });
      expect(parseTags('Food, Food')).toEqual({ set: ['food'] });
      expect(parseTags('-food,-street')).toEqual({ remove: ['food', 'street'] });
      expect(parseTags('-food')).toEqual({ remove: ['food'] });
      expect(parseTags('')).toEqual({ set: [] });
      expect(parseTags(',')).toEqual({ set: [] });
    });

    it('refuses a mixed list, # and +, and a bad word', () => {
      expect(() => parseTags('food,-street')).toThrowError(/not both/);
      expect(() => parseTags('#food')).toThrowError(/no #/);
      expect(() => parseTags('+food')).toThrowError(/no \+/);
      expect(() => parseTags('a b')).toThrowError(/A tag is a word/);
      expect(() => parseTags('a|b')).toThrowError(/A tag is a word/);
    });

    it('parseTagFilter: a plain list to look for', () => {
      expect(parseTagFilter('food,people')).toEqual(['food', 'people']);
      expect(parseTagFilter('')).toEqual([]);
      expect(() => parseTagFilter('-food')).toThrowError(/plain words/);
      expect(() => parseTagFilter('#food')).toThrowError(/no #/);
    });

    it('applies set, add and remove; sorted, no repeats', () => {
      expect(applyTags(['b'], { set: ['z', 'a', 'z'] })).toEqual(['a', 'z']);
      expect(applyTags(['b'], { add: ['a', 'b'] })).toEqual(['a', 'b']);
      expect(applyTags(['a', 'b'], { remove: ['a', 'nope'] })).toEqual(['b']);
      expect(applyTags(undefined, { add: ['x'] })).toEqual(['x']);
      expect(applyTags(['a'], { set: [] })).toEqual([]);
    });
  });

  describe('applyMeta', () => {
    it('sets the fields and keeps everything else of the spec', () => {
      const result = applyMeta(spec({ qfields: [0], laps: 3 }), {
        maxInterval: DAY,
        coef: 1.5,
        tip: 'der Hund',
        tags: { set: ['food'] },
      });
      expect(result).toEqual({
        status: [[], []],
        qfields: [0],
        laps: 3,
        maxInterval: DAY,
        coef: 1.5,
        tip: 'der Hund',
        tags: ['food'],
      });
    });

    it('null takes a field away so it is not kept at all', () => {
      const result = applyMeta(spec({ maxInterval: DAY, coef: 3, tip: 'x', tags: ['a'] }), {
        maxInterval: null,
        coef: null,
        tip: null,
        tags: { set: [] },
      });
      expect(result).toEqual({ status: [[], []] });
      expect('tags' in result).toBeFalse();
    });

    it('a field that is not asked stays, the old spec is not changed', () => {
      const old = spec({ coef: 2, tags: ['a'] });
      const result = applyMeta(old, { tip: 'hello' });
      expect(result.coef).toBe(2);
      expect(result.tags).toEqual(['a']);
      expect(old.tip).toBeUndefined();
    });
  });

  describe('counters', () => {
    it('a right answer: laps + 1, maxReached is the longest rest so far', () => {
      let now = tally(spec(), 'right', 2 * HOUR);
      expect(now.laps).toBe(1);
      expect(now.maxReached).toBe(2 * HOUR);
      now = tally(now, 'right', HOUR);
      expect(now.laps).toBe(2);
      expect(now.maxReached).toBe(2 * HOUR);
      now = tally(now, 'right', 5 * HOUR);
      expect(now.maxReached).toBe(5 * HOUR);
    });

    it('a right answer moves the round on by one, from 0 when there is none', () => {
      let now = tally(spec(), 'right', HOUR);
      expect(now.round).toBe(1);
      now = tally(now, 'right', HOUR);
      expect(now.round).toBe(2);
      expect(tally(spec({ round: 7 }), 'right', HOUR).round).toBe(8);
    });

    describe('review (the early repeats of ask r)', () => {
      it('audit: review + 1 and round + 1, no laps, no fails, no maxReached', () => {
        const after = tally(spec({ laps: 5, fails: 2, maxReached: 3 * HOUR, round: 4 }), 'audit', 9 * HOUR);
        expect(after).toEqual({ status: [[], []], laps: 5, fails: 2, maxReached: 3 * HOUR, round: 5, review: 1 });
        expect(tally(after, 'audit').review).toBe(2);
      });

      it('audit from nothing: review 1, round 1', () => {
        const after = tally(spec(), 'audit');
        expect(after.review).toBe(1);
        expect(after.round).toBe(1);
        expect('laps' in after).toBeFalse();
        expect('maxReached' in after).toBeFalse();
      });

      it('right clears review: the field is dropped, not kept at 0', () => {
        const after = tally(spec({ review: 3 }), 'right', HOUR);
        expect('review' in after).toBeFalse();
        expect(after.laps).toBe(1);
        expect('review' in tally(spec(), 'right', HOUR)).toBeFalse();
      });

      it('fail clears review and counts the fail', () => {
        const after = tally(spec({ review: 3, fails: 1 }), 'fail');
        expect('review' in after).toBeFalse();
        expect(after.fails).toBe(2);
      });

      it('the eighth fail after audits is a leech and review is 0', () => {
        const after = tally(spec({ review: 2, fails: 7 }), 'fail');
        expect(after.fails).toBe(8);
        expect(after.suspended).toBeTrue();
        expect(after.tags).toContain('leech');
        expect('review' in after).toBeFalse();
      });

      it('does not change the spec it is given', () => {
        const before = spec({ review: 1 });
        tally(before, 'audit');
        tally(before, 'right', HOUR);
        tally(before, 'fail');
        expect(before).toEqual({ status: [[], []], review: 1 });
      });
    });

    it('a fail keeps the round, it is never reset', () => {
      expect(tally(spec({ round: 3 }), 'fail').round).toBe(3);
      expect('round' in tally(spec(), 'fail')).toBeFalse();
    });

    it('a fail: fails + 1, laps and maxReached stay', () => {
      const before = spec({ laps: 4, maxReached: 3 * HOUR });
      const after = tally(before, 'fail');
      expect(after).toEqual({ status: [[], []], laps: 4, maxReached: 3 * HOUR, fails: 1 });
      expect(tally(after, 'fail').fails).toBe(2);
    });

    it('does not change the spec it is given', () => {
      const before = spec();
      tally(before, 'right', HOUR);
      expect(before).toEqual({ status: [[], []] });
    });
  });

  describe('born (read only)', () => {
    const BORN = NOW - 40 * DAY;

    it('tally keeps born on right, fail and audit', () => {
      const before = spec({ born: BORN, review: 2 });
      for (const result of ['right', 'fail', 'audit'] as const)
        expect(tally(before, result, HOUR).born).toBe(BORN);
    });

    it('a leech keeps born when it is put aside', () => {
      const leech = tally(spec({ born: BORN, fails: 7 }), 'fail');
      expect(leech.suspended).toBeTrue();
      expect(leech.born).toBe(BORN);
      expect(markLeech(spec({ born: BORN, fails: 9 })).born).toBe(BORN);
    });

    it('applyMeta keeps born whatever is edited or taken away', () => {
      const before = spec({ born: BORN, coef: 3, tip: 'x', tags: ['a'], maxInterval: HOUR });
      const edited = applyMeta(before, {
        coef: null,
        tip: null,
        maxInterval: null,
        tags: { set: [] },
        suspended: true,
      });
      expect(edited.born).toBe(BORN);
      expect(applyMeta(before, { coef: 1.5 }).born).toBe(BORN);
    });

    it('a spec without born stays without it: it is never invented', () => {
      for (const after of [tally(spec(), 'right', HOUR), tally(spec(), 'fail'), applyMeta(spec(), { coef: 2 })])
        expect('born' in after).toBeFalse();
    });
  });

  describe('growth and the limit of a card', () => {
    const card = (extra: Partial<CardSPEC> = {}) => ({
      prev: NOW - HOUR,
      next: NOW,
      spec: spec(extra),
    });

    it('without settings the growth is as it was', () => {
      expect(growthOf(card())).toBe(GROWTH);
      expect(intervalOf(succeed(NOW, card()))).toBe(2 * HOUR);
      expect(growthOf(card(), true)).toBe(GROWTH_WITH_TIP);
    });

    it('coef is the own growth; a bad value falls back to the global one', () => {
      expect(intervalOf(succeed(NOW, card({ coef: 1.5 })))).toBe(1.5 * HOUR);
      expect(intervalOf(succeed(NOW, card({ coef: 3 })))).toBe(3 * HOUR);
      expect(growthOf(card({ coef: 0 }))).toBe(GROWTH);
      expect(growthOf(card({ coef: -2 }))).toBe(GROWTH);
      expect(growthOf(card({ coef: NaN }))).toBe(GROWTH);
    });

    it('with a tip the growth is a quarter less, never below 1', () => {
      expect(growthOf(card({ coef: 4 }), true)).toBe(3);
      expect(growthOf(card({ coef: 1.1 }), true)).toBe(1);
      expect(intervalOf(succeed(NOW, card({ coef: 4 }), true))).toBe(3 * HOUR);
    });

    it('maxInterval cuts the rest after a right answer', () => {
      const result = succeed(NOW, card({ maxInterval: 90 * MINUTE }));
      expect(intervalOf(result)).toBe(90 * MINUTE);
      expect(result.prev).toBe(NOW);
    });

    it('maxInterval does not lengthen a rest that is shorter', () => {
      expect(intervalOf(succeed(NOW, card({ maxInterval: DAY })))).toBe(2 * HOUR);
    });

    it('same is cut too; a card without settings is as before', () => {
      expect(intervalOf(same(NOW, card({ maxInterval: 30 * MINUTE })))).toBe(30 * MINUTE);
      expect(intervalOf(same(NOW, card()))).toBe(HOUR);
    });

    it('a plain schedule (no spec) still works', () => {
      expect(intervalOf(succeed(NOW, { prev: NOW - HOUR, next: NOW }))).toBe(2 * HOUR);
    });
  });
});

