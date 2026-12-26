import { CommandContext } from './command';

/**
 * What Tab offers for the place where a command takes a target. One place, so every command
 * agrees on what a "directory" and a "card" is: a directory is named by its title or its id,
 * a card by its id (ls shows both)
 */

/** the ids and the titles of the directories of the current directory */
export async function dirNames(ctx: CommandContext): Promise<string[]> {
  const dirs = await ctx.core.lsdir(ctx.terminal.getCDI(), 0);
  return [...new Set([...dirs.map((dir) => dir.id), ...dirs.map((dir) => dir.title)])];
}

/** the ids of the cards of the current directory */
export async function cardNames(ctx: CommandContext): Promise<string[]> {
  return await ctx.core.cardIds(ctx.terminal.getCDI());
}

/** a card or a directory: the commands that take either (edit, nullify, the first word of mv) */
export async function anyNames(ctx: CommandContext): Promise<string[]> {
  return [...(await cardNames(ctx)), ...(await dirNames(ctx))];
}

/**
 * A path of directories, as typed: `Fr` -> `French`, `French/Ver` -> `French/Verbs`, `/Fr` -> `/French`.
 * Every level is a title or an id of a directory (never a card); what is not there gives nothing
 */
export async function pathNames(partial: string, ctx: CommandContext): Promise<string[]> {
  const cut = partial.lastIndexOf('/') + 1;
  const base = partial.slice(0, cut);
  const rest = partial.slice(cut);
  try {
    const dir = base ? await ctx.terminal.resolve(ctx.terminal.getPath(), base) : ctx.terminal.getPath();
    const dirs = await ctx.core.lsdir(dir.at(-1)?.id ?? '/', 0);
    const names = [...new Set([...dirs.map((item) => item.title), ...dirs.map((item) => item.id)])];
    return names.filter((name) => name.startsWith(rest)).map((name) => base + name);
  } catch {
    return [];
  }
}

/** the words that start with what is typed */
export const startingWith = (words: string[], partial: string): string[] =>
  words.filter((word) => word.startsWith(partial));
