import { parseFind } from './inspect';

describe('parseFind', () => {
  it('joins the words into one text', () => {
    expect(parseFind(['Un', 'chat'])).toEqual({ text: 'Un chat', directories: [], tags: [] });
    expect(parseFind(['Un chat'])).toEqual({ text: 'Un chat', directories: [], tags: [] });
  });

  it('takes one word after -c as a directory, the rest is the text', () => {
    expect(parseFind(['-c', 'French', 'Un', 'chat'])).toEqual({
      text: 'Un chat',
      directories: ['French'],
      tags: [],
    });
    expect(parseFind(['-c', 'aB3x', 'Un chat'])).toEqual({ text: 'Un chat', directories: ['aB3x'], tags: [] });
  });

  it('takes several -c', () => {
    expect(parseFind(['-c', 'French', '-c', 'Spanish', 'chat']).directories).toEqual([
      'French',
      'Spanish',
    ]);
  });

  it('reads options only before the text', () => {
    expect(parseFind(['chat', '-c', 'x'])).toEqual({ text: 'chat -c x', directories: [], tags: [] });
  });

  it('needs a text and a name after -c', () => {
    expect(() => parseFind([])).toThrowError(/Usage: find/);
    expect(() => parseFind(['-c', 'French'])).toThrowError(/Usage: find/);
    expect(() => parseFind(['-c'])).toThrowError(/Usage: find/);
  });

  it('words that are all #tags are a search by tags', () => {
    expect(parseFind(['#food']).tags).toEqual(['food']);
    expect(parseFind(['#Food', '#street', '#food']).tags).toEqual(['food', 'street']);
    expect(parseFind(['-c', 'French', '#food']).tags).toEqual(['food']);
  });

  it('a #word among other words is a plain text', () => {
    expect(parseFind(['#food', 'chat']).tags).toEqual([]);
    expect(parseFind(['#food', 'chat']).text).toBe('#food chat');
    expect(parseFind(['#']).tags).toEqual([]);
  });
});
