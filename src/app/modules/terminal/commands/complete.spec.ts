import { CommandContext, TerminalCommand } from './command';
import { ask, nullifyCommand, queue, stats, status } from './repeat';
import { cd, ls } from './navigation';
import { find, show } from './inspect';
import { edit, mv, rm, rmdir } from './edit';

/**
 * Tab completion of the targets, per command and per position. The current directory has two
 * directories (French, Spanish; ids aB3x, kT9p), French has Verbs, and two cards (Lzad, Lzbe).
 * What must hold: a card id only where a card is taken, a directory (title or id) only where a
 * directory is taken, both only where the command really takes both (edit, null, the first word of mv)
 */
describe('Tab completion of targets', () => {
  const DIRS: Record<string, { id: string; title: string }[]> = {
    '/': [
      { id: 'aB3x', title: 'French' },
      { id: 'kT9p', title: 'Spanish' },
    ],
    aB3x: [{ id: 'vB77', title: 'Verbs' }],
    kT9p: [],
    vB77: [],
  };
  const CARDS = ['Lzad', 'Lzbe'];

  const ctx = {
    terminal: {
      getCDI: () => '/',
      getPath: () => [],
      resolve: async (_from: unknown[], target: string) => {
        let owner = '/';
        const path: { id: string; title: string }[] = [];
        for (const word of target.split('/').filter((part) => part !== '' && part !== '.')) {
          const level = DIRS[owner] ?? [];
          const found = level.find((dir) => dir.title === word) ?? level.find((dir) => dir.id === word);
          if (!found) throw new Error(`Directory does not exist: ${word}`);
          path.push(found);
          owner = found.id;
        }
        return path;
      },
    },
    core: {
      lsdir: async (owner: string) => DIRS[owner] ?? [],
      cardIds: async (owner: string) => (owner === '/' ? CARDS : []),
    },
  } as unknown as CommandContext;

  const tab = async (command: TerminalCommand, partial: string, before: string[] = []) =>
    (await (command.complete as NonNullable<TerminalCommand['complete']>)(partial, ctx, before)).sort();

  it('cd completes directories only, level by level, by title and by id', async () => {
    expect(await tab(cd, '')).toEqual(['French', 'Spanish', 'aB3x', 'kT9p']);
    expect(await tab(cd, 'Fr')).toEqual(['French']);
    expect(await tab(cd, 'French/')).toEqual(['French/Verbs', 'French/vB77']);
    expect(await tab(cd, 'French/Ve')).toEqual(['French/Verbs']);
    expect(await tab(cd, '/Sp')).toEqual(['/Spanish']);
    expect(await tab(cd, 'Lz')).toEqual([]);
    expect(await tab(cd, 'Nope/x')).toEqual([]);
    expect(await tab(cd, 'Fr', ['French'])).toEqual([]);
  });

  it('rm completes cards; after -rf, -fr, -r directories (title and id); after -x nothing', async () => {
    expect(await tab(rm, 'L')).toEqual(['Lzad', 'Lzbe']);
    expect(await tab(rm, 'F')).toEqual([]);
    for (const flag of ['-rf', '-fr', '-r']) {
      expect(await tab(rm, 'F', [flag])).toEqual(['French']);
      expect(await tab(rm, 'a', [flag])).toEqual(['aB3x']);
      expect(await tab(rm, 'L', [flag])).toEqual([]);
    }
    expect(await tab(rm, '-')).toEqual(['-fr', '-r', '-rf']);
    expect(await tab(rm, 'F', ['-x'])).toEqual([]);
    expect(await tab(rm, 'F', ['-rf', 'French'])).toEqual([]);
  });

  it('show completes the id of a card, one word, never a directory', async () => {
    expect(await tab(show, 'L')).toEqual(['Lzad', 'Lzbe']);
    expect(await tab(show, 'F')).toEqual([]);
    expect(await tab(show, 'L', ['Lzad'])).toEqual([]);
  });

  it('rmdir completes directories only, one word', async () => {
    expect(await tab(rmdir, '')).toEqual(['French', 'Spanish', 'aB3x', 'kT9p']);
    expect(await tab(rmdir, 'L')).toEqual([]);
    expect(await tab(rmdir, 'F', ['French'])).toEqual([]);
  });

  it('edit completes a card or a directory in the first word only', async () => {
    expect(await tab(edit, '')).toEqual(['French', 'Lzad', 'Lzbe', 'Spanish', 'aB3x', 'kT9p']);
    expect(await tab(edit, 'L')).toEqual(['Lzad', 'Lzbe']);
    expect(await tab(edit, 'F')).toEqual(['French']);
    expect(await tab(edit, '1:', ['Lzad'])).toEqual([]);
    expect(await tab(edit, 'icon', ['French'])).toEqual([]);
  });

  it('null / nullify takes one target: a card or a directory', async () => {
    expect(await tab(nullifyCommand, '')).toEqual(['French', 'Lzad', 'Lzbe', 'Spanish', 'aB3x', 'kT9p']);
    expect(await tab(nullifyCommand, 'S')).toEqual(['Spanish']);
    expect(await tab(nullifyCommand, 'L', ['French'])).toEqual([]);
  });

  it('mv: the first word is a card or a directory, the second only a directory (a path)', async () => {
    expect(await tab(mv, 'L')).toEqual(['Lzad', 'Lzbe']);
    expect(await tab(mv, 'Fr')).toEqual(['French']);
    expect(await tab(mv, 'L', ['French'])).toEqual([]);
    expect(await tab(mv, 'S', ['Lzad'])).toEqual(['Spanish']);
    expect(await tab(mv, 'French/V', ['Lzad'])).toEqual(['French/Verbs']);
    expect(await tab(mv, '', ['Lzad'])).toEqual(['French', 'Spanish', 'aB3x', 'kT9p']);
    expect(await tab(mv, 'x', ['a', 'b'])).toEqual([]);
  });

  it('ask, stats, queue take a directory (a path), never a card', async () => {
    expect(await tab(ask, 'F')).toEqual(['French']);
    expect(await tab(ask, 'L')).toEqual([]);
    expect(await tab(ask, 'French/')).toEqual(['French/Verbs', 'French/vB77']);
    expect(await tab(stats, 'F')).toEqual(['French']);
    expect(await tab(stats, 'L')).toEqual([]);
    expect(await tab(queue, 'F')).toEqual(['French']);
    expect(await tab(queue, 'L')).toEqual([]);
    expect(await tab(queue, 'fu')).toEqual(['full']);
    expect(await tab(status, 'F')).toEqual(['French']);
    expect(await tab(status, 'L')).toEqual([]);
    expect(await tab(status, 'F', ['French'])).toEqual([]);
  });

  it('ask r: the words r, random, max, and a path at the end; plain `ask French` takes no more words', async () => {
    expect(await tab(ask, 'r')).toEqual(['r', 'random']);
    expect(await tab(ask, 'ra')).toEqual(['random']);
    expect(await tab(ask, 'm', ['r'])).toEqual(['max']);
    expect(await tab(ask, 'F', ['r'])).toEqual(['French']);
    expect(await tab(ask, 'F', ['r', 'max', '3'])).toEqual(['French']);
    expect(await tab(ask, 'm', ['r', 'max'])).toEqual([]);
    expect(await tab(ask, 'F', ['French'])).toEqual([]);
  });

  it('stats completes the flags -c, -calendar, -d= and one path', async () => {
    expect(await tab(stats, '-')).toEqual(['-c', '-calendar', '-d=', '-t', '-y']);
    expect(await tab(stats, '-y')).toEqual(['-y']);
    expect(await tab(stats, '-t')).toEqual(['-t']);
    expect(await tab(stats, '-ca')).toEqual(['-calendar']);
    expect(await tab(stats, 'F', ['-c'])).toEqual(['French']);
    expect(await tab(stats, 'F', ['-c', '-d=07.2026'])).toEqual(['French']);
    expect(await tab(stats, 'S', ['French'])).toEqual([]);
  });

  it('find completes the options, and a directory after -c; the text has nothing to complete', async () => {
    expect(await tab(find, '-')).toEqual(['-c', '-f']);
    expect(await tab(find, 'F', ['-c'])).toEqual(['French']);
    expect(await tab(find, 'L', ['-c'])).toEqual([]);
    expect(await tab(find, 'French/V', ['-c'])).toEqual(['French/Verbs']);
    expect(await tab(find, '-', ['-c', 'French'])).toEqual(['-c', '-f']);
    expect(await tab(find, '-', ['chat'])).toEqual([]);
    expect(await tab(find, 'x', ['-f'])).toEqual([]);
  });

  it('ls completes its own words and the criteria after -s, never a directory or a card', async () => {
    expect(await tab(ls, 'fu')).toEqual(['full']);
    expect(await tab(ls, '-a')).toEqual(['-all']);
    expect(await tab(ls, 'F')).toEqual([]);
    expect(await tab(ls, 'L')).toEqual([]);
    expect(await tab(ls, 'rep', ['-s'])).toEqual(['repeat-in', 'repeat-in:asc', 'repeat-in:desc']);
    expect(await tab(ls, 'ro', ['c', '-s'])).toEqual(['rotten', 'rotten:asc', 'rotten:desc']);
  });
});

