import { graphemes, isIcon, titleProblem } from './title';

describe('title of a directory', () => {
  it('allows letters of any language, digits, - _ and single spaces, 2 characters or more', () => {
    for (const title of ['German', 'My French', 'Немецкий', 'Über', 'a1', 'A_b-c', 'Unit 2', '日本語', 'ab']) {
      expect(titleProblem(title)).withContext(title).toBeUndefined();
    }
  });

  it('refuses one character, empty, . and .., so `mkdir X ...` is never a title', () => {
    for (const title of ['', 'a', 'Я', '1', '_', '.', '..']) {
      expect(titleProblem(title)).withContext(title).toBeDefined();
    }
    expect(titleProblem('a')).toContain('2 characters');
  });

  it('refuses / and special characters, emoji and double spaces', () => {
    for (const title of ['a/b', 'a.b', 'Hello!', 'a+b', 'a:b', 'what?', '#tag', 'a*b', 'a\\b', 'Hello🌎', '🌎', '🇩🇪', 'a  b', ' ab', 'ab ', 'a\tb', 'a`b', "it's"]) {
      expect(titleProblem(title)).withContext(title).toBeDefined();
    }
    expect(titleProblem('a/b')).toContain('/');
  });

  it('an icon is exactly one emoji: a flag, a picture, a joined picture, a keycap', () => {
    for (const word of ['🇩🇪', '🌎', '👨‍👩‍👧', '1️⃣', '📁', '❤️']) expect(isIcon(word)).withContext(word).toBeTrue();
    for (const word of ['German', 'a', '1', '🌎🌎', '🌎a', '', 'ab', '日本', '-']) {
      expect(isIcon(word)).withContext(word).toBeFalse();
    }
  });

  it('no title is an icon and no icon is a title', () => {
    for (const word of ['🇩🇪', '🌎', '👨‍👩‍👧', '1️⃣']) expect(titleProblem(word)).toBeDefined();
    for (const title of ['German', 'My French', 'ab']) expect(isIcon(title)).toBeFalse();
  });

  it('counts a flag and a joined emoji as one character', () => {
    expect(graphemes('🇩🇪')).toEqual(['🇩🇪']);
    expect(graphemes('👨‍👩‍👧').length).toBe(1);
    expect(graphemes('ab').length).toBe(2);
  });
});
