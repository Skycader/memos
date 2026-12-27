import { noValue, readOption, rejectEquals, valueOf } from './options';

describe('options', () => {
  it('reads a flag and an option with a value; the value is after the FIRST colon', () => {
    expect(readOption('-r')).toEqual({ flag: '-r' });
    expect(readOption('--all')).toEqual({ flag: '--all' });
    expect(readOption('--page:23')).toEqual({ flag: '--page', value: '23' });
    expect(readOption('--page:3:5')).toEqual({ flag: '--page', value: '3:5' });
    expect(readOption('--sort:queue:desc')).toEqual({ flag: '--sort', value: 'queue:desc' });
    expect(readOption('-d:12.2026')).toEqual({ flag: '-d', value: '12.2026' });
    expect(readOption('--tags:food,people')).toEqual({ flag: '--tags', value: 'food,people' });
    expect(readOption('--text:JetBrainsMono')).toEqual({ flag: '--text', value: 'JetBrainsMono' });
  });

  it('an empty value is kept as empty, the name is lower case', () => {
    expect(readOption('--page:')).toEqual({ flag: '--page', value: '' });
    expect(readOption('--SORT:Rotten')).toEqual({ flag: '--sort', value: 'Rotten' });
  });

  it('what is not an option: a word, a number, a card value, a negative number', () => {
    for (const word of ['French', '3:5', '2:?dog', 'tags:food', '-5', '--', '-', '', 'icon:🌎', '/French'])
      expect(readOption(word)).toBeUndefined();
  });

  it('= is refused with the way to write it; only for the named flags when they are given', () => {
    expect(() => rejectEquals('--text=Mono')).toThrowError(/--text:Mono/);
    expect(() => rejectEquals('-d=07.2026')).toThrowError(/-d:07.2026/);
    expect(() => rejectEquals('--max=3', ['--max'])).toThrowError(/--max:3/);
    expect(() => rejectEquals('--max=3', ['--count'])).not.toThrow();
    expect(() => rejectEquals('a=b')).not.toThrow();
    expect(() => rejectEquals('--text:Mono')).not.toThrow();
  });

  it('valueOf wants a value, noValue wants none', () => {
    expect(valueOf({ flag: '--page', value: '2' }, 'Usage')).toBe('2');
    expect(() => valueOf({ flag: '--page' }, 'Usage')).toThrowError(/--page needs a value/);
    expect(() => valueOf({ flag: '--page', value: '' }, 'Usage')).toThrowError(/needs a value/);
    expect(() => noValue({ flag: '-r' }, 'Usage')).not.toThrow();
    expect(() => noValue({ flag: '-r', value: 'x' }, 'Usage')).toThrowError(/takes no value/);
  });
});
