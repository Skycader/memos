/**
 * What a title of a directory may be. Pure, so it is tested by plain specs.
 *
 * `mkdir 🇩🇪 German Original Translation` has to be read one way only, so a title can never look like
 * an icon and never holds an icon or a special character:
 *   · at least 2 characters: a one-letter title is impossible (a single character first word is an icon)
 *   · letters (any language), digits, `_` and `-`; words are separated by single spaces
 *   · no `/` (the separator of a path), no `.`, no emoji, no other signs
 * This is checked when a directory is made or renamed. Directories that are already there (and files
 * that are imported) are not touched, so old data stays usable
 */

/** one or more words of letters, marks, digits, `_` and `-`, with single spaces between them */
const WORDS = /^[\p{L}\p{M}\p{N}_-]+(?: [\p{L}\p{M}\p{N}_-]+)*$/u;

/** a flag, a pair of regional indicators, a pictograph, a keycap: what an icon is made of */
const PICTURE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;

/** the visible characters of a text (an emoji with joiners or a flag is one) */
export function graphemes(text: string): string[] {
  return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (part) => part.segment);
}

/** is this word an icon: exactly one emoji (a flag, a picture, a keycap) and nothing else */
export function isIcon(word: string): boolean {
  return graphemes(word).length === 1 && PICTURE.test(word);
}

/**
 * Why a title is not allowed, or undefined when it is
 */
export function titleProblem(title: string): string | undefined {
  if (title === '') return 'it can not be empty';
  if (graphemes(title).length < 2)
    return 'a title has at least 2 characters (one character is read as an icon: mkdir 🇩🇪 German)';
  if (title.includes('/')) return 'it can not contain / (the separator of a path)';
  if (!WORDS.test(title))
    return 'only letters, digits, spaces, - and _ are allowed (no emoji or other signs: the icon is a separate word)';
  return undefined;
}
