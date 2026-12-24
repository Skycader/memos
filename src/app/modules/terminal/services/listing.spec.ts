import { Card, Directory } from '../../database/services/db';
import { DAY, HOUR, MINUTE } from '../../repeat/schedule';
import { lsOptions } from '../commands/navigation';
import { cardTable, dirTable, nextCell } from './listing';

describe('listing', () => {
  const NOW = 1000000000000;
  const card = (extra: Partial<Card> = {}, spec: Partial<Card['spec']> = {}): Card => ({
    id: 'aB3x',
    owner: 'd',
    contents: ['Un chat', 'A cat'],
    prev: NOW - HOUR,
    next: NOW + HOUR,
    spec: { status: [[], []], ...spec },
    ...extra,
  });
  const dir = (extra: Partial<Directory> = {}): Directory => ({
    id: 'kT9p',
    owner: '/',
    icon: '🇫🇷',
    title: 'French',
    fields: ['Original', 'Translation'],
    ...extra,
  });

  describe('lsOptions', () => {
    it('reads kinds, the page and full in any order', () => {
      expect(lsOptions([])).toEqual({ dirs: true, cards: true, full: false, page: 1 });
      expect(lsOptions(['c', 'f', '2'])).toEqual({ dirs: false, cards: true, full: true, page: 2 });
      expect(lsOptions(['3', '-full', '-d'])).toEqual({ dirs: true, cards: false, full: true, page: 3 });
      expect(lsOptions(['FULL']).full).toBeTrue();
    });

    it('refuses what is none of these', () => {
      expect(() => lsOptions(['x'])).toThrowError(/Usage: ls/);
      expect(() => lsOptions(['1', '2'])).toThrowError(/Usage: ls/);
      expect(() => lsOptions(['0'])).toThrowError(/counted from 1/);
    });
  });

  describe('dirTable', () => {
    it('lists id, name with the icon, and the sides', () => {
      const lines = dirTable([dir(), dir({ id: 'zz', icon: '', title: 'Bare', fields: [] })]);
      expect(lines[0]).toBe(' * Directories');
      expect(lines[2]).toBe('id    name       sides');
      expect(lines[4]).toBe('kT9p  🇫🇷 French  Original, Translation');
      expect(lines[5]).toBe('zz    Bare       -');
    });

    it('shows prio only when a directory has one, and always in full', () => {
      expect(dirTable([dir()]).join('\n')).not.toContain('prio');
      const set = dirTable([dir({ priority: 30 })]);
      expect(set[2]).toContain('prio');
      expect(set[4]).toMatch(/30$/);
      expect(dirTable([dir()], true)[2]).toContain('prio');
    });
  });

  describe('cardTable', () => {
    it('has a column for every side, named after the sides of the directory', () => {
      const lines = cardTable([card()], ['Original', 'Translation'], NOW);
      expect(lines[0]).toBe(' * Cards');
      expect(lines[2]).toMatch(/^id\s+Original\s+Translation\s+next$/);
      expect(lines[4]).toMatch(/^aB3x\s+Un chat\s+A cat\s+in 00:01:00$/);
    });

    it('names sides that have no name, and marks the question only side with a ?', () => {
      const lines = cardTable([card({}, { qfields: [0] })], [], NOW);
      expect(lines[2]).toMatch(/Side 1\s+Side 2/);
      expect(lines[4]).toContain('?Un chat');
    });

    it('a card that is due says due', () => {
      expect(nextCell(card({ next: NOW }), NOW)).toBe('due');
      expect(nextCell(card({ next: NOW - DAY }), NOW)).toBe('due');
      expect(nextCell(card({ next: NOW + 90 * MINUTE }), NOW)).toBe('in 00:01:30');
    });

    it('shows prio without full only when a card has a priority', () => {
      expect(cardTable([card()], ['A', 'B'], NOW).join('\n')).not.toContain('prio');
      const lines = cardTable([card({ priority: -4 })], ['A', 'B'], NOW);
      expect(lines[2]).toContain('prio');
      expect(lines[4]).toMatch(/-4$/);
    });

    it('full adds the rest, the meta fields and the counters; what is not set is a dash', () => {
      const plain = cardTable([card()], ['A', 'B'], NOW, true);
      expect(plain[2].split(/\s+/)).toEqual([
        'id', 'A', 'B', 'next', 'rest', 'prio', 'max', 'coef', 'laps', 'fails', 'rew', 'best', 'tags', 'tip', 'aside',
      ]);
      /** id, two sides (2 words each), next (2 words), then: rest prio max coef laps fails rew best tags tip aside */
      expect(plain[4].split(/\s+/)).toEqual([
        'aB3x', 'Un', 'chat', 'A', 'cat', 'in', '00:01:00', '00:02:00', '-', '-', '-', '0', '0', '0', '-', '-', '-', '-',
      ]);
    });

    it('full shows every field of a card that has them', () => {
      const lines = cardTable(
        [
          card(
            { priority: 30 },
            {
              maxInterval: DAY,
              coef: 1.5,
              tip: 'der Hund',
              tags: ['food', 'street'],
              laps: 7,
              fails: 2,
              review: 4,
              maxReached: 3 * DAY,
            }
          ),
        ],
        ['A', 'B'],
        NOW,
        true
      );
      const row = lines[4];
      for (const part of ['01:00:00', '1.5', '03:00:00', '#food #street', 'der Hund', '30', '7', '2', '4'])
        expect(row).toContain(part);
      expect(row).toContain('00:02:00');
    });

    it('full says yes under aside for a card that is put aside, and shows it', () => {
      const lines = cardTable([card({}, { suspended: true, tags: ['leech'] })], ['A', 'B'], NOW, true);
      expect(lines[4]).toMatch(/#leech\s+-\s+yes$/);
    });

    it('cuts a long side and a long tip, keeps the table in line', () => {
      const long = 'x'.repeat(80);
      const lines = cardTable([card({ contents: [long, 'b'] }, { tip: long })], ['A', 'B'], NOW, true);
      for (const line of lines.slice(2)) expect(line.length).toBeLessThan(220);
      expect(lines[4]).toContain('…');
    });

    it('every row has its columns under the header', () => {
      const lines = cardTable(
        [card({ id: 'a1' }), card({ id: 'bb22', contents: ['日本', 'Japan'] })],
        ['A', 'B'],
        NOW
      );
      const at = lines[2].indexOf('B');
      expect(lines[4].charAt(at)).toBe('A');
      expect(lines[5].slice(0, 4)).toBe('bb22');
    });
  });
});
