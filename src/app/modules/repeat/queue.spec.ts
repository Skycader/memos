import {
  directoryPriorities,
  dueOrder,
  effectivePriority,
  parseQueue,
  queueTable,
  questionOf,
  QUEUE_PAGE,
} from './queue';
import { HOUR, MINUTE } from './schedule';

describe('queue', () => {
  const NOW = 1000000000000;
  const make = (
    id: string,
    prev: number,
    next: number,
    contents = ['Q', 'A'],
    qfields?: number[],
    suspended?: boolean
  ) => ({
    id,
    prev,
    next,
    contents,
    spec: { qfields, suspended } as { qfields?: number[]; suspended?: boolean },
  });

  it('lists only the due cards, the most needed first', () => {
    const items = [
      { card: make('a', NOW - 4 * HOUR, NOW - HOUR) },
      { card: make('b', NOW - 4 * HOUR, NOW - 3 * HOUR) },
      { card: make('c', NOW - HOUR, NOW + HOUR) },
    ];
    expect(dueOrder(items, NOW).map((item) => item.card.id)).toEqual(['b', 'a']);
  });

  it('breaks a tie by id, whatever the input order', () => {
    const items = ['z', 'a', 'm'].map((id) => ({ card: make(id, NOW - HOUR, NOW - MINUTE) }));
    expect(dueOrder(items, NOW).map((item) => item.card.id)).toEqual(['a', 'm', 'z']);
  });

  it('a card due exactly now is due', () => {
    expect(dueOrder([{ card: make('a', NOW, NOW) }], NOW).length).toBe(1);
  });

  it('the question is the first side, always the same', () => {
    expect(questionOf(make('a', 0, 0, ['Hund', 'dog']))).toBe('Hund');
  });

  it('the question is the question only side when there is one', () => {
    expect(questionOf(make('a', 0, 0, ['dog', 'Hund', 'der'], [2]))).toBe('der');
  });

  it('a card with nothing to type shows its first filled side', () => {
    expect(questionOf(make('a', 0, 0, ['', 'x'], [0]))).toBe('x');
  });

  it('parses full, a number and a path', () => {
    expect(parseQueue([])).toEqual({ limit: 0, path: undefined });
    expect(parseQueue(['f'])).toEqual({ limit: QUEUE_PAGE, path: undefined });
    expect(parseQueue(['full', 'French'])).toEqual({ limit: QUEUE_PAGE, path: 'French' });
    expect(parseQueue(['20'])).toEqual({ limit: 20, path: undefined });
    expect(parseQueue(['French'])).toEqual({ limit: 0, path: 'French' });
  });

  it('refuses 0 and too many words', () => {
    expect(() => parseQueue(['0'])).toThrowError(/1 or more/);
    expect(() => parseQueue(['5', 'a', 'b'])).toThrowError(/Usage: queue/);
  });

  it('the table is cut to the limit and says of how many', () => {
    const due = ['a', 'b', 'c'].map((id) => ({ card: make(id, NOW - 4 * HOUR, NOW - HOUR) }));
    const table = queueTable(due, 2, NOW);
    expect(table).toContain('showing 2 of 3 due');
    expect(table.split('\n')[0]).toContain('question');
    expect(table).toContain('00:01:00');
  });

  it('a card that is put aside (suspended) is never in the queue', () => {
    const items = [
      { card: make('a', NOW - 4 * HOUR, NOW - HOUR, ['Q', 'A'], undefined, true) },
      { card: make('b', NOW - 4 * HOUR, NOW - HOUR, ['Q', 'A'], undefined, false) },
      { card: make('c', NOW - 4 * HOUR, NOW - HOUR) },
    ];
    expect(dueOrder(items, NOW).map((item) => item.card.id)).toEqual(['b', 'c']);
  });

  describe('priority', () => {
    const dir = (id: string, owner: string, priority?: number) => ({ id, owner, priority });

    it('a directory takes its own priority, else the one above, else 0', () => {
      const map = directoryPriorities([
        dir('de', '/', 30),
        dir('de1', 'de'),
        dir('de2', 'de1', 5),
        dir('de3', 'de2'),
        dir('hi', '/'),
      ]);
      expect(map.get('de')).toBe(30);
      expect(map.get('de1')).toBe(30);
      expect(map.get('de2')).toBe(5);
      expect(map.get('de3')).toBe(5);
      expect(map.get('hi')).toBe(0);
    });

    it('a priority can be negative and 0 set on purpose stops the inheritance', () => {
      const map = directoryPriorities([dir('a', '/', 10), dir('b', 'a', 0), dir('c', 'a', -3)]);
      expect(map.get('b')).toBe(0);
      expect(map.get('c')).toBe(-3);
    });

    it('a loop or a missing owner does not hang and gives 0', () => {
      const map = directoryPriorities([dir('x', 'y'), dir('y', 'x'), dir('z', 'nobody')]);
      expect(map.get('x')).toBe(0);
      expect(map.get('y')).toBe(0);
      expect(map.get('z')).toBe(0);
    });

    it('a card has its own priority over the directory', () => {
      const map = new Map([['d', 20]]);
      expect(effectivePriority({ owner: 'd' }, map)).toBe(20);
      expect(effectivePriority({ owner: 'd', priority: 5 }, map)).toBe(5);
      expect(effectivePriority({ owner: 'd', priority: 0 }, map)).toBe(0);
      expect(effectivePriority({ owner: 'unknown' }, map)).toBe(0);
    });

    it('the higher priority goes first, even when the other card is more needed', () => {
      const late = { ...make('late', NOW - 10 * HOUR, NOW - 9 * HOUR), owner: 'hist' };
      const fresh = { ...make('fresh', NOW - HOUR, NOW - MINUTE), owner: 'de' };
      const map = new Map([
        ['de', 30],
        ['hist', 20],
      ]);
      const order = dueOrder([{ card: late }, { card: fresh }], NOW, map).map((item) => item.card.id);
      expect(order).toEqual(['fresh', 'late']);
    });

    it('inside one priority the order is the need, then the id', () => {
      const a = { ...make('a', NOW - 4 * HOUR, NOW - HOUR), owner: 'd' };
      const b = { ...make('b', NOW - 4 * HOUR, NOW - 3 * HOUR), owner: 'd' };
      const c = { ...make('c', NOW - 4 * HOUR, NOW - 3 * HOUR), owner: 'd' };
      const map = new Map([['d', 7]]);
      expect(dueOrder([{ card: c }, { card: a }, { card: b }], NOW, map).map((i) => i.card.id)).toEqual([
        'b',
        'c',
        'a',
      ]);
    });

    it('without priorities nothing changes', () => {
      const a = { ...make('a', NOW - 4 * HOUR, NOW - HOUR), owner: 'd' };
      const b = { ...make('b', NOW - 4 * HOUR, NOW - 3 * HOUR), owner: 'e' };
      expect(dueOrder([{ card: a }, { card: b }], NOW).map((i) => i.card.id)).toEqual(['b', 'a']);
    });

    it('the table shows a prio column only when something is set', () => {
      const card = { ...make('a', NOW - 4 * HOUR, NOW - HOUR), owner: 'd' };
      expect(queueTable([{ card }], 5, NOW).split('\n')[0]).not.toContain('prio');
      const table = queueTable([{ card }], 5, NOW, new Map([['d', 30]]));
      expect(table.split('\n')[0]).toContain('prio');
      expect(table.split('\n')[1]).toContain('30');
    });
  });
});
