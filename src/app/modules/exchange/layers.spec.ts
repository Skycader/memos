import { Review } from '../database/services/db';
import { parseCsv, toCsv } from './csv';
import { fileKey, READABLE, readLayers, reviewRows, VERSION } from './layers';

const line = (id: number, card: string, at: number, extra: Partial<Review> = {}): Review => ({
  id,
  card,
  at,
  kind: 'right',
  rest: 1000,
  tip: false,
  ...extra,
});

const HEAD = ['memos', '4', 'memos', '2026-12-24T00:00:00.000Z'];
const HEAD5 = ['memos', '5', 'memos', '2026-12-25T00:00:00.000Z'];
const DECK = [
  ['dir', 'd1', 'French', '🇫🇷', '30', 'Original', 'Translation'],
  ['card', 'c1', 'd1', '1', '2', '', '{"status":[[],[]]}', 'Un chat', 'A cat'],
  ['dir', 'd2', 'French/Verbs', '📁', '', 'Q', 'A'],
  ['card', 'c2', 'd2', '3', '4', '5', '{"status":[[],[]]}', 'être', 'to be'],
];

describe('layers: writing', () => {
  it('keys are d1.. for directories and c1.. for cards', () => {
    expect(fileKey('dir', 1)).toBe('d1');
    expect(fileKey('card', 12)).toBe('c12');
  });

  it('no lines, no reviews marker', () => {
    expect(reviewRows([], new Map())).toEqual([]);
    expect(reviewRows([line(1, 'zzzz', 5)], new Map())).toEqual([]);
  });

  it('rows are sorted by time, then by the number of the line, with the exact time', () => {
    const keys = new Map([
      ['aaaa', 'c1'],
      ['bbbb', 'c2'],
    ]);
    const rows = reviewRows(
      [
        line(3, 'bbbb', 1766576400123),
        line(2, 'aaaa', 1766576400123, { kind: 'wrong', rest: 0, tip: true }),
        line(1, 'aaaa', 1766576400999),
      ],
      keys
    );
    expect(rows).toEqual([
      ['reviews'],
      ['review', '1766576400123', 'c1', '1766576400123', 'wrong', '0', '1', '0'],
      ['review', '1766576400123', 'c2', '1766576400123', 'right', '1000', '0', '0'],
      ['review', '1766576400999', 'c1', '1766576400999', 'right', '1000', '0', '0'],
    ]);
  });
});

