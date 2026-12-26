import { CommandContext } from './command';
import { rm, rmdir } from './edit';

/**
 * rm and rmdir on a fake context: no database, the core is a recorder.
 * The real removal, the tree and Tab are checked by the in-app `test`
 */
function fake(options: { dirs?: { id: string; title: string }[]; cards?: string[] } = {}) {
  const dirs = options.dirs ?? [{ id: 'aB3x', title: 'French' }];
  const log: string[] = [];
  const out: string[] = [];
  const ctx = {
    out: (text: string) => out.push(text),
    terminal: {
      getCDI: () => '/',
      revalidate: async () => void log.push('revalidate'),
    },
    core: {
      lsdir: async () => dirs,
      cardIds: async () => options.cards ?? ['Lzad', 'Lzbe'],
      removeCard: async (id: string) => {
        log.push(`card ${id}`);
        return (options.cards ?? ['Lzad', 'Lzbe']).includes(id) ? 1 : 0;
      },
      removeDir: async (id: string) => {
        log.push(`dir ${id}`);
        return dirs.some((dir) => dir.id === id) ? { dirs: 3, cards: 1 } : { dirs: 0, cards: 0 };
      },
    },
  } as unknown as CommandContext;
  return { ctx, log, out };
}

describe('rm and rmdir', () => {
  it('rm <card id> removes a card as before and does not touch directories', async () => {
    const { ctx, log, out } = fake();
    await rm.run(['Lzad'], ctx);
    expect(log).toEqual(['card Lzad']);
    expect(out).toEqual(['Removed card Lzad']);
  });

  it('rm with a directory id and no flag is refused and points to rmdir and rm -rf', async () => {
    const { ctx, log } = fake();
    await expectAsync(Promise.resolve(rm.run(['aB3x'], ctx))).toBeRejectedWithError(/rmdir or rm -rf/);
    expect(log).toEqual(['card aB3x']);
  });

  it('rm -rf, -fr and -r work as rmdir: a title wins, the same message, the session is revalidated', async () => {
    for (const flag of ['-rf', '-fr', '-r']) {
      const viaRm = fake();
      await rm.run([flag, 'French'], viaRm.ctx);
      const viaRmdir = fake();
      await rmdir.run(['French'], viaRmdir.ctx);
      expect(viaRm.log).toEqual(['dir aB3x', 'revalidate']);
      expect(viaRm.log).toEqual(viaRmdir.log);
      expect(viaRm.out).toEqual(viaRmdir.out);
      expect(viaRm.out).toEqual(['Removed directory French with 2 inner directories and 1 card']);
    }
  });

  it('rm -rf <id> removes by id, and never removes a card', async () => {
    const byId = fake();
    await rm.run(['-rf', 'aB3x'], byId.ctx);
    expect(byId.log).toEqual(['dir aB3x', 'revalidate']);

    const card = fake();
    await expectAsync(Promise.resolve(rm.run(['-rf', 'Lzad'], card.ctx))).toBeRejectedWithError(
      /There is no directory "Lzad" here/
    );
    expect(card.log).toEqual(['dir Lzad']);
    expect(card.log.some((line) => line.startsWith('card '))).toBeFalse();
  });

  it('rm -rf needs exactly one argument, an unknown flag is refused', async () => {
    const { ctx, log } = fake();
    await expectAsync(Promise.resolve(rm.run(['-rf'], ctx))).toBeRejectedWithError(/Usage: rm -rf/);
    await expectAsync(Promise.resolve(rm.run(['-rf', 'a', 'b'], ctx))).toBeRejectedWithError(/Usage: rm -rf/);
    await expectAsync(Promise.resolve(rm.run(['-x', 'a'], ctx))).toBeRejectedWithError(/Unknown option/);
    await expectAsync(Promise.resolve(rm.run([], ctx))).toBeRejectedWithError(/Usage: rm/);
    expect(log).toEqual([]);
  });

  it('Tab: rm offers cards, rm -rf offers directories (ids and titles), flags after a dash', async () => {
    const { ctx } = fake({ cards: ['Lzad', 'Lzbe', 'aBc1'] });
    const complete = rm.complete as NonNullable<typeof rm.complete>;
    expect(await complete('Lz', ctx, [])).toEqual(['Lzad', 'Lzbe']);
    expect(await complete('', ctx, ['-rf'])).toEqual(['aB3x', 'French']);
    expect(await complete('Fr', ctx, ['-fr'])).toEqual(['French']);
    expect(await complete('a', ctx, ['-r'])).toEqual(['aB3x']);
    expect(await complete('-', ctx, [])).toEqual(['-rf', '-fr', '-r']);
    expect(await complete('x', ctx, ['-rf', 'French'])).toEqual([]);
  });

  it('usage, why and examples of rm name the flag, rmdir names rm -rf', () => {
    expect(rm.usage).toContain('rm -rf <title or id>');
    expect(rm.examples.some((example) => example.startsWith('rm -rf '))).toBeTrue();
    expect(rm.why.length).toBeGreaterThan(0);
    expect(rmdir.why).toContain('rm -rf');
  });
});
