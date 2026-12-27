import { auditCandidates, chooseAudit, isAuditFlag, parseAsk, rankMax } from './audit';
import { DAY } from './schedule';

describe('audit', () => {
  const NOW = 1_000_000_000_000;
  /** a card that rests `rest` days, due in `left` days (negative: already due) */
  const card = (id: string, rest: number, left: number, extra: { suspended?: boolean; review?: number } = {}) => ({
    card: { id, prev: NOW + left * DAY - rest * DAY, next: NOW + left * DAY, spec: extra },
  });

  describe('parseAsk', () => {
    const plain = { audit: false, max: false, count: 1, path: undefined };

    it('a plain ask is a path or nothing', () => {
      expect(parseAsk([])).toEqual(plain);
      expect(parseAsk(['French'])).toEqual({ ...plain, path: 'French' });
    });

    it('-r, --random and --review are the same: the auditor', () => {
      for (const flag of ['-r', '--random', '--review', '-R', '--RANDOM'])
        expect(parseAsk([flag])).toEqual({ ...plain, audit: true });
      expect(parseAsk(['-r', 'French'])).toEqual({ ...plain, audit: true, path: 'French' });
      expect(parseAsk(['French', '--review'])).toEqual({ ...plain, audit: true, path: 'French' });
    });

    it('--max takes the longest rests; --max:N takes N of them; --count:N draws N at random', () => {
      expect(parseAsk(['-r', '--max'])).toEqual({ ...plain, audit: true, max: true });
      expect(parseAsk(['-r', '--max:3', 'French'])).toEqual({ audit: true, max: true, count: 3, path: 'French' });
      expect(parseAsk(['--max:2', '--random'])).toEqual({ ...plain, audit: true, max: true, count: 2 });
      expect(parseAsk(['-r', '--count:5'])).toEqual({ ...plain, audit: true, count: 5 });
    });

    it('the old words are errors that say what to write', () => {
      expect(() => parseAsk(['r'])).toThrowError(/ask -r/);
      expect(() => parseAsk(['random'])).toThrowError(/ask -r/);
      expect(parseAsk(['-r', 'r']).path).toBe('r');
    });

    it('refuses a bad count, a value on a flag, = instead of :, an unknown option, two paths, auditor options on a plain ask', () => {
      expect(() => parseAsk(['-r', '--max:0'])).toThrowError(/1 or more/);
      expect(() => parseAsk(['-r', '--max:x'])).toThrowError(/number of cards/);
      expect(() => parseAsk(['-r', '--count'])).toThrowError(/needs a value/);
      expect(() => parseAsk(['-r', '--count:2', '--max:3'])).toThrowError(/Usage: ask/);
      expect(() => parseAsk(['-r:3'])).toThrowError(/takes no value/);
      expect(() => parseAsk(['-r', '--max=3'])).toThrowError(/after a colon.*--max:3/);
      expect(() => parseAsk(['-r', '--nope'])).toThrowError(/Unknown option/);
      expect(() => parseAsk(['a', 'b'])).toThrowError(/Usage: ask/);
      expect(() => parseAsk(['--max:3'])).toThrowError(/belong to the auditor/);
    });

    it('isAuditFlag knows the three names only', () => {
      expect(isAuditFlag('-r')).toBeTrue();
      expect(isAuditFlag('--Review')).toBeTrue();
      expect(isAuditFlag('r')).toBeFalse();
      expect(isAuditFlag('French')).toBeFalse();
      expect(isAuditFlag(undefined)).toBeFalse();
    });
  });

  describe('candidates', () => {
    it('are only the cards that are not due, and not put aside', () => {
      const items = [
        card('due', 1, -1),
        card('now', 1, 0),
        card('far', 300, 290),
        card('aside', 300, 290, { suspended: true }),
        card('soon', 1, 1),
      ];
      expect(auditCandidates(items, NOW).map(({ card }) => card.id)).toEqual(['far', 'soon']);
    });

    it('none: nothing is chosen, in either way', () => {
      const items = [card('due', 1, -1), card('aside', 5, 5, { suspended: true })];
      expect(chooseAudit(items, NOW, { max: false, count: 3 })).toEqual([]);
      expect(chooseAudit(items, NOW, { max: true, count: 3 })).toEqual([]);
      expect(chooseAudit([], NOW, { max: false, count: 1 })).toEqual([]);
    });
  });

  describe('max', () => {
    it('longest rest first, then the fewest audits, then the id', () => {
      const items = [
        card('A', 300, 290, { review: 2 }),
        card('B', 300, 290),
        card('C', 30, 20),
        card('D', 300, 290),
      ];
      expect(rankMax(items).map(({ card }) => card.id)).toEqual(['B', 'D', 'A', 'C']);
    });

    it('a card that was audited drops behind an equally long one that was not', () => {
      const items = [card('A', 300, 290), card('B', 300, 290)];
      expect(chooseAudit(items, NOW, { max: true, count: 1 })[0].card.id).toBe('A');
      items[0].card.spec.review = 1;
      expect(chooseAudit(items, NOW, { max: true, count: 1 })[0].card.id).toBe('B');
    });

    it('takes the first N and does not touch the list it is given', () => {
      const items = [card('C', 30, 20), card('A', 300, 290), card('B', 100, 90)];
      expect(chooseAudit(items, NOW, { max: true, count: 2 }).map(({ card }) => card.id)).toEqual(['A', 'B']);
      expect(items.map(({ card }) => card.id)).toEqual(['C', 'A', 'B']);
    });

    it('does not use the random number at all', () => {
      const items = [card('A', 300, 290), card('B', 100, 90)];
      const random = () => {
        throw new Error('random was used');
      };
      expect(() => chooseAudit(items, NOW, { max: true, count: 2 }, random)).not.toThrow();
    });
  });

  describe('random choice', () => {
    const items = () => [card('a', 5, 5), card('b', 5, 5), card('c', 5, 5), card('d', 1, -1)];

    it('is uniform over the candidates, the given number decides', () => {
      expect(chooseAudit(items(), NOW, { max: false, count: 1 }, () => 0)[0].card.id).toBe('a');
      expect(chooseAudit(items(), NOW, { max: false, count: 1 }, () => 0.5)[0].card.id).toBe('b');
      expect(chooseAudit(items(), NOW, { max: false, count: 1 }, () => 0.99)[0].card.id).toBe('c');
    });

    it('never picks a due card', () => {
      for (let i = 0; i < 50; i++)
        expect(chooseAudit(items(), NOW, { max: false, count: 3 }).every(({ card }) => card.id !== 'd')).toBeTrue();
    });

    it('N draws never repeat a card inside one call, and stop when the candidates end', () => {
      const three = chooseAudit(items(), NOW, { max: false, count: 3 });
      expect(new Set(three.map(({ card }) => card.id)).size).toBe(3);
      const more = chooseAudit(items(), NOW, { max: false, count: 10 });
      expect(more.length).toBe(3);
      expect(new Set(more.map(({ card }) => card.id)).size).toBe(3);
    });
  });
});