describe('layers: directory born (version 5)', () => {
  const read5 = (...rows: string[][]) => readLayers(parseCsv(toCsv([HEAD5, ...rows])));

  it('the version written is 6 and 1 to 6 are readable', () => {
    expect(VERSION).toBe('6');
    expect(READABLE).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  it('version 5: a dir row has the born cell after the priority, it stays in its place', () => {
    const file = read5(['dir', 'd1', 'French', '🇫🇷', '30', '1766576400123', 'Original', 'Translation']);
    expect(file.deck[0]).toEqual(['dir', 'French', '🇫🇷', '30', '1766576400123', 'Original', 'Translation']);
  });

  it('version 5: an empty born cell is kept empty, it is not invented', () => {
    const file = read5(['dir', 'd1', 'French', '', '', '', 'Q', 'A']);
    expect(file.deck[0]).toEqual(['dir', 'French', '', '', '', 'Q', 'A']);
  });

  it('versions 1 to 4 get an empty born cell in the one layout', () => {
    const four = readLayers([HEAD, ['dir', 'd1', 'French', '🇫🇷', '30', 'Original', 'Translation']]);
    expect(four.deck[0]).toEqual(['dir', 'French', '🇫🇷', '30', '', 'Original', 'Translation']);
    const three = readLayers([['memos', '3'], ['dir', 'd1', 'A', 'I', '', 'Q']]);
    expect(three.deck[0]).toEqual(['dir', 'A', 'I', '', '', 'Q']);
    const two = readLayers([['memos', '2'], ['dir', 'A', 'I', '', 'Q']]);
    expect(two.deck[0]).toEqual(['dir', 'A', 'I', '', '', 'Q']);
  });

  it('version 5 refuses a dir row that is too short to have a born cell', () => {
    expect(() => read5(['dir', 'd1', 'A', 'I', ''])).toThrowError(/needs a key, a path, an icon, a priority and a born/);
  });

  it('cards and the history are read as before in version 5', () => {
    const file = read5(
      ['dir', 'd1', 'French', '', '', '1', 'Q', 'A'],
      ['card', 'c1', 'd1', '1', '2', '', '{"status":[[],[]]}', 'x', 'y'],
      ['reviews'],
      ['review', 'c1', '10', 'right', '0', '0']
    );
    expect(file.deck[1]).toEqual(['card', 'French', '1', '2', '', '{"status":[[],[]]}', 'x', 'y']);
    expect(file.reviews.length).toBe(1);
  });
});

describe('layers: reading', () => {
  const read = (...rows: string[][]) => readLayers(parseCsv(toCsv([HEAD, ...rows])));

  it('reads the two layers and turns keyed rows into path rows', () => {
    const file = read(...DECK, ['reviews'], ['review', 'c2', '10', 'fail', '0', '0']);
    expect(file.deck[1]).toEqual(['card', 'French', '1', '2', '', '{"status":[[],[]]}', 'Un chat', 'A cat']);
    expect(file.keys).toEqual(['d1', 'c1', 'd2', 'c2']);
    expect(file.reviews).toEqual([{ key: 'c2', at: 10, kind: 'fail', rest: 0, tip: false, delta: 0 }]);
  });

  it('a file without the reviews marker has no history', () => {
    expect(read(...DECK).reviews).toEqual([]);
  });

  it('files of version 1 and 2 have no keys and no history', () => {
    const two = readLayers([
      ['memos', '2'],
      ['dir', 'A', 'I', '', 'Q'],
      ['card', 'A', '1', '2', '', '{}', 'x'],
    ]);
    expect(two.keys).toEqual([undefined, undefined]);
    expect(two.reviews).toEqual([]);
    const one = readLayers([
      ['memos', '1'],
      ['dir', 'A', 'I', 'Q'],
      ['card', 'A', '1', '2', '{}', 'x'],
    ]);
    expect(one.deck[0]).toEqual(['dir', 'A', 'I', '', '', 'Q']);
    expect(one.deck[1]).toEqual(['card', 'A', '1', '2', '', '{}', 'x']);
  });

  it('refuses a wrong file, an unknown version, a bad row', () => {
    expect(() => readLayers([['hello']])).toThrowError(/Not a Memos CSV/);
    expect(() => readLayers([['memos', '7']])).toThrowError(/Unsupported version/);
    expect(() => read(['dir', 'd1', '../x', 'I', ''])).toThrowError(/bad directory path/);
    expect(() => read(['foo', 'bar'])).toThrowError(/unknown kind of record/);
  });

  it('refuses keys that are empty, twice or not known', () => {
    expect(() => read(['dir', '', 'A', 'I', '', 'Q'])).toThrowError(/key is empty/);
    expect(() => read(DECK[0], DECK[0])).toThrowError(/used twice/);
    expect(() => read(['card', 'c1', 'd9', '1', '2', '', '{}', 'x'])).toThrowError(/directory key/);
  });

  it('refuses a bad line of the history, wherever it stands', () => {
    const bad = (row: string[]) => () => read(...DECK, ['reviews'], row);
    expect(bad(['review', 'c9', '1', 'right', '0', '0'])).toThrowError(/card key/);
    expect(bad(['review', 'c1', '1.5', 'right', '0', '0'])).toThrowError(/bad time/);
    expect(bad(['review', 'c1', '-1', 'right', '0', '0'])).toThrowError(/bad time/);
    expect(bad(['review', 'c1', '1', 'great', '0', '0'])).toThrowError(/unknown kind/);
    expect(bad(['review', 'c1', '1', 'right', 'x', '0'])).toThrowError(/bad rest/);
    expect(bad(['review', 'c1', '1', 'right', '0', '2'])).toThrowError(/tip/);
    expect(bad(['review', 'c1', '1', 'right', '0', '0', 'type'])).toThrowError(/needs a card key/);
    expect(bad(['review', 'c1', '1', 'right', '0', '0', 'type', 'x'])).toThrowError(/needs a card key/);
    expect(bad(['review', 'c1', '1'])).toThrowError(/needs a card key/);
    expect(bad(DECK[1])).toThrowError(/only review records/);
    expect(() => read(...DECK, ['reviews'], ['reviews'])).toThrowError(/twice/);
  });

  it('a d1 card key may not be a review key, a review needs a card', () => {
    expect(() => read(...DECK, ['reviews'], ['review', 'd1', '1', 'right', '0', '0'])).toThrowError(
      /card key/
    );
  });

  it('version 4 writes six cells and has no mode; version 3 is read, its seventh cell is ignored', () => {
    expect(reviewRows([line(1, 'zzzz', 5)], new Map([['zzzz', 'c1']]))[1]).toEqual(['review', '5', 'c1', '5', 'right', '1000', '0', '0']);
    const three = readLayers([
      ['memos', '3'],
      ...DECK,
      ['reviews'],
      ['review', 'c2', '10', 'fail', '0', '1', 'flip'],
      ['review', 'c2', '11', 'right', '5', '0', 'type'],
    ]);
    expect(three.reviews).toEqual([
      { key: 'c2', at: 10, kind: 'fail', rest: 0, tip: true, delta: 0 },
      { key: 'c2', at: 11, kind: 'right', rest: 5, tip: false, delta: 0 },
    ]);
    expect('mode' in three.reviews[0]).toBeFalse();
    expect(() => readLayers([['memos', '3'], ...DECK, ['reviews'], ['review', 'c2', '10', 'fail', '0', '1']])).toThrowError(
      /needs a card key/
    );
  });
});

describe('layers: version 6 (uid, delta, manual, journal only)', () => {
  const HEAD6 = ['memos', '6', 'memos', '2026-12-26T00:00:00.000Z'];
  const read6 = (...rows: string[][]) => readLayers(parseCsv(toCsv([HEAD6, ...rows])));

  it('writes the uid first, then the key, and the signed delta last; a line without a uid gets its time', () => {
    const rows = reviewRows(
      [
        line(1, 'zzzz', 7, { uid: '7', delta: -3600000, kind: 'fail', rest: 0 }),
        line(2, 'zzzz', 7, { uid: '7-2', delta: 86400000 }),
        line(3, 'zzzz', 9, { kind: 'manual', uid: '9', delta: 5 }),
      ],
      new Map([['zzzz', 'c1']])
    );
    expect(rows.slice(1)).toEqual([
      ['review', '7', 'c1', '7', 'fail', '0', '0', '-3600000'],
      ['review', '7-2', 'c1', '7', 'right', '1000', '0', '86400000'],
      ['review', '9', 'c1', '9', 'manual', '1000', '0', '5'],
    ]);
  });

  it('reads uid and delta, and the kind manual', () => {
    const file = read6(...DECK, ['reviews'], ['review', 'u1', 'c2', '10', 'manual', '5', '0', '-42']);
    expect(file.reviews).toEqual([{ key: 'c2', at: 10, kind: 'manual', rest: 5, tip: false, uid: 'u1', delta: -42 }]);
    expect(file.logOnly).toBeFalse();
  });

  it('a version 6 file with no deck is a journal: its keys are not checked against the file', () => {
    const file = read6(['reviews'], ['review', 'u1', 'ab12', '10', 'right', '5', '0', '3']);
    expect(file.logOnly).toBeTrue();
    expect(file.deck).toEqual([]);
    expect(file.reviews[0].key).toBe('ab12');
    expect(read6().logOnly).toBeTrue();
  });

  it('a file with a deck must name its cards by keys of the file', () => {
    expect(() => read6(...DECK, ['reviews'], ['review', 'u1', 'ab12', '10', 'right', '5', '0', '3'])).toThrowError(/card key/);
  });

  it('refuses a bad uid, delta or the wrong number of cells, the whole file', () => {
    const bad = (row: string[]) => () => read6(['reviews'], row);
    expect(bad(['review', '', 'a', '1', 'right', '0', '0', '0'])).toThrowError(/uid/);
    expect(bad(['review', 'a b', 'a', '1', 'right', '0', '0', '0'])).toThrowError(/uid/);
    expect(bad(['review', 'u', 'a', '1', 'right', '0', '0', 'x'])).toThrowError(/bad delta/);
    expect(bad(['review', 'u', 'a', '1', 'right', '0', '0', '1.5'])).toThrowError(/bad delta/);
    expect(bad(['review', 'a', '1', 'right', '0', '0'])).toThrowError(/needs a uid/);
    expect(bad(['review', 'u', '', '1', 'right', '0', '0', '0'])).toThrowError(/card key/);
    expect(bad(['review', 'u', 'a', '1', 'jump', '0', '0', '0'])).toThrowError(/unknown kind/);
  });

  it('files of version 5 and older have no uid and delta 0', () => {
    const five = readLayers(parseCsv(toCsv([HEAD5, ['dir', 'd1', 'A', '', '', 'Q'], ['card', 'c1', 'd1', '1', '2', '', '{}', 'x'], ['reviews'], ['review', 'c1', '3', 'right', '9', '0']])));
    expect(five.reviews).toEqual([{ key: 'c1', at: 3, kind: 'right', rest: 9, tip: false, delta: 0 }]);
    expect(five.reviews[0].uid).toBeUndefined();
    expect(five.logOnly).toBeFalse();
  });
});
