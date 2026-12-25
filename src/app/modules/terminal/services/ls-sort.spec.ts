import { dueOrder } from '../../repeat/queue';
import { HOUR } from '../../repeat/schedule';
import { LS_PAGE_SIZE, parseSort, slicePage, sortCards } from './ls-sort';

describe('ls-sort', () => {
  const NOW = 1_000_000_000_000;
  /** a card with a rest of `rest` h that is `late` h late (negative: not due, due in so many h) */
  const card = (id: string, rest: number, late: number, extra: { owner?: string; priority?: number } = {}) => ({
    id,
    next: NOW - late * HOUR,
    prev: NOW - late * HOUR - rest * HOUR,
    spec: {},
    ...extra,
  });
  const ids = (cards: { id: string }[]) => cards.map((c) => c.id).join();

  describe('parseSort', () => {
    it('knows the names and the short forms, with the default direction of each', () => {
      expect(parseSort('rotten')).toEqual({ key: 'rotten', desc: true });
      expect(parseSort('r')).toEqual({ key: 'rotten', desc: true });
      expect(parseSort('interval')).toEqual({ key: 'interval', desc: true });
      expect(parseSort('i')).toEqual({ key: 'interval', desc: true });
      expect(parseSort('last-repeat')).toEqual({ key: 'last-repeat', desc: true });
      expect(parseSort('last')).toEqual({ key: 'last-repeat', desc: true });
      expect(parseSort('repeat-in')).toEqual({ key: 'repeat-in', desc: false });
      expect(parseSort('in')).toEqual({ key: 'repeat-in', desc: false });
      expect(parseSort('queue').key).toBe('queue');
      expect(parseSort('Q').key).toBe('queue');
    });

    it(':asc and :desc change the direction of the others, not of the queue', () => {
      expect(parseSort('i:asc')).toEqual({ key: 'interval', desc: false });
      expect(parseSort('in:desc')).toEqual({ key: 'repeat-in', desc: true });
      expect(parseSort('rotten:ASC').desc).toBeFalse();
      expect(parseSort('queue:asc')).toEqual(parseSort('queue:desc'));
    });

    it('refuses an unknown criterion, a bad direction and a third part', () => {
      expect(() => parseSort('x')).toThrowError(/Sort by rotten/);
      expect(() => parseSort('r:up')).toThrowError(/Sort by rotten/);
      expect(() => parseSort('r:asc:x')).toThrowError(/Sort by rotten/);
      expect(() => parseSort('')).toThrowError(/Sort by rotten/);
    });
  });

  describe('sortCards', () => {
    /** a: 25% rotten, rest 24 h; b: 10% rotten, rest 100 h; c: not due, rest 300 h, due in 50 h */
    const a = card('a', 24, 6);
    const b = card('b', 100, 10);
    const c = card('c', 300, -50);
    const all = [c, b, a];

    it('rotten: from the most rotten, not due cards (0) at the end', () => {
      expect(ids(sortCards(all, NOW, parseSort('rotten')))).toBe('a,b,c');
      expect(ids(sortCards(all, NOW, parseSort('rotten:asc')))).toBe('c,b,a');
    });

    it('interval: the longest rest first', () => {
      expect(ids(sortCards(all, NOW, parseSort('interval')))).toBe('c,b,a');
      expect(ids(sortCards(all, NOW, parseSort('i:asc')))).toBe('a,b,c');
    });

    it('last-repeat: the longest since the last repeat first (now - prev)', () => {
      /** a: 30 h, b: 110 h, c: 250 h */
      expect(ids(sortCards(all, NOW, parseSort('last')))).toBe('c,b,a');
      expect(ids(sortCards(all, NOW, parseSort('last:asc')))).toBe('a,b,c');
    });

    it('repeat-in: the soonest first (next - now), the late ones before the future ones', () => {
      expect(ids(sortCards(all, NOW, parseSort('in')))).toBe('b,a,c');
      expect(ids(sortCards(all, NOW, parseSort('in:desc')))).toBe('c,a,b');
    });

    it('equal cards go by id, whatever the direction, whatever the order they came in', () => {
      const twins = [card('z', 24, 6), card('m', 24, 6), card('q', 24, 6)];
      expect(ids(sortCards(twins, NOW, parseSort('rotten')))).toBe('m,q,z');
      expect(ids(sortCards(twins, NOW, parseSort('rotten:asc')))).toBe('m,q,z');
      expect(ids(sortCards([...twins].reverse(), NOW, parseSort('interval')))).toBe('m,q,z');
    });

    it('does not change the list it is given', () => {
      const given = [c, b, a];
      sortCards(given, NOW, parseSort('rotten'));
      expect(ids(given)).toBe('c,b,a');
    });

    it('queue is the order of ask, with the priorities, then the cards that are not due, the soonest first', () => {
      const cards = [
        card('x1', 24, -3),
        card('x2', 24, 6, { owner: 'low' }),
        card('x3', 100, 10, { owner: 'high' }),
        card('x4', 24, -1),
        card('x5', 24, 1, { owner: 'low' }),
        { ...card('x6', 24, 6, { owner: 'low' }), spec: { suspended: true } },
      ];
      const priorities = new Map([
        ['high', 30],
        ['low', 0],
      ]);
      const asked = dueOrder(
        cards.map((item) => ({ card: item })),
        NOW,
        priorities
      ).map(({ card: item }) => item.id);
      const sorted = ids(sortCards(cards, NOW, parseSort('queue'), priorities));
      /** the high priority first although x2 is more rotten; the due ones are those of ask; the rest by `next` */
      expect(sorted.split(',').slice(0, asked.length)).toEqual(asked);
      expect(sorted).toBe('x3,x2,x5,x6,x4,x1');
      expect(ids(sortCards(cards, NOW, parseSort('queue:asc'), priorities))).toBe(sorted);
    });
  });

  describe('slicePage', () => {
    const cards = Array.from({ length: 25 }, (_, at) => at + 1);

    it('skips (page - 1) * size and takes size', () => {
      expect(slicePage(cards, 1, LS_PAGE_SIZE, false)).toEqual(cards.slice(0, 10));
      expect(slicePage(cards, 2, LS_PAGE_SIZE, false)).toEqual(cards.slice(10, 20));
      expect(slicePage(cards, 3, LS_PAGE_SIZE, false)).toEqual(cards.slice(20));
      expect(slicePage(cards, 2, 100, false)).toEqual([]);
    });

    it('page 2 of size 5 starts at the sixth card; fewer cards left show all that is left', () => {
      expect(slicePage(cards, 2, 5, false)).toEqual([6, 7, 8, 9, 10]);
      expect(slicePage(cards, 6, 5, false)).toEqual([]);
      expect(slicePage(cards, 3, 12, false)).toEqual([25]);
    });

    it('whole: no cut at all', () => {
      expect(slicePage(cards, 1, 10, true).length).toBe(25);
    });
  });
});
