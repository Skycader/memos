import { parseFind } from './inspect';

describe('parseFind', () => {
  it('joins the words into one text', () => {
    expect(parseFind(['Un', 'chat'])).toEqual({ text: 'Un chat', directories: [], tags: [], full: false });
    expect(parseFind(['Un chat'])).toEqual({ text: 'Un chat', directories: [], tags: [], full: false });
  });

  it('--context:NAME (or -c:NAME) is a directory, the rest is the text', () => {
    expect(parseFind(['--context:French', 'Un', 'chat'])).toEqual({
      text: 'Un chat',
      directories: ['French'],
      tags: [],
      full: false,
    });
    expect(parseFind(['-c:aB3x', 'Un chat'])).toEqual({ text: 'Un chat', directories: ['aB3x'], tags: [], full: false });
    expect(parseFind(['--context:/French/Verbs', 'chat']).directories).toEqual(['/French/Verbs']);
  });

  it('takes several --context:', () => {
    expect(parseFind(['--context:French', '-c:Spanish', 'chat']).directories).toEqual(['French', 'Spanish']);
  });

  it('reads options only before the text', () => {
    expect(parseFind(['chat', '--context:x'])).toEqual({ text: 'chat --context:x', directories: [], tags: [], full: false });
  });

  it('needs a text (or tags) and a name after the colon; the old -c NAME and = are errors', () => {
    expect(() => parseFind([])).toThrowError(/Usage: find/);
    expect(() => parseFind(['--context:French'])).toThrowError(/Usage: find/);
    expect(() => parseFind(['--context', 'French', 'chat'])).toThrowError(/needs a directory/);
    expect(() => parseFind(['-c', 'French', 'chat'])).toThrowError(/-c needs a directory: -c:French/);
    expect(() => parseFind(['--context:', 'chat'])).toThrowError(/needs a value/);
    expect(() => parseFind(['--context=French', 'chat'])).toThrowError(/--context:French/);
  });

  it('--tags:a,b looks for cards by tags: a plain list, a comma, no #', () => {
    expect(parseFind(['--tags:food']).tags).toEqual(['food']);
    expect(parseFind(['--tags:Food,street,food']).tags).toEqual(['food', 'street']);
    expect(parseFind(['--context:French', '--tags:food']).tags).toEqual(['food']);
    expect(parseFind(['--tags:food']).text).toBe('');
    expect(() => parseFind(['--tags:#food'])).toThrowError(/no #/);
    expect(() => parseFind(['--tags:-food'])).toThrowError(/plain words/);
    expect(() => parseFind(['--tags:'])).toThrowError(/needs a value/);
    expect(() => parseFind(['--tags:a', '--tags:b'])).toThrowError(/given twice/);
  });

  it('a tag and a text go together; a #word is a plain text now', () => {
    expect(parseFind(['--tags:food', 'chat'])).toEqual({ text: 'chat', directories: [], tags: ['food'], full: false });
    expect(parseFind(['#food'])).toEqual({ text: '#food', directories: [], tags: [], full: false });
    expect(parseFind(['#food', 'chat']).text).toBe('#food chat');
  });

  it('-f asks for the full table and can go with the options, before the text', () => {
    expect(parseFind(['-f', 'chat']).full).toBeTrue();
    expect(parseFind(['--context:French', '-f', '--tags:food'])).toEqual({
      text: '',
      directories: ['French'],
      tags: ['food'],
      full: true,
    });
    expect(parseFind(['-f', '-c:French', 'chat']).directories).toEqual(['French']);
    expect(parseFind(['chat', '-f']).full).toBeFalse();
    expect(parseFind(['chat', '-f']).text).toBe('chat -f');
    expect(() => parseFind(['-f'])).toThrowError(/Usage: find/);
    expect(() => parseFind(['-f:x', 'chat'])).toThrowError(/takes no value/);
  });
});
