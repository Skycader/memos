import { Review } from '../database/services/db';
import { parseCsv, toCsv } from './csv';
import { fileKey, readLayers, reviewRows } from './layers';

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
      ['review', 'c1', '1766576400123', 'wrong', '0', '1'],
      ['review', 'c2', '1766576400123', 'right', '1000', '0'],
      ['review', 'c1', '1766576400999', 'right', '1000', '0'],
    ]);
  });
});

describe('layers: reading', () => {
  const read = (...rows: string[][]) => readLayers(parseCsv(toCsv([HEAD, ...rows])));

  it('reads the two layers and turns keyed rows into path rows', () => {
    const file = read(...DECK, ['reviews'], ['review', 'c2', '10', 'fail', '0', '0']);
    expect(file.deck[1]).toEqual(['card', 'French', '1', '2', '', '{"status":[[],[]]}', 'Un chat', 'A cat']);
    expect(file.keys).toEqual(['d1', 'c1', 'd2', 'c2']);
    expect(file.reviews).toEqual([{ key: 'c2', at: 10, kind: 'fail', rest: 0, tip: false }]);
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
    expect(one.deck[0]).toEqual(['dir', 'A', 'I', '', 'Q']);
    expect(one.deck[1]).toEqual(['card', 'A', '1', '2', '', '{}', 'x']);
  });

  it('refuses a wrong file, an unknown version, a bad row', () => {
    expect(() => readLayers([['hello']])).toThrowError(/Not a Memos CSV/);
    expect(() => readLayers([['memos', '5']])).toThrowError(/Unsupported version/);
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
    expect(reviewRows([line(1, 'zzzz', 5)], new Map([['zzzz', 'c1']]))[1]).toEqual(['review', 'c1', '5', 'right', '1000', '0']);
    const three = readLayers([
      ['memos', '3'],
      ...DECK,
      ['reviews'],
      ['review', 'c2', '10', 'fail', '0', '1', 'flip'],
      ['review', 'c2', '11', 'right', '5', '0', 'type'],
    ]);
    expect(three.reviews).toEqual([
      { key: 'c2', at: 10, kind: 'fail', rest: 0, tip: true },
      { key: 'c2', at: 11, kind: 'right', rest: 5, tip: false },
    ]);
    expect('mode' in three.reviews[0]).toBeFalse();
    expect(() => readLayers([['memos', '3'], ...DECK, ['reviews'], ['review', 'c2', '10', 'fail', '0', '1']])).toThrowError(
      /needs a card key/
    );
  });
});
