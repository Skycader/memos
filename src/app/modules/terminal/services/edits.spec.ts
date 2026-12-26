import { parseCardEdits, parseDirectoryEdits, parseEdits, parsePriority } from './edits';
import { tokenize } from './tokenizer';

describe('parseEdits', () => {
  it('reads N:value with sides counted from 1', () => {
    expect(parseEdits(['1:hello'])).toEqual([{ position: 1, value: 'hello' }]);
  });

  it('works on what the tokenizer makes of 1:`new value`', () => {
    expect(parseEdits(tokenize('1:`new value` 2:x'))).toEqual([
      { position: 1, value: 'new value' },
      { position: 2, value: 'x' },
    ]);
  });

  it('keeps colons after the first one in the value', () => {
    expect(parseEdits(['3:a:b'])).toEqual([{ position: 3, value: 'a:b' }]);
  });

  it('allows an empty value', () => {
    expect(parseEdits(['2:'])).toEqual([{ position: 2, value: '' }]);
  });

  it('refuses side 0, words without N: and a side given twice', () => {
    expect(() => parseEdits(['0:x'])).toThrowError(/from 1/);
    expect(() => parseEdits(['hello'])).toThrowError(/N:value/);
    expect(() => parseEdits([':x'])).toThrowError(/N:value/);
    expect(() => parseEdits(['-1:x'])).toThrowError(/N:value/);
    expect(() => parseEdits(['1:a', '1:b'])).toThrowError(/twice/);
  });
});

describe('parseDirectoryEdits', () => {
  it('reads icon and name next to the sides', () => {
    expect(parseDirectoryEdits(tokenize('icon:🌎 name:`My deck` 1:Word'))).toEqual({
      sides: [{ position: 1, value: 'Word' }],
      meta: { icon: '🌎', name: 'My deck' },
    });
  });

  it('lets icon: be empty to take the icon away, but not name:', () => {
    expect(parseDirectoryEdits(['icon:']).meta).toEqual({ icon: '' });
    expect(() => parseDirectoryEdits(['name:'])).toThrowError(/empty/);
  });

  it('refuses a key given twice and words that are nothing', () => {
    expect(() => parseDirectoryEdits(['icon:a', 'icon:b'])).toThrowError(/twice/);
    expect(() => parseDirectoryEdits(['title:x'])).toThrowError(/N:value/);
  });

  it('has no meta for plain sides', () => {
    expect(parseDirectoryEdits(['2:x'])).toEqual({ sides: [{ position: 2, value: 'x' }], meta: {} });
  });
});

describe('parseCardEdits', () => {
  const MINUTE = 60_000;

  it('reads next: and prev: as a shift from now', () => {
    expect(parseCardEdits(['next:now']).times).toEqual({ next: 0 });
    expect(parseCardEdits(['prev:now']).times).toEqual({ prev: 0 });
    expect(parseCardEdits(['next:1m']).times).toEqual({ next: MINUTE });
    expect(parseCardEdits(['next:-1m']).times).toEqual({ next: -MINUTE });
    expect(parseCardEdits(['prev:1m']).times).toEqual({ prev: MINUTE });
    expect(parseCardEdits(['prev:-1m']).times).toEqual({ prev: -MINUTE });
  });

  it('keeps the sides apart from the times', () => {
    const { sides, times } = parseCardEdits(['1:chien', 'next:now', '2:dog', 'prev:-2h']);
    expect(sides).toEqual([
      { position: 1, value: 'chien', questionOnly: false },
      { position: 2, value: 'dog', questionOnly: false },
    ]);
    expect(times).toEqual({ next: 0, prev: -120 * MINUTE });
  });

  it('only times: no sides', () => {
    expect(parseCardEdits(['next:now']).sides).toEqual([]);
  });

  it('refuses a time that is nothing, or given twice', () => {
    expect(() => parseCardEdits(['next:soon'])).toThrowError(/Time looks like/);
    expect(() => parseCardEdits(['next:'])).toThrowError(/A moment looks like/);
    expect(() => parseCardEdits(['next:1m', 'next:2m'])).toThrowError(/twice/);
    expect(() => parseCardEdits(['prev:now', 'prev:now'])).toThrowError(/twice/);
  });
});

