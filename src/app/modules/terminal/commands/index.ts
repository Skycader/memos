import { TerminalCommand } from './command';
import { clearlog, exportCommand, importCommand, seed } from './data';
import { doctor, test } from './diagnostics';
import { edit, mkdir, mv, rm, rmdir, touch } from './edit';
import { find, show } from './inspect';
import { cd, ls, pwd } from './navigation';
import { ask, nullifyCommand, queue, stats, status } from './repeat';
import { clear, drop, font, help, theme } from './system';

/**
 * The registry: every command of the terminal is listed here, once.
 * The order is the order in help. To add a command, write it and put it in this list
 */
export const COMMANDS: TerminalCommand[] = [
  cd,
  pwd,
  ls,
  find,
  show,
  mkdir,
  touch,
  edit,
  mv,
  rm,
  rmdir,
  queue,
  nullifyCommand,
  ask,
  stats,
  status,
  exportCommand,
  importCommand,
  clearlog,
  seed,
  help,
  clear,
  theme,
  font,
  drop,
  test,
  doctor,
];

/**
 * Find a command by its name or alias
 */
export function findCommand(name: string): TerminalCommand | undefined {
  return COMMANDS.find(
    (command) => command.name === name || command.aliases?.includes(name)
  );
}

/**
 * All names that can be typed, for completion
 */
export function allCommandNames(): string[] {
  return COMMANDS.flatMap((command) => [command.name, ...(command.aliases ?? [])]);
}
