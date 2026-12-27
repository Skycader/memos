/**
 * The options of the commands, one syntax for all of them:
 *
 *   -c  --recursive          a flag without a value (no colon)
 *   --page:3:5               an option with a value: the NAME, then `:`, then the VALUE
 *   --sort:queue:desc        the value is everything after the FIRST colon, so it may hold colons itself
 *   -d:12.2026   --tags:a,b  a list of values is separated by commas
 *
 * The old `--name=value` is not read: it says what to write instead
 */

export interface Option {
  /** the name with its dashes, in lower case: `--page`, `-s`, `-c` */
  flag: string;
  /** what follows the first colon; undefined when there is no colon (a flag), '' for `--page:` */
  value?: string;
}

/**
 * Read a word as an option
 * @returns undefined when the word is not an option (it has no dash, or it is not a name like `-5`)
 */
export function readOption(word: string): Option | undefined {
  const found = /^(--?[A-Za-z][A-Za-z0-9-]*)(?::([\s\S]*))?$/.exec(word);
  if (!found) return undefined;
  return found[2] === undefined ? { flag: found[1].toLowerCase() } : { flag: found[1].toLowerCase(), value: found[2] };
}

/**
 * Refuse `--text=Mono`: the value is separated by a colon, `--text:Mono`
 * @param known only these flags are checked (the others may be a part of a text); all of them if not given
 * @throws Error that shows the right way to write it
 */
export function rejectEquals(word: string, known?: string[]): void {
  const found = /^(--?[A-Za-z][A-Za-z0-9-]*)=([\s\S]*)$/.exec(word);
  if (!found || (known && !known.includes(found[1].toLowerCase()))) return;
  throw new Error(`Write the value after a colon, not "=": ${found[1]}:${found[2]}`);
}

/** the value of an option that needs one: `--page:3` -> '3'; `--page` and `--page:` are errors */
export function valueOf(option: Option, usage: string): string {
  if (option.value === undefined || option.value === '') throw new Error(`${usage} (${option.flag} needs a value: ${option.flag}:<value>)`);
  return option.value;
}

/** a flag takes no value: `-r:x` is an error */
export function noValue(option: Option, usage: string): void {
  if (option.value !== undefined) throw new Error(`${usage} (${option.flag} takes no value)`);
}