describe('priority words', () => {
  it('parsePriority reads whole numbers, also negative, and default or nothing as null', () => {
    expect(parsePriority('30')).toBe(30);
    expect(parsePriority('-5')).toBe(-5);
    expect(parsePriority('0')).toBe(0);
    expect(parsePriority('')).toBeNull();
    expect(parsePriority('default')).toBeNull();
  });

  it('parsePriority refuses anything else', () => {
    for (const text of ['1.5', 'high', '1e3', '+', '--1'])
      expect(() => parsePriority(text)).toThrowError(/whole number/);
  });

  it('a card takes priority: together with sides and times', () => {
    expect(parseCardEdits(['priority:30', '1:x', 'next:now'])).toEqual({
      sides: [{ position: 1, value: 'x', questionOnly: false }],
      times: { next: 0 },
      priority: 30,
    });
    expect(parseCardEdits(['priority:']).priority).toBeNull();
    expect(parseCardEdits(['1:x']).priority).toBeUndefined();
    expect(() => parseCardEdits(['priority:1', 'priority:2'])).toThrowError(/twice/);
  });

  it('a directory takes priority: next to icon and name', () => {
    expect(parseDirectoryEdits(['priority:20', 'icon:x']).meta).toEqual({ priority: 20, icon: 'x' });
    expect(parseDirectoryEdits(['priority:default']).meta).toEqual({ priority: null });
    expect(() => parseDirectoryEdits(['priority:a'])).toThrowError(/whole number/);
    expect(() => parseDirectoryEdits(['priority:1', 'priority:2'])).toThrowError(/twice/);
  });
});

describe('parseCardEdits: the role of a side (? and !)', () => {
  const side = (word: string) => parseCardEdits([word]).sides[0];

  it('2:? makes the side question only and keeps the value; 2:! makes it a side to answer and keeps the value', () => {
    expect(side('2:?')).toEqual({ position: 2, questionOnly: true });
    expect(side('2:!')).toEqual({ position: 2, questionOnly: false });
    expect(side('2:?').value).toBeUndefined();
    expect(side('2:!').value).toBeUndefined();
  });

  it('2:?hello and 2:!hello set the value and the role', () => {
    expect(side('2:?hello')).toEqual({ position: 2, value: 'hello', questionOnly: true });
    expect(side('2:!hello')).toEqual({ position: 2, value: 'hello', questionOnly: false });
  });

  it('??hello is the value ?hello and !!hello is the value !hello, both sides to answer', () => {
    expect(side('2:??hello')).toEqual({ position: 2, value: '?hello', questionOnly: false });
    expect(side('2:!!hello')).toEqual({ position: 2, value: '!hello', questionOnly: false });
    expect(side('2:??')).toEqual({ position: 2, value: '?', questionOnly: false });
    expect(side('2:!!')).toEqual({ position: 2, value: '!', questionOnly: false });
  });

  it('a plain value is a side to answer; nothing after the colon is an empty value', () => {
    expect(side('2:hello')).toEqual({ position: 2, value: 'hello', questionOnly: false });
    expect(side('2:')).toEqual({ position: 2, value: '', questionOnly: false });
    expect(side('2:a?b!c')).toEqual({ position: 2, value: 'a?b!c', questionOnly: false });
    expect(side('2:?!x')).toEqual({ position: 2, value: '!x', questionOnly: true });
    expect(side('2:!?x')).toEqual({ position: 2, value: '?x', questionOnly: false });
  });

  it('what the tokenizer makes of ?`two words` works as ?two words', () => {
    expect(parseCardEdits(tokenize('2:?`un chat` 3:!`a cat`')).sides).toEqual([
      { position: 2, value: 'un chat', questionOnly: true },
      { position: 3, value: 'a cat', questionOnly: false },
    ]);
  });

  it('several sides and fields in one command', () => {
    const parsed = parseCardEdits(['2:?', '3:!answer', 'max:7d']);
    expect(parsed.sides).toEqual([
      { position: 2, questionOnly: true },
      { position: 3, value: 'answer', questionOnly: false },
    ]);
    expect(parsed.meta).toEqual({ maxInterval: 7 * 24 * 60 * 60 * 1000 });
  });

  it('a side is still named once, from 1', () => {
    expect(() => parseCardEdits(['2:?', '2:!'])).toThrowError(/twice/);
    expect(() => parseCardEdits(['0:?'])).toThrowError(/from 1/);
  });

  it('a directory still takes plain names: ? and ! are not marks there', () => {
    expect(parseDirectoryEdits(['2:?']).sides).toEqual([{ position: 2, value: '?' }]);
    expect(parseDirectoryEdits(['2:!x']).sides).toEqual([{ position: 2, value: '!x' }]);
  });
});
