import { Card, Directory } from '../../database/services/db';
import { DAY, HOUR, MINUTE } from '../../repeat/schedule';
import { lsOptions } from '../commands/navigation';
import { cardTable, dirTable, nextCell } from './listing';
import { cellWidth } from './table';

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
    const base = {
      dirs: true,
      cards: true,
      full: false,
      all: false,
      recursive: false,
      sort: undefined,
      tags: [] as string[],
      page: 1,
      size: 10,
      whole: false,
    };

    it('reads kinds, the page and full in any order; 10 cards a page by default', () => {
      expect(lsOptions([])).toEqual(base);
      expect(lsOptions(['c', 'f', '--page:2'])).toEqual({ ...base, dirs: false, full: true, page: 2 });
      expect(lsOptions(['--page:3', '-full', '-d'])).toEqual({ ...base, cards: false, full: true, page: 3 });
      expect(lsOptions(['FULL']).full).toBeTrue();
      expect(lsOptions(['--full']).full).toBeTrue();
    });

    it('-r, -recursive and --recursive ask for the cards of the whole tree; the default is only the direct ones', () => {
      expect(lsOptions([]).recursive).toBeFalse();
      expect(lsOptions(['-r']).recursive).toBeTrue();
      expect(lsOptions(['c', '--recursive', '--page:2']).recursive).toBeTrue();
      expect(lsOptions(['-recursive']).recursive).toBeTrue();
      expect(lsOptions(['-R', '--all'])).toEqual(jasmine.objectContaining({ recursive: true, all: true }));
    });

    it('--sort: takes a criterion with its direction after the first colon, in any place; -s: is the same', () => {
      expect(lsOptions(['--sort:rotten']).sort).toEqual({ key: 'rotten', desc: true });
      expect(lsOptions(['--sort:i:asc']).sort).toEqual({ key: 'interval', desc: false });
      expect(lsOptions(['-s:i:asc']).sort).toEqual({ key: 'interval', desc: false });
      expect(lsOptions(['--sort:last-repeat']).sort?.key).toBe('last-repeat');
      expect(lsOptions(['--sort:repeat-in']).sort).toEqual({ key: 'repeat-in', desc: false });
      expect(lsOptions(['--sort:queue:desc']).sort?.key).toBe('queue');
      expect(lsOptions(['c', '--page:2', '--sort:r', 'full'])).toEqual({
        ...base,
        dirs: false,
        full: true,
        page: 2,
        sort: { key: 'rotten', desc: true },
      });
    });

    it('--page:N:SIZE sets both, split at the first colon; the size is 10 when it is not said', () => {
      expect(lsOptions(['--page:2:100'])).toEqual({ ...base, page: 2, size: 100 });
      expect(lsOptions(['--page:1:5'])).toEqual({ ...base, size: 5 });
      expect(lsOptions(['--page:3']).size).toBe(10);
      expect(lsOptions(['--page:23']).page).toBe(23);
    });

    it('--tags: is a plain list with commas, lower case, no repeats; the tags are kept apart from the other options', () => {
      expect(lsOptions(['--tags:food,people']).tags).toEqual(['food', 'people']);
      expect(lsOptions(['--tags:Food,food']).tags).toEqual(['food']);
      expect(lsOptions(['--page:3:5', '--sort:rotten:desc', '--tags:food,people'])).toEqual({
        ...base,
        page: 3,
        size: 5,
        sort: { key: 'rotten', desc: true },
        tags: ['food', 'people'],
      });
      expect(() => lsOptions(['--tags:#food'])).toThrowError(/no #/);
      expect(() => lsOptions(['--tags:+food'])).toThrowError(/no \+/);
      expect(() => lsOptions(['--tags:-food'])).toThrowError(/plain words/);
      expect(() => lsOptions(['--tags:'])).toThrowError(/needs a value/);
      expect(() => lsOptions(['--tags'])).toThrowError(/needs a value/);
      expect(() => lsOptions(['--tags:a', '--tags:b'])).toThrowError(/Usage: ls/);
    });

    it('--all and -all take the limit off and sort as the queue, unless --sort: says another order', () => {
      expect(lsOptions(['--all'])).toEqual({ ...base, all: true, whole: true, sort: { key: 'queue', desc: true } });
      expect(lsOptions(['-all']).all).toBeTrue();
      expect(lsOptions(['--all', '--sort:i']).sort).toEqual({ key: 'interval', desc: true });
      expect(lsOptions(['--all', '--sort:i']).whole).toBeTrue();
      /** with a page it is the piece of the queue: `--all --page:2` skips 10, `--all --page:2:100` skips 100 */
      expect(lsOptions(['--all', '--page:2'])).toEqual({ ...base, all: true, page: 2, sort: { key: 'queue', desc: true } });
      expect(lsOptions(['--all', '--page:2:100'])).toEqual({
        ...base,
        all: true,
        page: 2,
        size: 100,
        sort: { key: 'queue', desc: true },
      });
      expect(lsOptions(['-ALL']).all).toBeTrue();
    });

    it('refuses the old forms and what is none of these, with the way to write it', () => {
      expect(() => lsOptions(['3:5'])).toThrowError(/--page:3:5/);
      expect(() => lsOptions(['2'])).toThrowError(/--page:2/);
      expect(() => lsOptions(['-s'])).toThrowError(/Usage: ls/);
      expect(() => lsOptions(['-s', 'rotten'])).toThrowError(/Usage: ls/);
      expect(() => lsOptions(['--page=3'])).toThrowError(/--page:3/);
      expect(() => lsOptions(['--sort=rotten'])).toThrowError(/--sort:rotten/);
      expect(() => lsOptions(['x'])).toThrowError(/Usage: ls/);
      expect(() => lsOptions(['--page:1', '--page:2'])).toThrowError(/Usage: ls/);
      expect(() => lsOptions(['--sort', 'r'])).toThrowError(/--sort needs a value/);
      expect(() => lsOptions(['--sort:r', '--sort:i'])).toThrowError(/Usage: ls/);
      expect(() => lsOptions(['--sort:nope'])).toThrowError(/Sort by rotten/);
      expect(() => lsOptions(['--sort:r:up'])).toThrowError(/Sort by rotten/);
      expect(() => lsOptions(['--page:0'])).toThrowError(/counted from 1/);
      expect(() => lsOptions(['--page:0:5'])).toThrowError(/counted from 1/);
      expect(() => lsOptions(['--page:1:0'])).toThrowError(/1 card or more/);
      expect(() => lsOptions(['--page:1:2:3'])).toThrowError(/Usage: ls/);
      expect(() => lsOptions(['--page:x'])).toThrowError(/Usage: ls/);
      expect(() => lsOptions(['--page'])).toThrowError(/needs a value/);
    });
  });

  describe('dirTable', () => {
    it('lists id, the icon in a column of its own, the name, and the sides', () => {
      const lines = dirTable([dir(), dir({ id: 'zz', icon: '', title: 'Bare', fields: [] })]);
      expect(lines[0]).toBe(' * Directories');
      expect(lines[2]).toMatch(/^id\s+icon\s+name\s+sides$/);
      expect(lines[4]).toMatch(/^kT9p\s+🇫🇷\s+French\s+Original, Translation$/);
      expect(lines[5]).toMatch(/^zz\s+-\s+Bare\s+-$/);
    });

    it('the icon is visible: a column that is always there, a dash when the directory has none', () => {
      const none = dirTable([dir({ icon: '' })]);
      expect(none[2]).toContain('icon');
      expect(none[4]).toMatch(/^kT9p\s+-\s+French\s/);
      const full = dirTable([dir({ icon: '🌎' })], true);
      expect(full[2]).toMatch(/^id\s+icon\s+name\s+sides\s+prio$/);
      expect(full[4]).toContain('🌎');
      expect(dirTable([dir({ icon: '🌎' })])[4]).toContain('🌎');
    });

    it('the icon is not glued to the title, and the columns stay aligned for icons of any width', () => {
      const lines = dirTable([
        dir({ id: 'a1', icon: '🌎', title: 'World' }),
        dir({ id: 'b2', icon: '', title: 'Plain' }),
        dir({ id: 'c3', icon: '🇫🇷', title: 'French' }),
      ]);
      expect(lines[4]).not.toContain('🌎 World');
      const nameAt = (line: string, title: string) => cellWidth(line.slice(0, line.indexOf(title)));
      expect(nameAt(lines[4], 'World')).toBe(nameAt(lines[5], 'Plain'));
      expect(nameAt(lines[5], 'Plain')).toBe(nameAt(lines[6], 'French'));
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
        'id', 'A', 'B', 'next', 'rest', 'prio', 'max', 'coef', 'laps', 'fails', 'rev', 'best', 'tags', 'tip', 'aside',
      ]);
      /** id, two sides (2 words each), next (2 words), then: rest prio max coef laps fails rev best tags tip aside */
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
      for (const part of ['01:00:00', '1.5', '03:00:00', 'food,street', 'der Hund', '30', '7', '2', '4'])
        expect(row).toContain(part);
      expect(row).toContain('00:02:00');
    });

    it('full says yes under aside for a card that is put aside, and shows it', () => {
      const lines = cardTable([card({}, { suspended: true, tags: ['leech'] })], ['A', 'B'], NOW, true);
      expect(lines[4]).toMatch(/leech\s+-\s+yes$/);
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
