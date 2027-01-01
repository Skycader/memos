import { COMMANDS } from '../terminal/commands';
import { bannerLines, bannerText, helpText, printBanner, printHelp, resetBanner } from './console-help';

describe('console help (window.memos.help)', () => {
  describe('the banner', () => {
    it('names window.memos, db, helpers and memos.help(), with the MEMOS badge', () => {
      const text = bannerText();
      for (const part of ['MEMOS', 'window.memos', 'db', '.directory', '.card', '.review', 'helpers', 'memos.help()'])
        expect(text).toContain(part);
    });

    it('is a frame: every line has the same width', () => {
      const widths = new Set(bannerLines().map((line) => line.length));
      expect(widths.size).toBe(1);
      expect(bannerLines()[0].startsWith('┌─ MEMOS ')).toBeTrue();
      expect(bannerLines().at(-1)!.startsWith('└')).toBeTrue();
    });
  });

  describe('helpText()', () => {
    it('has the three sections', () => {
      const text = helpText();
      for (const part of ['Terminal commands', 'Console API', 'Quick start', 'memos.db.directory', "memos.help('ls')"])
        expect(text).toContain(part);
    });

    it('lists every command of the registry with its description, from the registry itself', () => {
      const text = helpText();
      for (const command of COMMANDS) {
        expect(text).toContain(command.name);
        expect(text).toContain(command.description);
      }
    });

    it('a command name gives its usage, description, why and examples', () => {
      const text = helpText('ls');
      const ls = COMMANDS.find((command) => command.name === 'ls')!;
      expect(text).toContain(`Usage: ${ls.usage}`);
      expect(text).toContain(ls.description);
      expect(text).toContain(ls.why);
      for (const example of ls.examples) expect(text).toContain(example);
    });

    it('notes come along when a command has them; an alias gives the same card', () => {
      const status = COMMANDS.find((command) => command.name === 'status')!;
      expect(helpText('status')).toContain(`Usage: ${status.usage}`);
      for (const note of status.notes ?? []) expect(helpText('status')).toContain(note);
      const aliased = COMMANDS.find((command) => command.aliases?.length)!;
      expect(helpText(aliased.aliases![0])).toContain(`Usage: ${aliased.usage}`);
      expect(helpText(aliased.aliases![0])).toBe(helpText(aliased.name));
    });

    it('a topic is not case sensitive and spaces around it do not matter', () => {
      expect(helpText('  LS ')).toBe(helpText('ls'));
    });

    for (const [topic, parts] of [
      ['cards', ['memos.db.card', 'owner', 'contents', 'next', 'prev', 'priority', 'spec']],
      ['reviews', ['memos.db.review', 'kind', 'rest', 'tip', 'uid', 'delta', 'manual']],
      ['directories', ['memos.db.directory', 'icon', 'title', 'fields', 'born']],
    ] as [string, string[]][])
      it(`'${topic}': the fields, ready chains and the note about indexes`, () => {
        const text = helpText(topic);
        for (const part of parts) expect(text).toContain(part);
        expect(text).toContain('Chains:');
        expect(text).toContain('Only indexed keys work in where() / orderBy()');
        expect(text).toContain('card: id, owner');
        expect(text).toContain('review: id, card, at, uid');
        expect(text).toContain('[owner+title]');
        expect(text).toContain('next, prev, priority and spec are NOT indexed');
        expect(text).toContain('filter()');
        expect(text).toContain('sortBy()');
      });

    it("'examples': waves, the most rotten, tag and priority, a page, writing a card", () => {
      const text = helpText('examples');
      for (const part of ['generationOf', 'rottenOf', 'leech', 'priority', 'offset(', 'limit(', 'put('])
        expect(text).toContain(part);
    });

    it('an unknown topic is one friendly line and does not throw', () => {
      expect(helpText('nope')).toBe('No help for "nope". Try memos.help()');
      expect(() => helpText(42 as any)).not.toThrow();
      expect(helpText({} as any)).toContain('No help for');
    });
  });

  describe('printing', () => {
    let logged: unknown[][];

    beforeEach(() => {
      logged = [];
      spyOn(console, 'log').and.callFake((...args: unknown[]) => void logged.push(args));
      spyOn(console, 'groupCollapsed').and.callFake((...args: unknown[]) => void logged.push(['group', ...args]));
      spyOn(console, 'group').and.callFake((...args: unknown[]) => void logged.push(['group', ...args]));
      spyOn(console, 'groupEnd');
      resetBanner();
    });
    afterAll(() => resetBanner());

    const styles = () =>
      logged.flat().filter((arg) => typeof arg === 'string' && arg.includes('background')) as string[];

    it('printHelp styles with %c, in the colours of the dark theme, and does not throw', () => {
      expect(() => printHelp()).not.toThrow();
      expect(logged.flat().some((arg) => typeof arg === 'string' && arg.includes('%c'))).toBeTrue();
      expect(styles().some((style) => style.includes('#1e1e1e') && style.includes('#d4d4d4'))).toBeTrue();
      expect(styles().some((style) => style.includes('#57ab5a'))).toBeTrue();
      expect(styles().some((style) => style.includes('#7a7a7a'))).toBeTrue();
      expect(styles().every((style) => style.includes('monospace'))).toBeTrue();
    });

    it('the text stays copyable: the lines of the reference are in the logged strings', () => {
      printHelp('ls');
      const all = logged.flat().filter((arg) => typeof arg === 'string').join('\n');
      expect(all).toContain('Usage: ls');
    });

    it('the full reference has a collapsed group per section', () => {
      printHelp();
      expect((console.groupCollapsed as jasmine.Spy).calls.count()).toBe(3);
    });

    it('one topic is an open group, an unknown topic is a plain line', () => {
      printHelp('cards');
      expect((console.group as jasmine.Spy).calls.count()).toBe(1);
      logged.length = 0;
      printHelp('nope');
      expect(logged.length).toBe(1);
      expect(String(logged[0][0])).toContain('No help for "nope"');
    });

    it('never throws, even when the console does', () => {
      (console.log as jasmine.Spy).and.throwError('broken console');
      expect(() => printHelp('ls')).not.toThrow();
    });

    it('the banner is printed once per page load, styled with %c', () => {
      expect(printBanner()).toBeTrue();
      expect(printBanner()).toBeFalse();
      expect(printBanner()).toBeFalse();
      expect((console.log as jasmine.Spy).calls.count()).toBe(1);
      const [format, ...used] = logged[0] as string[];
      expect(used.length).toBe(format.split('%c').length - 1);
      expect(format.replace(/%c/g, '').replace(/\s+/g, ' ')).toContain('window.memos · Dexie in the global scope');
      expect(used.some((style) => style.includes('#57ab5a'))).toBeTrue();
    });

    it('the whole frame has one colour: the top, the bottom and both sides; only the words inside are light', () => {
      printBanner();
      const [format, ...used] = logged[0] as string[];
      const parts = format.split('%c').slice(1);
      const frame = used.filter((style) => style.includes('#3a3a3a'));
      /** every box character sits in a segment with the frame colour */
      parts.forEach((part, at) => {
        if (/[│┌┐└┘]/.test(part)) expect(used[at]).toContain('#3a3a3a');
        if (/window\.memos|rottenOf|memos\.help/.test(part)) expect(used[at]).toContain('#d4d4d4');
      });
      /** the top and the bottom edge plus the two sides of each of the 6 lines in between */
      expect(frame.length).toBe(3 - 1 + 6 * 2 + 1);
    });

    it('resetBanner lets the banner print again (tests only)', () => {
      printBanner();
      resetBanner();
      expect(printBanner()).toBeTrue();
    });
  });
});
