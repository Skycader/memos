import { Injectable } from '@angular/core';
import { CoreService } from '../../core/services/core.service';
import { AppDB, Card, db, freeUid, wipe } from '../../database/services/db';
import { MathService } from '../../math/services/math.service';
import { FontService } from '../../core/services/font.service';
import { parseCsv, toCsv } from '../../exchange/csv';
import { ExchangeService } from '../../exchange/exchange.service';
import { readLayers } from '../../exchange/layers';
import { periods } from '../../repeat/stats';
import { bannerText, helpText as consoleHelp } from '../../core/console-help';
import { ThemeService } from '../../core/services/theme.service';
import { COMMANDS } from '../../terminal/commands';
import { ShellRunner } from '../../terminal/commands/command';
import { TerminalService } from '../../terminal/services/terminal.service';
import { tokenize } from '../../terminal/services/tokenizer';
import { DoctorService } from './doctor.service';

/**
 * Title of the root test directory. Everything the self-test creates
 * lives under /__test__, so it can be found and purged by this title.
 */
const TEST_TITLE = '__test__';

@Injectable({
  providedIn: 'root',
})
export class DebugService {
  /**
   * Self-test of the core: runs inside the real database,
   * in the /__test__ directory, and cleans up after itself.
   * Triggered by the `test` terminal command.
   */
  constructor(
    private core: CoreService,
    private doctor: DoctorService,
    private math: MathService,
    private theme: ThemeService,
    private font: FontService,
    private exchange: ExchangeService,
    private terminal: TerminalService
  ) {}

  /**
   * Run the full scenario and return a printable report
   * @param shell runs command lines and completes them like the terminal does,
   * without it the terminal scenario is skipped
   */
  public async selfTest(shell?: ShellRunner): Promise<string> {
    const lines: string[] = [];
    let passed = 0;
    let failed = 0;

    const check = (name: string, ok: boolean, info = '') => {
      ok ? passed++ : failed++;
      lines.push(`${ok ? '✔' : '✖'} ${name}${!ok && info ? ' — ' + info : ''}`);
    };

    /**
     * Refuse to run over leftovers of a previous run
     */
    const leftovers = await this.findTestRoots();
    if (leftovers.length > 0) {
      return (
        `(!) /${TEST_TITLE} already exists (leftover of a previous run).\n` +
        `    Run "test clean" to remove it, then "test" again.`
      );
    }

    /**
     * Ids of all test directories, needed for cleanup even if the test fails halfway
     */
    let root = '';
    let a = '';
    let b = '';
    let deep = '';
    /**
     * Same for the doctor scenario: ids of its directories and cards,
     * and whether /lost+found was created by this very test
     */
    let root2 = '';
    let stray = '';
    let strayCards: string[] = [];
    let lostFoundIsOurs = false;
    /**
     * Root of the uniqueness and ids scenario
     */
    let root3 = '';
    /**
     * Root of the terminal scenario, and where the user was before it
     */
    let root4 = '';
    const userPath = this.terminal.getPath();

    try {
      /**
       * TOKENIZER: splitting a command line into words
       */
      const cases: [string, string[] | 'error'][] = [
        ['mkdir 🇫🇷 French A B', ['mkdir', '🇫🇷', 'French', 'A', 'B']],
        ['touch `Un chat` `A cat`', ['touch', 'Un chat', 'A cat']],
        ["touch l'ami friend", ['touch', "l'ami", 'friend']],
        ["touch 'l'ami' friend", ['touch', "l'ami", 'friend']],
        ['touch `say \\`hi\\``', ['touch', 'say `hi`']],
        ['touch say "hi"', ['touch', 'say', '"hi"']],
        ['touch `say "hi" now` x', ['touch', 'say "hi" now', 'x']],
        ['touch `` x', ['touch', '', 'x']],
        ['touch a\\ b', ['touch', 'a b']],
        ['  ls   ', ['ls']],
        ['', []],
        ['touch `Un chat', 'error'],
      ];
      const badCases = cases.filter(([line, expected]) => {
        try {
          return JSON.stringify(tokenize(line)) !== JSON.stringify(expected);
        } catch {
          return expected !== 'error';
        }
      });
      check(
        'tokenizer: backticks, apostrophes, double quotes as plain text, escapes and empty words',
        badCases.length === 0,
        badCases.map(([line]) => line).join(' | ')
      );

      /**
       * REGISTRY: every command is callable and described
       */
      const names = COMMANDS.flatMap((command) => [command.name, ...(command.aliases ?? [])]);
      check(
        'registry: names and aliases are unique',
        new Set(names).size === names.length,
        names.join()
      );
      check(
        'registry: every command has usage, description, why and examples',
        COMMANDS.every(
          (command) =>
            command.usage.startsWith(command.name) &&
            command.description &&
            command.why &&
            command.examples.length > 0
        )
      );
      /**
       * THEME: switch both ways, then put the user's theme back
       */
      const userTheme = this.theme.current;
      const attr = () => document.documentElement.getAttribute('data-theme');
      this.theme.set('dark');
      const darkOk = attr() === 'dark' && localStorage.getItem('memos.theme') === 'dark';
      this.theme.set('light');
      const lightOk = attr() === 'light' && localStorage.getItem('memos.theme') === 'light';
      this.theme.set(userTheme);
      check('theme: dark and light are applied and remembered', darkOk && lightOk);

      /**
       * FONT: switch both ways, the font file must really load, then put the user's font back
       */
      const userFont = this.font.current;
      const fontAttr = () => document.documentElement.getAttribute('data-font');
      this.font.set('JetBrainsMono');
      const jbApplied =
        fontAttr() === 'JetBrainsMono' &&
        localStorage.getItem('memos.font') === 'JetBrainsMono' &&
        getComputedStyle(document.documentElement).getPropertyValue('--font').includes('JetBrains Mono');
      let jbLoaded = false;
      try {
        jbLoaded = (await document.fonts.load('13px "JetBrains Mono"')).length > 0;
      } catch {
        /** the file could not be fetched */
      }
      this.font.set('default');
      const defaultApplied =
        fontAttr() === 'default' && localStorage.getItem('memos.font') === 'default';
      this.font.set(userFont);
      check(
        'font: JetBrainsMono and default are applied and remembered',
        jbApplied && defaultApplied,
        `jb: ${jbApplied}, default: ${defaultApplied}`
      );
      check('font: the JetBrains Mono file loads', jbLoaded);

      /** the emoji font is a second setting: data-emoji, --font-emoji, the file of Noto Color Emoji */
      const userEmoji = this.font.emoji;
      const emojiAttr = () => document.documentElement.getAttribute('data-emoji');
      const rootVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name);
      this.font.setEmoji('NotoColorEmoji');
      const notoApplied =
        emojiAttr() === 'NotoColorEmoji' &&
        localStorage.getItem('memos.emoji') === 'NotoColorEmoji' &&
        rootVar('--font-emoji').includes('Noto Color Emoji') &&
        rootVar('--font').includes('Noto Color Emoji');
      let notoLoaded = false;
      try {
        notoLoaded = (await document.fonts.load('13px "Noto Color Emoji"', '🇩🇪')).length > 0;
      } catch {
        /** the file could not be fetched */
      }
      this.font.setEmoji('system');
      const systemApplied =
        emojiAttr() === 'system' &&
        localStorage.getItem('memos.emoji') === 'system' &&
        !rootVar('--font-emoji').includes('Noto Color Emoji') &&
        rootVar('--font').includes('Segoe UI Emoji');
      this.font.setEmoji(userEmoji);
      check(
        'font: --text:Name and --emoji:Name set the fonts; --text=Name is an error that shows the colon',
        (await shell?.capture('font --text=default'))?.err.includes('--text:default') === true &&
          (await shell?.capture('font --emoji'))?.err.includes('needs a name') === true,
        ''
      );
      check(
        'font --emoji: NotoColorEmoji and system are applied and remembered, separately from the text font',
        notoApplied && systemApplied && this.font.current === userFont,
        `noto: ${notoApplied}, system: ${systemApplied}`
      );
      check('font --emoji: the Noto Color Emoji file loads', notoLoaded);
      const userLine = this.font.line;
      this.font.setLine(1.6);
      const lineApplied =
        document.documentElement.style.getPropertyValue('--line') === '1.6' &&
        localStorage.getItem('memos.line') === '1.6' &&
        parseFloat(getComputedStyle(document.querySelector('.terminal') ?? document.body).lineHeight) > 0;
      this.font.setLine(userLine);
      check(
        'font line: the space between lines is applied and remembered; values outside 1-3 and words are refused',
        lineApplied &&
          this.font.parseLine('1,5') === 1.5 &&
          this.font.parseLine('default') === 1.25 &&
          this.font.parseLine('0.5') === undefined &&
          this.font.parseLine('4') === undefined &&
          this.font.parseLine('wide') === undefined
      );
      check(
        'font: names are found ignoring case',
        this.font.find('jetbrainsmono') === 'JetBrainsMono' && this.font.find('comic') === undefined
      );

      /**
       * DROP: erasing a database must leave it empty and still usable, with no reload.
       * Done on a scratch database: `test` must never touch the real data
       */
      const scratch = new AppDB('memos-scratch-drop');
      try {
        const sample = { id: 'SCR1', owner: '/', icon: 'x', title: 'before', fields: [] };
        await scratch.directory.add(sample);
        await wipe(scratch);
        const emptied = (await scratch.directory.count()) === 0;
        await scratch.directory.add({ ...sample, title: 'after' });
        check(
          'drop: the database is empty afterwards and still usable (no reload needed)',
          emptied && scratch.isOpen() && (await scratch.directory.count()) === 1,
          `empty: ${emptied}, open: ${scratch.isOpen()}`
        );
      } catch (e: any) {
        check('drop: the database is empty afterwards and still usable (no reload needed)', false, e?.message);
      } finally {
        await scratch.delete();
      }

      /**
       * SCHEMA
       */
      const dirIndexes = db.directory.schema.indexes.map((index) => index.name);
      const cardIndexes = db.card.schema.indexes.map((index) => index.name);
      check(
        'db: schema has [owner+title] and no indexes over arrays',
        db.verno >= 2 &&
          dirIndexes.includes('[owner+title]') &&
          !dirIndexes.includes('fields') &&
          !cardIndexes.includes('contents'),
        `v${db.verno}, directory: [${dirIndexes}], card: [${cardIndexes}]`
      );

      /**
       * STRUCTURE
       * /__test__
       *   ├─ a
       *   │   └─ deep
       *   └─ b
       */
      root = String(await this.core.mkdir('/', '🧪', TEST_TITLE, ['Front', 'Back']));
      a = String(await this.core.mkdir(root, '📁', 'aa', ['Q', 'A']));
      b = String(await this.core.mkdir(root, '📁', 'bb', ['Q', 'A']));
      deep = String(await this.core.mkdir(a, '📁', 'deep', ['Q', 'A']));
      const dirIds = [root, a, b, deep];

      const rootDirs = await this.core.lsdir('/', 0);
      check('mkdir: test root is listed in /', rootDirs.some((d) => d.id === root));

      const rootChildren = (await this.core.lsdir(root, 0)).map((d) => d.title).sort();
      check(
        'mkdir: nested dirs are listed in their owner',
        rootChildren.join() === 'aa,bb',
        `got [${rootChildren}]`
      );

      const aChildren = (await this.core.lsdir(a, 0)).map((d) => d.title);
      check('mkdir: second level nesting', aChildren.join() === 'deep', `got [${aChildren}]`);

      const rootRow = await db.directory.get(root as any);
      check(
        'mkdir: fields are stored',
        rootRow?.fields.join() === 'Front,Back' && rootRow?.icon === '🧪',
        JSON.stringify(rootRow)
      );

      /**
       * CARDS
       */
      await this.core.touch(['q1', 'a1'], a);
      await this.core.touch(['q2', 'a2'], a);
      await this.core.touch(['q3', 'a3'], deep);
      await this.core.touch(['q4', 'a4'], b);
      await this.core.touch(['q5', 'a5', 'extra'], root);

      const countIn = (owner: string) => db.card.where('owner').equals(owner).count();
      check('touch: 2 cards in a', (await countIn(a)) === 2, `got ${await countIn(a)}`);
      check('touch: 1 card in deep', (await countIn(deep)) === 1);
      check('touch: 1 card in b', (await countIn(b)) === 1);
      check('touch: 1 card in test root', (await countIn(root)) === 1);

      const lsCards = await this.core.ls(a, 0);
      check('ls: lists cards of a directory', lsCards.length === 2, `got ${lsCards.length}`);

      const threeSides = (await this.core.ls(root, 0))[0];
      check(
        'touch: status matrix matches amount of sides',
        threeSides?.contents.length === 3 && threeSides?.spec.status.length === 3,
        JSON.stringify(threeSides?.spec)
      );

      const rootCardsBefore = await countIn('/');
      await this.core.touch(['should', 'not exist'], '/');
      check(
        'touch: refuses to create cards in root',
        (await countIn('/')) === rootCardsBefore
      );

      /**
       * INTEGRITY: no card without an existing parent directory
       */
      const testCards = await db.card.where('owner').anyOf(dirIds).toArray();
      check(
        'integrity: every card has an existing owner dir',
        testCards.length === 5 && testCards.every((c) => dirIds.includes(c.owner)),
        `cards: ${testCards.length}`
      );
      const testDirs = await db.directory.where('owner').anyOf([root, a, b, deep]).toArray();
      check(
        'integrity: every nested dir has an existing owner dir',
        testDirs.length === 3 && testDirs.every((d) => dirIds.includes(d.owner))
      );

      /**
       * REMOVE: dir goes away, and all its content goes with it
       */
      const wentWithRoot = await this.core.removeDir(root);
      check('rmdir: removed dir is gone', (await db.directory.get(root as any)) === undefined);
      check(
        'rmdir: reports every directory (itself included) and card that went',
        wentWithRoot.dirs === 4 && wentWithRoot.cards === 5,
        JSON.stringify(wentWithRoot)
      );
      const nothing = await this.core.removeDir(root);
      check(
        'rmdir: a directory that is not there reports nothing removed',
        nothing.dirs === 0 && nothing.cards === 0
      );

      const orphanDirs = await db.directory.where('owner').anyOf(dirIds).count();
      check(
        'rmdir: no subdirectories left without a parent',
        orphanDirs === 0,
        `${orphanDirs} orphan dir(s)`
      );

      const orphanCards = await db.card.where('owner').anyOf(dirIds).count();
      check(
        'rmdir: no cards left without a parent',
        orphanCards === 0,
        `${orphanCards} orphan card(s)`
      );

      /**
       * DOCTOR: simulate an interrupted removal, when the parent is already
       * gone but its content is left behind. The scan is run over the real
       * database, so only the test's own orphans are looked at and moved.
       */
      lostFoundIsOurs = (await this.doctor.findLostFound()) === null;
      root2 = String(await this.core.mkdir('/', '🧪', TEST_TITLE, []));
      stray = String(await this.core.mkdir(root2, '📁', 'stray', []));
      await this.core.touch(['inside', 'hanging dir'], stray);
      await this.core.touch(['direct', 'hanging card'], root2);
      strayCards = (await db.card.where('owner').anyOf([stray, root2]).toArray()).map(
        (card) => card.id
      );
      // raw delete of the parent only: this is what an interrupted rmdir would leave
      await db.directory.delete(root2 as any);

      const scan = await this.doctor.scan();
      const myDirs = scan.orphanDirs.filter((dir) => dir.id === stray);
      const myCards = scan.orphanCards.filter((card) => card.owner === root2);
      check(
        'doctor: finds a directory hanging without a parent',
        myDirs.length === 1 && myDirs[0].cards === 1 && myDirs[0].subdirs === 0,
        JSON.stringify(myDirs)
      );
      check('doctor: finds a card hanging without a parent', myCards.length === 1);

      const moved = await this.doctor.moveToLostFound({
        ...scan,
        orphanDirs: myDirs,
        orphanCards: myCards,
      });
      const lostFound = await this.doctor.findLostFound();
      check(
        'doctor fix: moves orphans to /lost+found',
        moved.dirs === 1 &&
          moved.cards === 1 &&
          lostFound !== null &&
          (await db.directory.get(stray as any))?.owner === lostFound &&
          (await db.card.where('owner').equals(lostFound).count()) >= 1,
        JSON.stringify(moved)
      );

      const after = await this.doctor.scan();
      check(
        'doctor fix: nothing of the test hangs anymore',
        !after.orphanDirs.some((dir) => dir.id === stray) &&
          !after.orphanCards.some((card) => strayCards.includes(card.id))
      );

      /**
       * TERMINAL: whole command lines, through the tokenizer and the registry,
       * exactly as typed. Runs in root, the user's directory is put back at the end
       */
      if (shell) {
        const run = (line: string) => shell.capture(line);

        await run('cd /');
        const made = await run(`mkdir ${TEST_TITLE} Front Back`);
        root4 = (await this.core.lsdir('/', 0)).find((dir) => dir.title === TEST_TITLE)?.id ?? '';
        check(
          'terminal: mkdir says directory added and the id of the new directory (chips)',
          made.out === `📁 directory added 🏷 ${root4}` && made.err === '',
          JSON.stringify(made)
        );

        await run(`cd ${TEST_TITLE}`);
        await run('mkdir `Sub Dir` Q A');

        /** ls: directories and cards together, or only one kind */
        const touched = await run('touch top side');
        const touchedId = (await this.core.cardsUnder(root4)).find(({ card }) => card.contents[0] === 'top')?.card.id ?? '';
        check(
          'terminal: touch says Card added and the id of the new card (chips)',
          touchedId !== '' && touched.out === `🗃 Card added 🏷 ${touchedId}` && touched.err === '',
          JSON.stringify(touched)
        );
        const lsAll = (await run('ls')).out;
        const lsDirs = (await run('ls d')).out;
        const lsCards = (await run('ls c')).out;
        const hasDir = (text: string) => text.includes('Directories') && text.includes('Sub Dir');
        const hasCard = (text: string) => text.includes('Cards') && /\btop\s+side\b/.test(text);
        check('ls: shows directories and cards', hasDir(lsAll) && hasCard(lsAll), lsAll);
        check(
          'ls d and ls -d: only directories',
          hasDir(lsDirs) && !hasCard(lsDirs) && (await run('ls -d')).out === lsDirs,
          lsDirs
        );
        check(
          'ls c and ls -c: only cards',
          hasCard(lsCards) && !hasDir(lsCards) && (await run('ls -c')).out === lsCards,
          lsCards
        );
        check(
          'ls: both letters mean both kinds, anything else is an error',
          (await run('ls dc')).out === lsAll &&
            (await run('ls -dc')).out === lsAll &&
            (await run('ls x')).err.includes('Usage: ls') &&
            (await run('ls -')).err.includes('Usage: ls')
        );
        check(
          'lsd, lsdir and dir are gone: ls d replaces them',
          (await run('lsd')).err.includes('not found') &&
            (await run('lsdir')).err.includes('not found') &&
            (await run('dir')).err.includes('not found')
        );

        /**
         * ls pages: the directories are always all of them; the cards are cut in pages of 10: 45 cards are
         * 5 pages of 10, 10, 10, 10 and 5
         */
        await run('mkdir Pages Q A');
        const pagesId = (await this.core.lsdir(root4, 0)).find((dir) => dir.title === 'Pages')?.id ?? '';
        for (const name of ['d1', 'd2', 'd3']) await this.core.mkdir(pagesId, '📁', name, []);
        for (let i = 1; i <= 45; i++) await this.core.touch([`q${i}`, `a${i}`], pagesId);
        await run('cd Pages');

        /** the rows of a table: the lines under its rule, up to the empty line */
        const rowsOf = (text: string, title: string) => {
          const lines = text.split('\n');
          const at = lines.findIndex((line) => line === ` * ${title}`);
          if (at < 0) return [];
          const rows: string[] = [];
          for (let i = at + 4; i < lines.length && lines[i] !== ''; i++) rows.push(lines[i]);
          return rows;
        };
        const count = (text: string, word: string) =>
          rowsOf(text, word === 'DIR' ? 'Directories' : 'Cards').length;
        const idsOf = (text: string) => rowsOf(text, 'Cards').map((row) => row.split(/\s+/)[0]);
        const page1 = (await run('ls')).out;
        const page2 = (await run('ls --page:2')).out;
        const page5 = (await run('ls --page:5')).out;
        check(
          'ls: the first page has all the directories, then 10 cards, and says "page 1 of 5"',
          count(page1, 'DIR') === 3 &&
            count(page1, 'CARD') === 10 &&
            page1.includes('page 1 of 5') &&
            page1.includes('ls --page:2 for the next page'),
          page1.split('\n').slice(-2).join(' | ')
        );
        check(
          'ls --page:2 and --page:5: the next pages keep all the directories, the last one has no next-page hint',
          count(page2, 'DIR') === 3 &&
            count(page2, 'CARD') === 10 &&
            page2.includes('page 2 of 5') &&
            count(page5, 'CARD') === 5 &&
            page5.includes('page 5 of 5') &&
            !page5.includes('for the next page')
        );
        const allIds = [
          ...idsOf(page1),
          ...idsOf(page2),
          ...idsOf((await run('ls --page:3')).out),
          ...idsOf((await run('ls --page:4')).out),
          ...idsOf(page5),
        ];
        check(
          'ls: the pages together hold every card exactly once',
          allIds.length === 45 && new Set(allIds).size === 45,
          `${allIds.length} cards, ${new Set(allIds).size} different`
        );
        const cardPage = (await run('ls c')).out;
        check(
          'ls c: pages count only cards, and the hint keeps the filter',
          count(cardPage, 'DIR') === 0 &&
            count(cardPage, 'CARD') === 10 &&
            cardPage.includes('page 1 of 5') &&
            cardPage.includes('ls c --page:2 for the next page') &&
            (await run('ls --page:3 c')).out.includes('page 3 of 5') &&
            (await run('ls d')).out.includes('page') === false
        );
        const farPage = await run('ls --page:6');
        check(
          'ls: a page that does not exist, page 0 and two page numbers are errors',
          farPage.err.includes('no page 6') &&
            (await run('ls --page:0')).err.includes('counted from 1') &&
            (await run('ls --page:1 --page:2')).err.includes('Usage: ls'),
          farPage.err
        );
        check(
          'ls: a short directory has no page line',
          !lsAll.includes('page ') && !lsAll.includes('of ')
        );

        /** put the scene back: the rest of the scenario expects /__test__ with one directory */
        await run(`cd /${TEST_TITLE}`);
        await this.core.removeDir(pagesId);

        /**
         * ls -s / -all / page:size: the cards are sorted first and cut after; the directories are never cut;
         * the cards of the whole tree are listed at / only
         */
        await run('mkdir SortDir Q A');
        const sortDir = (await this.core.lsdir(root4, 0)).find((dir) => dir.title === 'SortDir')?.id ?? '';
        for (let i = 1; i <= 12; i++) await this.core.mkdir(sortDir, '📁', `sd${String(i).padStart(2, '0')}`, []);
        for (const name of ['s1', 's2', 's3']) await this.core.touch([name, name + 'a'], sortDir);
        const sortCardsDb = (await db.card.where('owner').equals(sortDir).toArray()).sort((a, b) =>
          a.contents[0] < b.contents[0] ? -1 : 1
        );
        const sNow = Date.now();
        const sHour = 3_600_000;
        /**
         * s1: 6 h late, rest 24 h  -> rotten 25%      s2: 10 h late, rest 100 h -> rotten 10%
         * s3: not due, rest 300 h, due in 50 h
         */
        const sShape: [number, number, number][] = [
          [24, 6, 0],
          [100, 10, 0],
          [300, -50, 0],
        ];
        for (const [at, [rest, late]] of sShape.entries())
          await db.card.update(sortCardsDb[at].id as any, {
            next: sNow - late * sHour,
            prev: sNow - late * sHour - rest * sHour,
          });
        const sIds = sortCardsDb.map((card) => card.id);
        const order = (text: string) =>
          idsOf(text)
            .filter((id) => sIds.includes(id))
            .map((id) => sIds.indexOf(id) + 1)
            .join('');
        await run('cd SortDir');
        check(
          'ls --sort: rotten (r) puts the more rotten first: 25% before 10% before not due',
          order((await run('ls c --sort:rotten')).out) === '123' && order((await run('ls c --sort:r')).out) === '123'
        );
        check(
          'ls --sort: interval is the longest first by default (3, 2, 1), i:asc reverses it',
          order((await run('ls c --sort:interval')).out) === '321' && order((await run('ls c --sort:i:asc')).out) === '123'
        );
        check(
          'ls --sort: last-repeat (last) is now - prev from the biggest, repeat-in (in) from the soonest',
          order((await run('ls c --sort:last')).out) === '321' &&
            order((await run('ls c --sort:in')).out) === '213' &&
            order((await run('ls c --sort:in:desc')).out) === '312' &&
            order((await run('ls c --sort:rotten:asc')).out).length === 3
        );
        check(
          'ls --sort:queue: the order of ask, due cards first, then the rest; a direction does not change it',
          order((await run('ls c --sort:queue')).out) === '123' &&
            order((await run('ls c --sort:q:asc')).out) === '123' &&
            order((await run('ls c --all')).out) === '123'
        );

        const sd = await run('ls d --sort:rotten');
        check(
          'ls: all 12 directories are listed, there is no cap on them; the cards stay 3',
          rowsOf(sd.out, 'Directories').length === 12 && rowsOf((await run('ls')).out, 'Directories').length === 12
        );
        check(
          'ls --sort: a bare --sort, an unknown criterion, a bad direction, page 0, size 0, the old -s and 3:5 and = are errors',
          (await run('ls --sort')).err.includes('needs a value') &&
            (await run('ls --sort:nope')).err.includes('Sort by rotten') &&
            (await run('ls --sort:r:up')).err.includes('Sort by rotten') &&
            (await run('ls -s rotten')).err.includes('Usage: ls') &&
            (await run('ls 3:5')).err.includes('--page:3:5') &&
            (await run('ls --page=3')).err.includes('--page:3') &&
            (await run('ls --page:0')).err.includes('counted from 1') &&
            (await run('ls --page:1:0')).err.includes('1 card or more')
        );

        /** page:size on the sorted list: 3 cards, size 2 */
        const sizeTwo = await run('ls c --sort:i --page:1:2');
        const sizeTwoB = await run('ls c --sort:i --page:2:2');
        check(
          'ls --page:N:SIZE: 2 cards a page, cut after sorting (3, 2 then 1); the hint keeps the order and the size',
          order(sizeTwo.out) === '32' &&
            order(sizeTwoB.out) === '1' &&
            sizeTwo.out.includes('page 1 of 2') &&
            sizeTwo.out.includes('ls c --sort:interval:desc --page:2:2 for the next page') &&
            (await run('ls c --all --page:2:2')).out.includes('page 2 of 2'),
          sizeTwo.out
        );
        check(
          'ls --all: no limit of cards (the order of the queue); --all --page:2 skips 10 and shows the rest',
          rowsOf((await run('ls c --all')).out, 'Cards').length === 3 &&
            rowsOf((await run('ls c --all --page:2')).out, 'Cards').length === 0 &&
            (await run('ls c --all --sort:i')).out.includes('page') === false
        );
        await run('cd ..');

        /** the root has no cards; ls lists only the cards that lie in the directory, ls -r the whole tree under it */
        await run('cd /');
        const rootList = (await run('ls c --all')).out;
        const rootTree = (await run('ls c --all -r')).out;
        await run('cd /' + TEST_TITLE);
        const nestedList = (await run('ls c --all')).out;
        const nestedTree = (await run('ls c --all -r')).out;
        const nestedLong = (await run('ls c --all --recursive')).out;
        check(
          'ls: no cards at /, only the direct ones in a directory; ls -r lists the cards of the whole tree under it',
          idsOf(rootList).length === 0 &&
            !rootList.includes('Cards') &&
            sIds.every((id) => idsOf(rootTree).includes(id)) &&
            sIds.every((id) => !idsOf(nestedList).includes(id)) &&
            sIds.every((id) => idsOf(nestedTree).includes(id)) &&
            nestedLong === nestedTree,
          `${idsOf(rootList).length} at /, ${idsOf(rootTree).length} at / with -r, ${idsOf(nestedList).length} here, ${idsOf(nestedTree).length} here with -r`
        );
        await run('cd /' + TEST_TITLE);
        await run('rmdir SortDir');

        /**
         * rm removes one card by id. Along the way: a double quote is plain text in a side
         */
        await run('touch gone "bye"');
        const gone = (await db.card.where('owner').equals(root4).toArray()).find(
          (card) => card.contents[0] === 'gone'
        );
        check(
          'touch: a double quote inside a side stays as typed',
          gone?.contents.join('|') === 'gone|"bye"',
          JSON.stringify(gone?.contents)
        );
        const cardsBefore = await db.card.where('owner').equals(root4).count();
        const removedCard = await run(`rm ${gone?.id}`);
        check(
          'rm: removes exactly one card by id',
          removedCard.err === '' &&
            removedCard.out.includes('Removed card') &&
            (await db.card.get((gone as any).id)) === undefined &&
            (await db.card.where('owner').equals(root4).count()) === cardsBefore - 1,
          removedCard.out + removedCard.err
        );
        check(
          'rm: the same id again, a directory id, no argument and two arguments are errors',
          (await run(`rm ${gone?.id}`)).err.includes('no card') &&
            (await run(`rm ${root4}`)).err.includes('rmdir') &&
            (await run('rm')).err.includes('Usage: rm') &&
            (await run('rm a b')).err.includes('Usage: rm') &&
            (await db.directory.get(root4 as any)) !== undefined
        );

        /**
         * seed: the demo data goes into the current directory (/__test__)
         */
        const seeded = await run('seed');
        check(
          'seed: creates "Demo" with 3 decks and 46 cards',
          seeded.err === '' && seeded.out.includes('4 directories and 46 cards'),
          seeded.out + seeded.err
        );
        await run('cd Demo');
        const decks = (await run('ls d')).out;
        check(
          'seed: Demo holds French (3 sides), Capitals and Math',
          decks.includes('Original, Transcription, Translation') &&
            decks.includes('Capitals') &&
            decks.includes('Math')
        );
        await run('cd French');
        const french1 = (await run('ls')).out;
        const french2 = (await run('ls --page:2')).out;
        const french3 = (await run('ls --page:3')).out;
        const leChat = /le chat\s+\/lə ʃa\/\s+cat/;
        check(
          'seed: French has 26 cards, 3 pages of ls (10, 10 and 6)',
          french1.includes('page 1 of 3') &&
            count(french1, 'CARD') === 10 &&
            count(french2, 'CARD') === 10 &&
            count(french3, 'CARD') === 6 &&
            Number(leChat.test(french1)) + Number(leChat.test(french2)) + Number(leChat.test(french3)) === 1
        );
        await run(`cd /${TEST_TITLE}`);
        const secondSeed = await run('seed');
        check(
          'seed: refuses to run twice in the same directory, and says how to remove it',
          secondSeed.err.includes('already exists') && secondSeed.err.includes('rmdir'),
          secondSeed.err
        );
        const demoId = (await this.core.lsdir(root4, 0)).find((dir) => dir.title === 'Demo')?.id ?? '';
        const demoGone = await run(`rmdir ${demoId}`);
        check(
          'rmdir: says how many inner directories and cards went (Demo: 3 and 46)',
          demoGone.out.includes(`Removed directory ${demoId} with 3 inner directories and 46 cards`),
          demoGone.out + demoGone.err
        );
        check(
          'seed: Demo is removed as a whole by rmdir (no cards left behind)',
          (await db.card.where('owner').equals(demoId).count()) === 0 &&
            (await this.core.lsdir(root4, 0)).every((dir) => dir.title !== 'Demo')
        );
        /** Tab completion, with the directories created above next to us */
        const tab = async (typed: string) => (await shell.complete(typed)).buffer;
        const tabOptions = async (typed: string) => (await shell.complete(typed)).options;
        check(
          'tab: completes a command name',
          (await tab('fo')) === 'font ' && (await tab('th')) === 'theme ',
          `${await tab('fo')} | ${await tab('th')}`
        );
        check('tab: help completes the name of a command', (await tab('help to')) === 'help touch');

        /** ids: we are in /__test__, with one card and one directory in it */
        const topId = (await db.card.where('owner').equals(root4).toArray())[0]?.id ?? '';
        const subId = (await this.core.lsdir(root4, 0))[0]?.id ?? '';
        check(
          'tab: a name typed in full gets its space, longer names do not hide it (rm, rmdir)',
          (await tab('rm')) === 'rm ' && (await tab('rmd')) === 'rmdir ' && (await tab('cd')) === 'cd ',
          `${await tab('rm')} | ${await tab('rmd')} | ${await tab('cd')}`
        );
        check(
          'tab: rm completes the id of a card here, rmdir the id of a directory here',
          topId !== '' &&
            subId !== '' &&
            (await tab('rm ')) === `rm ${topId}` &&
            (await tab(`rm ${topId.slice(0, 2)}`)) === `rm ${topId}` &&
            (await tab(`rmdir ${subId.slice(0, 2)}`)) === `rmdir ${subId}` &&
            (await tab('rm !!')) === 'rm !!',
          `card ${topId}: ${await tab('rm ')}, dir ${subId}: ${await tab(`rmdir ${subId.slice(0, 2)}`)}`
        );
        check(
          'tab: lists the options when a name is ambiguous',
          (await tabOptions('d')).sort().join() === 'doctor,drop',
          (await tabOptions('d')).join()
        );
        check(
          'tab: completes the argument of a command to the end (font J -> JetBrainsMono)',
          (await tab('font J')) === 'font JetBrainsMono' &&
            (await tab('font jet')) === 'font JetBrainsMono' &&
            (await tab('theme d')) === 'theme dark' &&
            (await tab('doctor f')) === 'doctor fix'
        );
        check(
          'tab: completes a directory name, quoting it when it has spaces',
          (await tab('cd Sub')) === 'cd `Sub Dir`' && (await tab(`cd /${TEST_TITLE.slice(0, 4)}`)) === `cd /${TEST_TITLE}`,
          `${await tab('cd Sub')} | ${await tab(`cd /${TEST_TITLE.slice(0, 4)}`)}`
        );
        check(
          'tab: leaves the text alone when there is nothing to complete',
          (await tab('font zzz')) === 'font zzz' && (await tab('frobnicate')) === 'frobnicate'
        );

        /** bare font and theme show the current value and what is available */
        const fontInfo = (await run('font')).out;
        const themeInfo = (await run('theme')).out;
        check(
          'font and theme without arguments show the current value and the available ones',
          fontInfo.includes('Font: ') &&
            fontInfo.includes('Available: default, JetBrainsMono') &&
            themeInfo.includes('Theme: ') &&
            themeInfo.includes('Available: dark, light'),
          `${fontInfo} | ${themeInfo}`
        );

        await run('cd `Sub Dir`');
        const where = (await run('pwd')).out;
        check('terminal: cd into a name with spaces (backticks)', where === `/${TEST_TITLE}/Sub Dir`, where);

        await run('touch `Un chat` `A cat`');
        const listed = (await run('ls')).out;
        check(
          'terminal: touch keeps quoted sides with spaces as single sides',
          /Un chat\s+A cat/.test(listed),
          listed
        );

        /** touch ?: a side that is only shown and never typed in, kept on the card (spec.qfields) */
        await run('mkdir QuestionOnly Q A Extra');
        await run('cd QuestionOnly');
        const qoDir = (await this.terminal.getCDI()) as string;
        const qoFirst = await run('touch ?`Un chat` `A cat` plain');
        const qoLast = await run('touch a b ?c');
        const qoBoth = await run('touch ?a ?b ?c');
        const qoLiteral = await run('touch ??why because ?');
        const qoPlain = await run('touch x y z');
        const qoCards = await db.card.where('owner').equals(qoDir).toArray();
        const qoByFirst = (side: string) => qoCards.find((card) => card.contents[0] === side);
        check(
          'touch ?: the marked side is stored without the ? and its place is kept in spec.qfields',
          qoFirst.err === '' &&
            JSON.stringify(qoByFirst('Un chat')?.contents) === '["Un chat","A cat","plain"]' &&
            JSON.stringify(qoByFirst('Un chat')?.spec.qfields) === '[0]' &&
            JSON.stringify(qoByFirst('a')?.contents) === '["a","b","c"]' &&
            JSON.stringify(qoByFirst('a')?.spec.qfields) === '[2]',
          JSON.stringify(qoCards.map((card) => [card.contents, card.spec.qfields]))
        );
        check(
          'touch ?: a card without a mark has no qfields at all, as before',
          qoLast.err === '' &&
            qoByFirst('x')?.spec.qfields === undefined &&
            JSON.stringify(qoByFirst('x')?.spec.status) === '[[],[],[]]'
        );
        check(
          'touch ?: ?? is one ordinary ? and a lone ? is a side, neither is question only',
          qoLiteral.err === '' &&
            JSON.stringify(qoByFirst('?why')?.contents) === '["?why","because","?"]' &&
            qoByFirst('?why')?.spec.qfields === undefined,
          qoLiteral.err
        );
        check(
          'touch ?: a card with nothing to answer is refused and nothing is created',
          qoBoth.err.includes('question only') &&
            qoCards.length === 4 &&
            qoPlain.err === '',
          `${qoBoth.err} | ${qoCards.length} cards`
        );
        let qoCore = '';
        try {
          await this.core.touch(['a', 'b'], qoDir, [2]);
        } catch (e: any) {
          qoCore = e.message;
        }
        check(
          'core touch: a question only side that is not on the card is refused',
          qoCore.includes('one of the sides') &&
            (await db.card.where('owner').equals(qoDir).count()) === 4,
          qoCore
        );
        check(
          'help touch: shows the ? example',
          (await run('help touch')).out.includes('touch ?`Un chat` `A cat`')
        );
        /** edit <id> N:value: sides are counted from 1, the rest of the card stays */
        const chat = qoByFirst('Un chat') as Card;
        const editOne = await run(`edit ${chat.id} 2:\`A dog\``);
        const afterOne = (await db.card.get(chat.id as any)) as Card;
        check(
          'edit: changes one side by its place counted from 1, the others and the schedule stay',
          editOne.err === '' &&
            JSON.stringify(afterOne.contents) === '["Un chat","A dog","plain"]' &&
            JSON.stringify(afterOne.spec) === JSON.stringify(chat.spec) &&
            afterOne.next === chat.next &&
            afterOne.prev === chat.prev &&
            afterOne.owner === chat.owner &&
            editOne.out.includes('side 2: `A cat` -> `A dog`'),
          editOne.out + editOne.err + JSON.stringify(afterOne.contents)
        );
        const editMany = await run(`edit ${chat.id} 1:chien 3:`);
        const afterMany = (await db.card.get(chat.id as any)) as Card;
        check(
          'edit: several sides at once, an empty value empties the side, a plain value takes question only off',
          editMany.err === '' &&
            JSON.stringify(afterMany.contents) === '["chien","A dog",""]' &&
            afterMany.spec.qfields === undefined,
          JSON.stringify(afterMany.contents)
        );
        await run(`edit ${chat.id} 2:10:30`);
        check(
          'edit: only the first colon counts, the value keeps the others',
          ((await db.card.get(chat.id as any)) as Card).contents[1] === '10:30'
        );
        const editBad = await run(`edit ${chat.id} 1:changed 9:nope`);
        check(
          'edit: a place past the last side is an error and nothing is changed, not even the good sides',
          editBad.err.includes('no side 9') &&
            ((await db.card.get(chat.id as any)) as Card).contents[0] === 'chien',
          editBad.err
        );
        check(
          'edit: unknown id, no changes, side 0, a word without N: and a repeated side are errors',
          (await run('edit zzzz 1:x')).err.includes('no card') &&
            (await run(`edit ${chat.id}`)).err.includes('Usage: edit') &&
            (await run('edit')).err.includes('Usage: edit') &&
            (await run(`edit ${chat.id} 0:x`)).err.includes('from 1') &&
            (await run(`edit ${chat.id} hello`)).err.includes('N:value') &&
            (await run(`edit ${chat.id} 1:a 1:b`)).err.includes('twice') &&
            ((await db.card.get(chat.id as any)) as Card).contents[0] === 'chien'
        );
        /**
         * edit N:? / N:! / N:?text / N:!text / N:??text / N:!!text: the role of a side (spec.qfields, 0-based)
         */
        const roleOf = async () => {
          const card = (await db.card.get(chat.id as any)) as Card;
          return `${JSON.stringify(card.contents)} ${JSON.stringify(card.spec.qfields)}`;
        };
        await run(`edit ${chat.id} 1:! 2:Back`);
        const roleStart = await roleOf();
        const roleQ = await run(`edit ${chat.id} 2:?`);
        const roleQState = await roleOf();
        const roleA = await run(`edit ${chat.id} 2:!`);
        const roleAState = await roleOf();
        check(
          'edit N:? makes a side question only and keeps its value; N:! takes it off and keeps the value',
          roleStart === '["chien","Back",""] undefined' &&
            roleQ.err === '' &&
            roleQState === '["chien","Back",""] [1]' &&
            roleQ.out.includes('side 2: `Back` [answer] -> [question only]') &&
            roleAState === '["chien","Back",""] undefined' &&
            roleA.out.includes('side 2: `Back` [question only] -> [answer]'),
          `${roleStart} | ${roleQState} | ${roleAState} | ${roleQ.out} | ${roleA.out}`
        );
        await run(`edit ${chat.id} 2:?hello`);
        const roleQText = await roleOf();
        await run(`edit ${chat.id} 2:!world`);
        const roleAText = await roleOf();
        await run(`edit ${chat.id} 2:??hi`);
        const roleLitQ = await roleOf();
        await run(`edit ${chat.id} 1:? 2:!!hi`);
        const roleLitA = await roleOf();
        await run(`edit ${chat.id} 1:text`);
        const rolePlain = await roleOf();
        check(
          'edit N:?text, N:!text, N:??text, N:!!text and a plain N:text set the value and the role (a plain edit takes question only off)',
          roleQText === '["chien","hello",""] [1]' &&
            roleAText === '["chien","world",""] undefined' &&
            roleLitQ === '["chien","?hi",""] undefined' &&
            roleLitA === '["chien","!hi",""] [0]' &&
            rolePlain === '["text","!hi",""] undefined',
          [roleQText, roleAText, roleLitQ, roleLitA, rolePlain].join(' | ')
        );
        await run(`edit ${chat.id} 3:`);
        const roleEmpty = await roleOf();
        const roleKeep = await run(`edit ${chat.id} 1:? 2:?x`);
        const roleTwo = await roleOf();
        const roleAll = await run(`edit ${chat.id} 3:?`);
        const roleAllState = await roleOf();
        const roleFar = await run(`edit ${chat.id} 9:?`);
        const roleMany = await run(`edit ${chat.id} 2:! 3:!answer max:7d`);
        const roleManyState = (await db.card.get(chat.id as any)) as Card;
        check(
          'edit: 2: empties the side; several sides and a field at once; not every side can be question only; a place past the end is an error',
          roleEmpty === '["text","!hi",""] undefined' &&
            roleKeep.err === '' &&
            roleTwo === '["text","x",""] [0,1]' &&
            roleAll.err.includes('Every side is question only') &&
            roleAllState === roleTwo &&
            roleFar.err.includes('no side 9') &&
            roleMany.err === '' &&
            JSON.stringify(roleManyState.contents) === '["text","x","answer"]' &&
            JSON.stringify(roleManyState.spec.qfields) === '[0]' &&
            roleManyState.spec.maxInterval === 7 * 24 * 60 * 60 * 1000,
          [roleEmpty, roleTwo, roleAll.err, roleFar.err, roleMany.err + JSON.stringify(roleManyState.spec)].join(' | ')
        );
        await run(`edit ${chat.id} 1:?chien 2:10:30 3: max:`);
        const roleHelp = (await run('help edit')).out;
        check(
          'help edit: describes 2:? and 2:! and no longer says that the marks stay',
          roleHelp.includes('2:?') && roleHelp.includes('2:!') && roleHelp.includes('??') && !roleHelp.includes('question only marks stay'),
          roleHelp.slice(0, 200)
        );
        /**
         * edit <directory id>: names of sides, add a side, take one out (empty / drop)
         */
        const cardsOf = async () =>
          (await db.card.where('owner').equals(qoDir).toArray()).map((card) => ({
            id: card.id,
            contents: [...card.contents],
            qfields: card.spec.qfields,
            status: card.spec.status.length,
          }));
        const dirFields = async () => ((await db.directory.get(qoDir as any)) as any).fields as string[];
        const dirBefore = JSON.stringify(await cardsOf());
        const dirHas = async () => JSON.stringify(await dirFields());

        const renameSides = await run(`edit ${qoDir} 1:Front 2:\`Back side\``);
        check(
          'edit dir: renames sides by place, the cards are not touched',
          renameSides.err === '' &&
            (await dirHas()) === '["Front","Back side","Extra"]' &&
            JSON.stringify(await cardsOf()) === dirBefore,
          renameSides.out + renameSides.err + (await dirHas())
        );

        const addSide = await run(`edit ${qoDir} 4:Note`);
        const withNote = await cardsOf();
        check(
          'edit dir: adds a side after the last one, every card gets an empty value for it',
          addSide.err === '' &&
            (await dirHas()) === '["Front","Back side","Extra","Note"]' &&
            withNote.every((card) => card.contents.length === 4 && card.contents[3] === '') &&
            withNote.every((card) => card.status === 4),
          addSide.out + addSide.err
        );
        check(
          'edit dir: a place that is skipped is an error and nothing changes',
          (await run(`edit ${qoDir} 9:Nope`)).err.includes('place 5') &&
            (await dirHas()) === '["Front","Back side","Extra","Note"]'
        );

        /** side 4 holds nothing yet: empty takes it out and says ✓ Clear */
        const clearSide = await run(`edit ${qoDir} 4:empty`);
        check(
          'edit dir: N:empty takes out a side no card has a value in and says ✓ Clear',
          clearSide.err === '' &&
            clearSide.out.includes('✓ Clear') &&
            (await dirHas()) === '["Front","Back side","Extra"]' &&
            (await cardsOf()).every((card) => card.contents.length === 3),
          clearSide.out + clearSide.err
        );

        /** side 3 has values in some cards: empty keeps the side and counts them */
        const keepSide = await run(`edit ${qoDir} 3:empty`);
        const withThird = (await cardsOf()).filter((card) => (card.contents[2] ?? '') !== '').length;
        check(
          'edit dir: N:empty keeps a side some card has a value in, says how many, changes nothing',
          withThird > 0 &&
            keepSide.err.includes(`${withThird} card`) &&
            keepSide.err.includes('3:drop') &&
            (await dirHas()) === '["Front","Back side","Extra"]' &&
            (await cardsOf()).every((card) => card.contents.length === 3),
          keepSide.err
        );

        check(
          'edit dir: the first two sides can not be removed, by empty or by drop',
          (await run(`edit ${qoDir} 2:empty`)).err.includes('at least two') &&
            (await run(`edit ${qoDir} 1:drop`)).err.includes('at least two') &&
            (await dirHas()) === '["Front","Back side","Extra"]'
        );
        check(
          'edit dir: an empty name and N:empty past the last side are errors',
          (await run(`edit ${qoDir} 2:`)).err.includes('can not be empty') &&
            (await run(`edit ${qoDir} 7:empty`)).err.includes('no side 7')
        );

        /** drop asks to confirm: any answer but drop cancels */
        const cardsBeforeDrop = JSON.stringify(await cardsOf());
        const noAnswer = await run(`edit ${qoDir} 3:drop`);
        const wrongAnswer = await shell.capture(`edit ${qoDir} 3:drop`, ['yes']);
        check(
          'edit dir: N:drop asks to type drop; no answer or another word cancels and changes nothing',
          noAnswer.out.includes('Type drop to confirm') &&
            noAnswer.out.includes('Cancelled') &&
            wrongAnswer.out.includes('Cancelled') &&
            (await dirHas()) === '["Front","Back side","Extra"]' &&
            JSON.stringify(await cardsOf()) === cardsBeforeDrop,
          noAnswer.out + wrongAnswer.out
        );

        const dropSide = await shell.capture(`edit ${qoDir} 3:drop`, ['drop']);
        const afterDrop = await cardsOf();
        check(
          'edit dir: N:drop with the answer drop takes the side out of the directory and of every card',
          dropSide.err === '' &&
            dropSide.out.includes(`${withThird} card`) &&
            (await dirHas()) === '["Front","Back side"]' &&
            afterDrop.length === 4 &&
            afterDrop.every((card) => card.contents.length === 2 && card.status === 2),
          dropSide.out + dropSide.err
        );
        check(
          'edit dir: the other sides, the ids and the question only marks of the cards are kept',
          afterDrop.find((card) => card.contents[0] === 'chien')?.contents.join('|') === 'chien|10:30' &&
            JSON.stringify(afterDrop.find((card) => card.contents[0] === 'chien')?.qfields) === '[0]'
        );
        /**
         * drop asks to confirm. Only the refusals are run here: a confirmed drop would erase
         * the whole database, the user's data included, and there is no scratch database to
         * run it in yet (see the db command in the roadmap), so it is not tested by `test`
         */
        const rowsBeforeDrop =
          (await db.directory.count()) * 100000 + (await db.card.count());
        const dropNoAnswer = await run('drop');
        const dropWrong = await shell.capture('drop', ['yes']);
        const dropNearly = await shell.capture('drop', ['drop it']);
        const dropArgs = await run('drop now');
        check(
          'drop: asks to type drop; no answer, another word or extra arguments erase nothing',
          dropNoAnswer.out.includes('Type drop to confirm') &&
            dropNoAnswer.out.includes('Cancelled') &&
            !dropNoAnswer.out.includes('Database erased') &&
            dropWrong.out.includes('Cancelled') &&
            dropNearly.out.includes('Cancelled') &&
            dropArgs.err.includes('Usage: drop') &&
            (await db.directory.count()) * 100000 + (await db.card.count()) === rowsBeforeDrop,
          dropNoAnswer.out + dropWrong.out + dropNearly.out + dropArgs.err
        );
        check(
          'help drop: says that it asks to confirm',
          (await run('help drop')).out.includes('Type drop to confirm') &&
            (await run('help')).out.includes('erase the WHOLE database (asks to confirm)')
        );
        check(
          'edit: an id that is nothing is an error',
          (await run('edit zzzz 1:x')).err.includes('no card or directory')
        );
        check(
          'tab: edit completes the id of a card in the current directory',
          (await tab(`edit ${chat.id.slice(0, 3)}`)) === `edit ${chat.id}` &&
            (await tabOptions(`edit 1:`)).length === 0
        );
        /**
         * mv <what> <where>: only the owner changes, ids stay. We are still in qoDir:
         * MvA and MvB have two sides, MvBare has none
         */
        await run('mkdir MvA X Y');
        await run('mkdir MvB X Y');
        await run('mkdir MvBare');
        const dirIn = async (owner: string, title: string) =>
          (await this.core.lsdir(owner, 0)).find((dir) => dir.title === title)?.id ?? '';
        const mvA = await dirIn(qoDir, 'MvA');
        const mvB = await dirIn(qoDir, 'MvB');
        const mvBare = await dirIn(qoDir, 'MvBare');
        await this.core.touch(['a', 'b'], mvA);
        const mvCard = (await db.card.where('owner').equals(mvA).first()) as Card;
        const ownerOfDir = async (id: string) => ((await db.directory.get(id as any)) as any)?.owner;
        const ownerOfCard = async (id: string) => ((await db.card.get(id as any)) as Card)?.owner;

        const mvDir = await run('mv MvA MvB');
        check(
          'mv: a directory goes into another one by title, with its id and its cards',
          mvDir.err === '' &&
            mvDir.out.includes('Moved directory MvA to') &&
            mvDir.out.endsWith('/MvB') &&
            (await ownerOfDir(mvA)) === mvB &&
            (await ownerOfCard(mvCard.id)) === mvA,
          mvDir.out + mvDir.err
        );
        const mvSelf = await run('mv MvB MvB/MvA');
        const mvSelf2 = await run('mv MvB MvB');
        check(
          'mv: a directory can not go into itself or into a directory inside it, nothing moves',
          mvSelf.err.includes('into itself') &&
            mvSelf2.err.includes('into itself') &&
            (await ownerOfDir(mvB)) === qoDir,
          mvSelf.err + mvSelf2.err
        );
        await run('mkdir MvA X Y');
        const mvClash = await run('mv MvA MvB');
        const clashId = await dirIn(qoDir, 'MvA');
        check(
          'mv: a directory can not go where one with the same title is, nothing moves',
          mvClash.err.includes('already a directory') && (await ownerOfDir(clashId)) === qoDir,
          mvClash.err
        );
        await this.core.removeDir(clashId);

        const mvOne = await run(`mv ${mvCard.id} MvB`);
        const movedCard = (await db.card.get(mvCard.id as any)) as Card;
        check(
          'mv: a card goes into a directory with its id, sides and schedule, no warning if the sides fit',
          mvOne.err === '' &&
            mvOne.out.includes(`Moved card ${mvCard.id} to`) &&
            !mvOne.out.includes('Warning') &&
            movedCard.owner === mvB &&
            JSON.stringify(movedCard.contents) === JSON.stringify(mvCard.contents) &&
            JSON.stringify(movedCard.spec) === JSON.stringify(mvCard.spec) &&
            movedCard.next === mvCard.next,
          mvOne.out + mvOne.err
        );
        const mvWarn = await run(`mv ${mvCard.id} MvBare`);
        check(
          'mv: a card goes into a directory whose sides do not fit, with a warning',
          mvWarn.err === '' &&
            mvWarn.out.includes('Warning: the card has 2 sides, but "MvBare" has no sides') &&
            (await ownerOfCard(mvCard.id)) === mvBare,
          mvWarn.out + mvWarn.err
        );
        const mvRoot = await run(`mv ${mvCard.id} /`);
        const mvSame = await run(`mv ${mvCard.id} MvBare`);
        check(
          'mv: a card can not go to the root or where it already is',
          mvRoot.err.includes('root') &&
            mvSame.err.includes('already there') &&
            (await ownerOfCard(mvCard.id)) === mvBare,
          mvRoot.err + mvSame.err
        );
        const mvNone = await run('mv zzzz MvB');
        const mvNowhere = await run('mv MvB Nowhere');
        const mvArgs = await run('mv MvB');
        check(
          'mv: an unknown name, an unknown target or the wrong number of words is an error',
          mvNone.err.includes('no card or directory') &&
            mvNowhere.err.includes('does not exist') &&
            mvArgs.err.includes('Usage: mv') &&
            (await ownerOfDir(mvB)) === qoDir,
          mvNone.err + mvNowhere.err + mvArgs.err
        );

        /**
         * find [-c <dir>]... <text>: cards whose side holds the text, with the full path of their
         * directory. FindA and FindB hold one cat card each; FindB lies deeper, in FindA/FindDeep
         */
        await run('mkdir FindA Q A');
        await run('mkdir FindOther Q A');
        const findA = await dirIn(qoDir, 'FindA');
        const findOther = await dirIn(qoDir, 'FindOther');
        await this.core.touch(['A cat', 'Un chat'], findA);
        await this.core.touch(['A dog', 'Un chien'], findA);
        await this.core.touch(['A cat too', 'Un chat aussi'], findOther);
        await run('cd FindA');
        await run('mkdir FindDeep Q A');
        const findDeep = await dirIn(findA, 'FindDeep');
        await this.core.touch(['Cat deep', 'UN CHAT profond'], findDeep);
        await run('cd ..');

        const findWords = await run('find un chat');
        const findQuoted = await run('find `un chat`');
        check(
          'find: words are one text, the case does not matter, cards come with the full path of their directory',
          findWords.err === '' &&
            findWords.out === findQuoted.out &&
            findWords.out.includes('/FindA\n') &&
            findWords.out.includes('/FindA/FindDeep\n') &&
            /A cat\s+Un chat/.test(findWords.out) &&
            /Cat deep\s+UN CHAT profond/.test(findWords.out) &&
            !findWords.out.includes('Un chien') &&
            findWords.out.includes('Found 3 cards'),
          findWords.out + findWords.err
        );
        const findOne = await run('find --context:FindA Un chat');
        const findById = await run(`find --context:${findA} Un chat`);
        const findQuotedText = await run('find --context:FindA `Un chat`');
        const findPath = await run(`find --context:FindA/FindDeep Un chat`);
        check(
          'find -c: only in the named directory (and below it), by title, by id or by path, with or without quotes',
          findOne.out.includes('Found 2 cards') &&
            !findOne.out.includes('too') &&
            findById.out === findOne.out &&
            findQuotedText.out === findOne.out &&
            findPath.out.includes('Found 1 card') &&
            !/A cat\s+Un chat/.test(findPath.out),
          findOne.out + findPath.out
        );
        await run('edit FindA icon:🐱');
        await run('cd FindA');
        await run('edit FindDeep icon:🐶');
        await run('cd ..');
        const findIcon = await run('find --context:FindA Un chat');
        check(
          'find: every part of the path has its own icon right before its title (/🌎 Languages/🇫🇷 French); a directory without an icon has none',
          findIcon.out.includes('/🐱 FindA\n') &&
            findIcon.out.includes('/🐱 FindA/🐶 FindDeep\n') &&
            !findIcon.out.includes('🐱 /') &&
            findIcon.out.includes('/QuestionOnly/'),
          findIcon.out
        );
        const findTwo = await run('find --context:FindDeep -c:FindOther chat');
        const findNone = await run('find zzzqq');
        const findNoDir = await run('find --context:Nowhere chat');
        const findNoText = await run('find');
        const findNoName = await run('find --context:FindA');
        check(
          'find: several --context: add up, no match is said and is not an error, a missing directory or text is an error',
          findTwo.out.includes('Found 2 cards') &&
            findNone.out === 'Nothing found' &&
            findNone.err === '' &&
            findNoDir.err.includes('There is no directory') &&
            findNoText.err.includes('Usage: find') &&
            findNoName.err.includes('Usage: find') &&
            (await run('find --context FindA chat')).err.includes('needs a directory') &&
            (await run('find --context=FindA chat')).err.includes('--context:FindA'),
          findTwo.out + findNone.out + findNoDir.err
        );

        /** to the root and back by id: the target may be the id of a directory, wherever it is */
        const mvToRoot = await run('mv MvB /');
        const rootNow = await ownerOfDir(mvB);
        const mvBack = await run(`mv ${mvB} ${qoDir}`);
        check(
          'mv: a directory goes to the root, and back by the id of the target',
          mvToRoot.err === '' &&
            rootNow === '/' &&
            mvBack.err === '' &&
            (await ownerOfDir(mvB)) === qoDir,
          mvToRoot.err + mvBack.err
        );
        check(
          'tab: mv completes names of directories and ids',
          (await tab('mv MvBa')) === 'mv MvBare' && (await tabOptions('mv MvA')).length === 0
        );
        check(
          'mv: appears in help and has its own help',
          (await run('help')).out.includes('mv ') && (await run('help mv')).out.includes('mv French Languages')
        );
        /** mkdir needs no icon; edit sets it, and renames the directory itself, by title or id */
        const bareRow = (await db.directory.get(mvBare as any)) as any;
        check(
          'mkdir: a directory is made without an icon and without sides',
          bareRow.icon === '' && bareRow.fields.length === 0,
          JSON.stringify(bareRow)
        );
        const lsBare = await run('ls d');
        check(
          'ls: a directory without an icon shows a dash in the icon column, not an empty gap before the name',
          new RegExp(`${mvBare}\\s+-\\s+MvBare\\s`).test(lsBare.out),
          lsBare.out
        );
        const setIcon = await run('edit MvBare icon:🌎');
        check(
          'edit dir: icon: sets the icon of a directory named by its title',
          setIcon.err === '' &&
            ((await db.directory.get(mvBare as any)) as any).icon === '🌎' &&
            setIcon.out.includes('icon: `` -> `🌎`'),
          setIcon.out + setIcon.err
        );
        await run(`edit ${mvBare} icon:🇫🇷`);
        check(
          'edit dir: the directory can be named by its id too',
          ((await db.directory.get(mvBare as any)) as any).icon === '🇫🇷'
        );
        const renameMeta = await run('edit MvBare name:`Bare Deck` icon: 1:Q 2:A');
        const renamed = (await db.directory.get(mvBare as any)) as any;
        check(
          'edit dir: name:, icon: and sides together, the id stays, an empty icon takes it away',
          renameMeta.err === '' &&
            renamed.title === 'Bare Deck' &&
            renamed.icon === '' &&
            renamed.fields.join() === 'Q,A' &&
            (await dirIn(qoDir, 'Bare Deck')) === mvBare &&
            (await dirIn(qoDir, 'MvBare')) === '',
          renameMeta.out + renameMeta.err
        );
        const clashName = await run('edit `Bare Deck` name:MvB');
        const badName = await run('edit `Bare Deck` name:a/b');
        const emptyName = await run('edit `Bare Deck` name:');
        const iconTwice = await run('edit `Bare Deck` icon:a icon:b');
        const onCard = await run(`edit ${mvCard.id} icon:x`);
        check(
          'edit dir: a taken title, a / in it, an empty name, a key twice and icon: on a card are errors, nothing changes',
          clashName.err.includes('already exists') &&
            badName.err.includes('not allowed') &&
            emptyName.err.includes('empty') &&
            iconTwice.err.includes('twice') &&
            onCard.err.includes('N:value') &&
            ((await db.directory.get(mvBare as any)) as any).title === 'Bare Deck' &&
            ((await db.directory.get(mvBare as any)) as any).icon === '',
          clashName.err + badName.err + emptyName.err + iconTwice.err + onCard.err
        );
        const sameName = await run('edit `Bare Deck` name:`Bare Deck`');
        check(
          'edit dir: the same title is not a clash with itself',
          sameName.err === '' && sameName.out.includes('nothing differs'),
          sameName.out + sameName.err
        );
        check(
          'tab: edit completes the title of a directory',
          (await tab('edit Bare')) === 'edit `Bare Deck`'
        );

        /** rmdir by title, by id, with inner counts; a title wins over an id, as in cd and mv */
        await run('mkdir RmA Q A');
        await run('mkdir RmB Q A');
        await run('cd RmA');
        await run('mkdir RmInner Q A');
        await run('touch one two');
        await run('cd ..');
        const rmA = await dirIn(qoDir, 'RmA');
        const rmB = await dirIn(qoDir, 'RmB');
        check(
          'tab: rmdir completes the title of a directory',
          (await tab('rmdir RmA')) === 'rmdir RmA' && (await tabOptions('rmdir Rm')).length === 2
        );
        const rmByTitle = await run('rmdir RmA');
        check(
          'rmdir: by title removes the directory with what is inside and says so',
          rmByTitle.err === '' &&
            rmByTitle.out === 'Removed directory RmA with 1 inner directory and 1 card' &&
            (await db.directory.get(rmA as any)) === undefined &&
            (await db.card.where('owner').equals(rmA).count()) === 0,
          rmByTitle.out + rmByTitle.err
        );
        const rmById = await run(`rmdir ${rmB}`);
        check(
          'rmdir: by id still works',
          rmById.err === '' && (await db.directory.get(rmB as any)) === undefined,
          rmById.out + rmById.err
        );
        const rmNone = await run('rmdir NoSuchDir');
        const rmTwo = await run('rmdir Bare Deck');
        const rmEmpty = await run('rmdir');
        check(
          'rmdir: an unknown title, two words and no word are errors, nothing is removed',
          rmNone.err.includes('There is no directory "NoSuchDir"') &&
            rmTwo.err.includes('Usage: rmdir') &&
            rmEmpty.err.includes('Usage: rmdir') &&
            (await dirIn(qoDir, 'Bare Deck')) === mvBare,
          rmNone.err + rmTwo.err + rmEmpty.err
        );
        await run('mkdir `Rm Space` Q A');
        check(
          'rmdir: a title with spaces in backticks',
          (await run('rmdir `Rm Space`')).err === '' && (await dirIn(qoDir, 'Rm Space')) === ''
        );

        /** mkdir [icon] <title> [sides...]: the first word is the icon only when it is exactly one emoji */
        const mkIcon = await run('mkdir 🇩🇪 MkGerman Original Translation');
        const mkNone = await run('mkdir MkSpanish Original Translation');
        const mkBare = await run('mkdir MkBare');
        const mkRow = async (title: string) =>
          (await db.directory.toArray()).find((dir) => dir.title === title && dir.owner === qoDir);
        const mkDe = await mkRow('MkGerman');
        const mkEs = await mkRow('MkSpanish');
        const mkBr = await mkRow('MkBare');
        check(
          'mkdir 🇩🇪 German Original Translation: the emoji is the icon, the title and the sides follow',
          mkIcon.err === '' &&
            mkDe?.icon === '🇩🇪' &&
            mkDe.fields.join('|') === 'Original|Translation' &&
            (await run('ls d')).out.split('\n').some((line) => /🇩🇪\s+MkGerman\s+Original, Translation/.test(line)),
          mkIcon.err + JSON.stringify(mkDe)
        );
        check(
          'mkdir German Original Translation: no icon; mkdir German: no icon and no sides',
          mkNone.err === '' &&
            mkEs?.icon === '' &&
            mkEs.fields.join('|') === 'Original|Translation' &&
            mkBare.err === '' &&
            mkBr?.icon === '' &&
            mkBr.fields.length === 0,
          JSON.stringify([mkEs, mkBr])
        );
        const mkBad = [
          await run('mkdir X Original'),
          await run('mkdir 🌎'),
          await run('mkdir 🌎 Y Original'),
          await run('mkdir Hello! Q A'),
          await run('mkdir a/b Q A'),
          await run('mkdir 🌎🌎 Zz Q A'),
          await run('mkdir MkBare Q A'),
          await run('mkdir'),
        ];
        check(
          'mkdir: a one-character title, a bare icon, special characters, / and a clash are errors that say why',
          mkBad[0].err.includes('2 characters') &&
            mkBad[1].err.includes('Usage: mkdir') &&
            mkBad[2].err.includes('2 characters') &&
            mkBad[3].err.includes('only letters') &&
            mkBad[4].err.includes('/') &&
            mkBad[5].err.includes('only letters') &&
            mkBad[6].err.includes('already exists') &&
            mkBad[7].err.includes('Usage: mkdir') &&
            (await mkRow('X')) === undefined &&
            (await mkRow('Y')) === undefined,
          mkBad.map((out) => out.err).join(' | ')
        );
        check(
          'mkdir: help names the icon and the rules of a title',
          (await run('help mkdir')).out.includes('mkdir 🇩🇪 German Original Translation') &&
            (await run('help mkdir')).out.includes('at least 2') === false &&
            (await run('help mkdir')).out.includes('one character'),
          (await run('help mkdir')).out
        );
        await run('rmdir MkGerman');
        await run('rmdir MkSpanish');
        await run('rmdir MkBare');

        /** ls shows the icon of a directory in a column of its own; a directory without one shows - */
        await run('mkdir IcoPlain Q A');
        await run('mkdir IcoWorld Q A');
        await run('edit IcoWorld icon:🌎');
        const icoLs = (await run('ls d')).out;
        const icoRow = (title: string) => icoLs.split('\n').find((line) => line.includes(title)) ?? '';
        check(
          'ls: the icon of a directory is a column of its own, - when it has none',
          /^id\s+icon\s+name\s+sides/m.test(icoLs) &&
            /^\S+\s+🌎\s+IcoWorld\s/.test(icoRow('IcoWorld')) &&
            /^\S+\s+-\s+IcoPlain\s/.test(icoRow('IcoPlain')) &&
            (await run('ls d full')).out.includes('🌎') &&
            (await run('ls')).out.includes('🌎'),
          icoLs
        );
        await run('rmdir IcoPlain');
        await run('rmdir IcoWorld');

        /** Tab through the shell: a card where a card is taken, a directory where a directory is */
        await run('mkdir TabA Q A');
        await run('mkdir TabB Q A');
        await run('cd TabA');
        await run('touch tabcard one');
        await run('cd ..');
        const tabA = await dirIn(qoDir, 'TabA');
        const tabCardId = (await db.card.where('owner').equals(tabA).first())?.id as string;
        const tabHere = (await this.core.cardIds(qoDir))[0] as string | undefined;
        check(
          'tab: cd, rmdir, rm -rf, mv (second word), ask, stats and null complete a directory by title',
          (await tab('cd TabA')) === 'cd TabA' &&
            (await tabOptions('cd Tab')).length === 2 &&
            (await tab('rmdir TabA')) === 'rmdir TabA' &&
            (await tab('rm -rf TabA')) === 'rm -rf TabA' &&
            (await tab('mv tabcard TabA')) === 'mv tabcard TabA' &&
            (await tab('ask TabA')) === 'ask TabA' &&
            (await tab('stats TabA')) === 'stats TabA' &&
            (await tab('stats -c TabA')) === 'stats -c TabA' &&
            (await tab('null TabA')) === 'null TabA' &&
            (await tab('find --context:TabA')) === 'find --context:TabA',
          `${await tab('mv tabcard TabA')} | ${await tab('stats -c TabA')} | ${await tab('find --context:TabA')}`
        );
        check(
          'tab: a directory is not offered where a card is taken, and a card not where a directory is',
          (await tabOptions('rm Tab')).length === 0 &&
            (await tabOptions('rmdir ' + (tabHere ?? 'zzzz'))).length === 0 &&
            (await tabOptions(`cd ${tabCardId ?? 'zzzz'}`.slice(0, 5))).every((option) => option !== tabCardId) &&
            (await tab('mv TabB TabA')) === 'mv TabB TabA' &&
            (await tabOptions('stats -')).includes('--calendar') &&
            (await tab('stats --ca')) === 'stats --calendar',
          `${await tabOptions('stats -')}`
        );
        await run('rmdir TabA');
        await run('rmdir TabB');

        /** rm -rf is rmdir: the same parsing, the same removal, the same message and errors */
        await run('mkdir RfA Q A');
        await run('mkdir RfB Q A');
        await run('mkdir RfC Q A');
        await run('cd RfA');
        await run('mkdir RfInner Q A');
        await run('touch one two');
        await run('cd ..');
        const rfA = await dirIn(qoDir, 'RfA');
        const rfB = await dirIn(qoDir, 'RfB');
        const rfC = await dirIn(qoDir, 'RfC');
        const rfCard = (await db.card.where('owner').equals(rfA).first()) as Card;
        const rfCardId = rfCard.id;
        /** the same line through rmdir and rm -rf gives the same text; the card is not hit by the flag */
        const rfWrong = await run(`rm -rf ${rfCardId}`);
        check(
          'rm -rf: the id of a card is not a directory, the card stays, the error is the one of rmdir',
          rfWrong.err === (await run(`rmdir ${rfCardId}`)).err &&
            rfWrong.err.includes(`There is no directory "${rfCardId}"`) &&
            (await db.card.get(rfCardId as any)) !== undefined,
          rfWrong.err
        );
        const rfTitle = await run('rm -rf RfA');
        check(
          'rm -rf <title>: removes the directory with what is inside, the message of rmdir',
          rfTitle.err === '' &&
            rfTitle.out === 'Removed directory RfA with 1 inner directory and 1 card' &&
            (await db.directory.get(rfA as any)) === undefined &&
            (await db.card.where('owner').equals(rfA).count()) === 0,
          rfTitle.out + rfTitle.err
        );
        const rfId = await run(`rm -rf ${rfB}`);
        check(
          'rm -rf <id>: removes a directory by its id',
          rfId.err === '' &&
            rfId.out === `Removed directory ${rfB} with 0 inner directories and 0 cards` &&
            (await db.directory.get(rfB as any)) === undefined,
          rfId.out + rfId.err
        );
        const rfFlags = [(await run('rm -fr RfC')), await run('rm -r NoSuchRf')];
        check(
          'rm -fr removes like -rf, -r is accepted, a missing directory is the message of rmdir',
          rfFlags[0].err === '' &&
            (await db.directory.get(rfC as any)) === undefined &&
            rfFlags[1].err === (await run('rmdir NoSuchRf')).err &&
            rfFlags[1].err.includes('There is no directory "NoSuchRf"'),
          rfFlags[0].out + rfFlags[1].err
        );
        await run('mkdir RfKeep Q A');
        await run('cd RfKeep');
        await run('touch keep card');
        const rfKeepId = await dirIn(qoDir, 'RfKeep');
        const rfKeepCard = (await db.card.where('owner').equals(rfKeepId).first()) as Card;
        await run('cd ..');
        const rfBad = [
          await run('rm -rf'),
          await run('rm -rf RfKeep extra'),
          await run('rm -x RfKeep'),
          await run('rm -rfx RfKeep'),
        ];
        check(
          'rm -rf: no argument, two arguments and an unknown flag are errors, nothing is removed',
          rfBad[0].err.includes('Usage: rm -rf') &&
            rfBad[1].err.includes('Usage: rm -rf') &&
            rfBad[2].err.includes('Unknown option') &&
            rfBad[3].err.includes('Unknown option') &&
            (await db.directory.get(rfKeepId as any)) !== undefined &&
            (await db.card.get(rfKeepCard.id as any)) !== undefined,
          rfBad.map((out) => out.err).join(' | ')
        );
        const rfPlain = await run(`rm ${rfKeepCard.id}`);
        check(
          'rm <card id> without a flag works as before; a directory id without a flag still points to rmdir and rm -rf',
          rfPlain.out === `Removed card ${rfKeepCard.id}` &&
            (await db.card.get(rfKeepCard.id as any)) === undefined &&
            (await run(`rm ${rfKeepId}`)).err.includes('rm -rf') &&
            (await db.directory.get(rfKeepId as any)) !== undefined,
          rfPlain.out + rfPlain.err
        );
        /** standing inside the directory that goes: the session steps out, as with rmdir */
        await run('mkdir RfHere Q A');
        const rfHereId = await dirIn(qoDir, 'RfHere');
        await run('cd RfHere');
        const rfHere = await run(`rm -rf ${rfHereId}`);
        const rfPwd = (await run('pwd')).out;
        check(
          'rm -rf: removing the directory we stand in steps the session out (revalidate), as rmdir does',
          rfHere.err === '' &&
            rfHere.out === `Removed directory ${rfHereId} with 0 inner directories and 0 cards` &&
            (await db.directory.get(rfHereId as any)) === undefined &&
            !rfPwd.includes('RfHere'),
          rfHere.out + rfHere.err + rfPwd
        );
        /** Tab: rm completes cards, rm -rf completes directories (titles and ids) */
        await run('mkdir RfTab Q A');
        const rfTabId = await dirIn(qoDir, 'RfTab');
        check(
          'tab: rm -rf completes the title and the id of a directory, rmdir the same, rm a card',
          (await tab('rm -rf RfT')) === 'rm -rf RfTab' &&
            (await tab(`rm -rf ${rfTabId.slice(0, 2)}`)) === `rm -rf ${rfTabId}` &&
            (await tab('rm -fr RfT')) === 'rm -fr RfTab' &&
            (await tab('rm -r RfT')) === 'rm -r RfTab' &&
            (await tab('rm -rf RfT extra')) === 'rm -rf RfT extra' &&
            (await tabOptions('rm -')).length === 3,
          `${await tab('rm -rf RfT')} / ${await tab('rm -')}`
        );
        await run('rm -rf RfTab');
        check(
          'rm: help says it removes a directory with -rf, rmdir help names rm -rf',
          (await run('help rm')).out.includes('rm -rf <title or id>') &&
            (await run('help rmdir')).out.includes('rm -rf'),
          (await run('help rm')).out
        );





        /**
         * cd NAME from anywhere: the only directory with that title in the whole tree, else an error that lists them.
         * The directories lie inside the test directory, so removeDir(qoDir) cleans them
         */
        const qoPath = await this.core.pathOf(qoDir);
        await run('mkdir CdOuter Q A');
        await run('mkdir CdOther Q A');
        await run('cd CdOuter');
        await run('mkdir CdDeepOnly Q A');
        await run('mkdir CdTwin Q A');
        await run('cd CdDeepOnly');
        await run('touch deepq deepa');
        const cdDeepId = this.terminal.getCDI();
        const cdDeepPath = await this.core.pathOf(cdDeepId);
        const cdDeepCard = (await db.card.where('owner').equals(cdDeepId).first()) as Card;
        await run(`cd \`${qoPath}/CdOther\``);
        await run('mkdir CdTwin Q A');
        await run('cd /');
        const cdFar = await run('cd CdDeepOnly');
        const cdFarPwd = (await run('pwd')).out;
        await run('cd /');
        const cdFarId = await run(`cd ${cdDeepId}`);
        const cdFarIdPwd = (await run('pwd')).out;
        await run('cd /');
        const cdTwin = await run('cd CdTwin');
        const cdTwinPwd = (await run('pwd')).out;
        const cdAbs = await run('cd /CdDeepOnly');
        const cdPath = await run(`cd \`${qoPath}\``);
        const cdRelative = await run('cd CdOuter/CdDeepOnly');
        const cdRelativePwd = (await run('pwd')).out;
        await run(`cd \`${qoPath}/CdOuter\``);
        const cdLocal = await run('cd CdTwin');
        const cdLocalPwd = (await run('pwd')).out;
        await run('cd /');
        const cdNone = await run('cd CdNoSuchAnywhere');
        const cdTail = await run('cd CdOuter/CdNoSuchBelow');
        check(
          'cd NAME: from anywhere to the only directory with that title (or id); two with the same title are an error that lists both; a name in the current directory wins; an absolute path and the names after the first are not searched for',
          cdFar.err === '' &&
            cdFarPwd === cdDeepPath &&
            cdFarId.err === '' &&
            cdFarIdPwd === cdDeepPath &&
            cdTwin.err.includes('Several directories are named "CdTwin"') &&
            cdTwin.err.includes(`${qoPath}/CdOther/CdTwin`) &&
            cdTwin.err.includes(`${qoPath}/CdOuter/CdTwin`) &&
            cdTwinPwd === '/' &&
            cdAbs.err.includes('does not exist') &&
            cdPath.err === '' &&
            cdRelative.err === '' &&
            cdRelativePwd === cdDeepPath &&
            cdLocal.err === '' &&
            cdLocalPwd === `${qoPath}/CdOuter/CdTwin` &&
            cdNone.err.includes('does not exist') &&
            cdTail.err.includes('does not exist: CdNoSuchBelow'),
          [cdFar.err, cdFarPwd, cdFarIdPwd, cdTwin.err, cdAbs.err, cdRelativePwd, cdLocalPwd, cdNone.err, cdTail.err].join(' | ')
        );
        /** rm <card id> from any directory, not only from the one the card lies in */
        await run(`cd \`${qoPath}/CdOther\``);
        const rmFar = await run(`rm ${cdDeepCard.id}`);
        check(
          'rm <card id>: removes the card from any directory, also one far from where you stand',
          rmFar.err === '' &&
            rmFar.out === `Removed card ${cdDeepCard.id}` &&
            (await db.card.get(cdDeepCard.id as any)) === undefined &&
            (await run(`rm ${cdDeepCard.id}`)).err.includes('There is no card with the id'),
          rmFar.out + rmFar.err
        );
        await run(`cd \`${qoPath}\``);
        await run('cd ..');
        await this.core.removeDir(qoDir);

        await run('cd ../..');
        check('terminal: cd ../.. goes up two levels', (await run('pwd')).out === '/');
        await run(`cd \`/${TEST_TITLE}/Sub Dir\``);
        check(
          'terminal: cd by absolute path',
          (await run('pwd')).out === `/${TEST_TITLE}/Sub Dir`
        );
        await run('cd /');
        await run(`cd ${TEST_TITLE}/Sub\\ Dir`);
        check(
          'terminal: cd by relative path with several parts',
          (await run('pwd')).out === `/${TEST_TITLE}/Sub Dir`
        );

        /** cd by id too, and the title wins when a directory is titled like another one's id */
        await run(`cd /${TEST_TITLE}`);
        const subDirId =
          (await this.core.lsdir(root4, 0)).find((dir) => dir.title === 'Sub Dir')?.id ?? '';
        await run(`cd ${subDirId}`);
        const byId = (await run('pwd')).out === `/${TEST_TITLE}/Sub Dir`;
        /** back in /__test__ first: mkdir creates in the current directory, which is now Sub Dir */
        await run(`cd /${TEST_TITLE}`);
        await run(`mkdir ${subDirId} Q A`);
        await run(`cd ${subDirId}`);
        const titleWins = (await run('pwd')).out === `/${TEST_TITLE}/${subDirId}`;
        await run(`cd /${TEST_TITLE}`);
        const lookalike = (await this.core.lsdir(root4, 0)).find((dir) => dir.title === subDirId);
        if (lookalike) await this.core.removeDir(lookalike.id);
        check(
          'terminal: cd takes the id of a directory as well as its title, the title wins',
          subDirId !== '' && byId && titleWins,
          `by id: ${byId}, title wins: ${titleWins}`
        );
        await run(`cd \`/${TEST_TITLE}/Sub Dir\``);

        /** a bare cd goes to the root, from anywhere */
        await run(`cd \`/${TEST_TITLE}/Sub Dir\``);
        const bare = await run('cd');
        check(
          'terminal: a bare cd goes to the root (no home directory), without an error',
          bare.err === '' && (await run('pwd')).out === '/',
          bare.err
        );
        await run(`cd \`/${TEST_TITLE}/Sub Dir\``);

        const lost = await run('cd nowhere');
        check(
          'terminal: cd into a missing directory is an error and stays in place',
          lost.err.includes('does not exist') && (await run('pwd')).out === `/${TEST_TITLE}/Sub Dir`,
          lost.err
        );
        check(
          'terminal: unknown command is an error',
          (await run('frobnicate')).err.includes('not found')
        );
        check('terminal: unclosed quote is an error', (await run('touch `a')).err.includes('quote'));

        await run('cd /');
        const rootTouch = await run('touch x y');
        check(
          'terminal: touch in root says why it refused',
          rootTouch.err.includes('root'),
          rootTouch.err
        );

        /**
         * ask: the repetition mode. Card 'dog' (question only) and 'chien': the side to type is
         * always the second, so the answers of a test are known
         */
        await run(`cd /${TEST_TITLE}`);
        await run(`mkdir AskDir Q A`);
        const askDir = await dirIn(root4, 'AskDir');
        const noCards = await run('ask AskDir');
        await this.core.touch(['dog', 'chien'], askDir, [0]);
        const askCard = (await db.card.where('owner').equals(askDir).first()) as Card;
        const cardNow = async () => (await db.card.get(askCard.id as any)) as Card;
        const rest = (card: Card) => card.next - card.prev;
        const about = (value: number, expected: number) => Math.abs(value - expected) < 5000;
        const MIN = 60_000;
        const due = async (restMs: number) =>
          this.core.reschedule(askCard.id, { prev: Date.now() - restMs, next: Date.now() });
        const ask = (answers: string[]) => shell.capture('ask AskDir', answers);

        check(
          'ask: an empty directory says there are no cards; the new card has its birth (born), read only',
          noCards.out.includes('There are no cards here') &&
            typeof askCard.spec.born === 'number' &&
            askCard.spec.born === askCard.prev,
          noCards.out
        );
        const beforeWrong = await cardNow();
        const wrong = await ask(['chiem', 'nope']);
        const afterWrong = await cardNow();
        check(
          'ask: a wrong answer says how much of the right one matches, hides it, and changes nothing',
          wrong.out.includes('wrong 80% of the right answer') &&
            !wrong.out.includes('chien') &&
            wrong.out.includes('2 wrong') &&
            afterWrong.next === beforeWrong.next &&
            afterWrong.prev === beforeWrong.prev,
          wrong.out
        );
        await this.core.reschedule(askCard.id, { prev: Date.now(), next: Date.now() + 60 * MIN });
        const notDue = await ask([]);
        check(
          'ask: a card that is not due is not asked, and when the next one comes is told',
          notDue.out.includes('Nothing to repeat now') && !notDue.out.includes('[Q]'),
          notDue.out
        );
        await due(60 * MIN);
        const right = await ask([' CHIEN ']);
        const afterRight = await cardNow();
        check(
          'ask: a right answer (any case, spaces around) doubles the rest: 1 h become 2 h',
          right.out.includes('success') && about(rest(afterRight), 120 * MIN) && right.out.includes('1 right'),
          right.out
        );
        /** a card that stood 16 minutes with no rest planned: the answer gives 2 * 16 */
        await this.core.reschedule(askCard.id, {
          prev: Date.now() - 16 * MIN,
          next: Date.now() - 16 * MIN,
        });
        await ask(['chien']);
        check(
          'ask: a right answer grows from the time the card really stood: 16 minutes become 32',
          Math.abs(rest(await cardNow()) - 32 * MIN) < 5000,
          String(rest(await cardNow()) / MIN)
        );
        /**
         * the planned rest (next - prev) is 60 minutes, but the card stood 91: the age chip says 91,
         * and the next rest is twice that, 182, not twice the planned one
         */
        await this.core.reschedule(askCard.id, {
          prev: Date.now() - 91 * MIN,
          next: Date.now() - 31 * MIN,
        });
        const chipAge = await ask(['/exit']);
        await ask(['chien']);
        check(
          'ask: the next rest is twice the age of the card (now - prev), not twice its planned interval',
          chipAge.out.includes('01:31') && about(rest(await cardNow()), 182 * MIN),
          `${chipAge.out} / ${rest(await cardNow()) / MIN}`
        );
        /** the story: added, 10 minutes, a right answer = 20 minutes; a whole day later = 48 hours */
        await this.core.reschedule(askCard.id, { prev: Date.now() - 10 * MIN, next: Date.now() - 10 * MIN });
        await ask(['chien']);
        const afterTen = rest(await cardNow());
        const DAY_MS = 24 * 60 * MIN;
        await this.core.reschedule(askCard.id, {
          prev: Date.now() - DAY_MS,
          next: Date.now() - DAY_MS + 20 * MIN,
        });
        await ask(['chien']);
        const afterDay = rest(await cardNow());
        check(
          'ask: 10 minutes -> a rest of 20 minutes; a whole day later -> 48 hours, not 40 minutes',
          about(afterTen, 20 * MIN) && about(afterDay, 2 * DAY_MS),
          `${afterTen / MIN} min, ${afterDay / MIN} min`
        );
        await due(60 * MIN);
        const helped = await ask(['/tip', 'chien']);
        check(
          'ask: /tip hides the letters, and a right answer after it grows the rest slower (1 h, 1.5 h)',
          helped.out.includes('Tip: c____') && about(rest(await cardNow()), 90 * MIN),
          helped.out
        );
        await due(60 * MIN);
        await ask(['/postpone 30m']);
        const put = await cardNow();
        check(
          'ask: /postpone moves only next: the rest grows by the time, prev stays',
          put.next - Date.now() > 29 * MIN && put.next - Date.now() <= 30 * MIN && about(rest(put), 90 * MIN),
          `${put.next - Date.now()} ${rest(put)}`
        );
        await due(60 * MIN);
        await ask(['/nullify']);
        const nulled = await cardNow();
        await due(3 * 60 * MIN);
        await ask(['/same']);
        const sameAgain = await cardNow();
        check(
          'ask: /nullify makes the card new, /same is a right answer with the growth of 1',
          nulled.next === nulled.prev &&
            about(rest(sameAgain), 180 * MIN) &&
            sameAgain.prev > Date.now() - MIN,
          `${rest(nulled)} ${rest(sameAgain)}`
        );
        /**
         * /forgot: the same fail as /nullify, and the right answer is shown whole. /nullify stays quiet
         */
        await due(60 * MIN);
        const forgotFails = (await cardNow()).spec.fails ?? 0;
        const forgotLog = await db.review.where('card').equals(askCard.id).count();
        const forgot = await ask(['/forgot']);
        const forgotCard = await cardNow();
        const forgotLines = await db.review.where('card').equals(askCard.id).toArray();
        await due(60 * MIN);
        const quiet = await ask(['/nullify']);
        check(
          'ask: /forgot is a fail (due at once, fails + 1, one line of the log) and shows the right answer; /nullify shows no answer',
          forgot.err === '' &&
            forgot.out.includes('Started over') &&
            forgot.out.includes('Answer: chien') &&
            forgotCard.next === forgotCard.prev &&
            (forgotCard.spec.fails ?? 0) === forgotFails + 1 &&
            forgotLines.length === forgotLog + 1 &&
            forgotLines.at(-1)?.kind === 'fail' &&
            !quiet.out.includes('Answer:'),
          forgot.out + forgot.err + quiet.out
        );
        /**
         * After /forgot the card stays: the gray hint is the whole right answer, it must be typed back (matches, as in
         * ask). A wrong line stays on the same card; a retype writes no second line and leaves the schedule as /forgot
         * made it; /exit leaves with the fail kept
         */
        const retypeAnswer = forgotCard.contents[1];
        const retypeBase = async () => ({
          log: await db.review.where('card').equals(askCard.id).count(),
          card: await cardNow(),
        });
        await due(60 * MIN);
        const retypeFrom = await retypeBase();
        const retypeRight = await ask(['/forgot', 'definitely wrong', retypeAnswer.toUpperCase()]);
        const retypeAfter = await retypeBase();
        const retypeShown = retypeRight.out.split('\n').filter((line) => line.includes(`[type: ${retypeAnswer}]`)).length;
        check(
          'ask: after /forgot the card stays with the whole answer as the gray hint; a wrong retype keeps it, the right one (matches) closes it with one fail only',
          retypeRight.err === '' &&
            retypeShown === 2 &&
            retypeRight.out.split('\n').filter((line) => line.startsWith('Answer: ')).length === 1 &&
            retypeAfter.log === retypeFrom.log + 1 &&
            retypeAfter.card.next === retypeAfter.card.prev &&
            (retypeAfter.card.spec.fails ?? 0) === (retypeFrom.card.spec.fails ?? 0) + 1,
          retypeRight.out + ` ${retypeFrom.log} ${retypeAfter.log}`
        );
        await due(60 * MIN);
        const retypeSame = await retypeBase();
        const retypeBlocked = await ask(['/forgot', '/same', '/postpone', '/nullify', retypeAnswer, 'done']);
        const retypeBlockedAfter = await retypeBase();
        check(
          'ask: while the answer is being retyped /same, /postpone and /nullify are refused, nothing more is logged and the schedule stays',
          retypeBlocked.err.split('Type the answer shown in gray').length === 4 &&
            retypeBlockedAfter.log === retypeSame.log + 1 &&
            retypeBlockedAfter.card.next === retypeBlockedAfter.card.prev &&
            (retypeBlockedAfter.card.spec.fails ?? 0) === (retypeSame.card.spec.fails ?? 0) + 1,
          retypeBlocked.out + retypeBlocked.err
        );
        await due(60 * MIN);
        const retypeExit = await retypeBase();
        const retypeLeft = await ask(['/forgot', 'wrong', '/exit']);
        const retypeLeftAfter = await retypeBase();
        check(
          'ask: /exit while retyping leaves the mode, the fail stays, nothing more is logged',
          retypeLeft.err === '' &&
            retypeLeft.out.includes('moved') &&
            retypeLeftAfter.log === retypeExit.log + 1 &&
            (retypeLeftAfter.card.spec.fails ?? 0) === (retypeExit.card.spec.fails ?? 0) + 1,
          retypeLeft.out + retypeLeft.err
        );
        /**
         * POINTS JOURNAL: every line of the review log has a uid and the signed delta of the rest (intervalAfter - intervalBefore);
         * the chips show it, stats sums it, edit next: and null write `manual` lines
         */
        const pjDay = 24 * 60 * MIN;
        const pjLines = async () => (await db.review.where('card').equals(askCard.id).sortBy('id')) as any[];
        const pjLast = async () => (await pjLines()).at(-1);
        await due(2 * pjDay);
        const pjRight = await ask(['chien']);
        const pjR = await pjLast();
        check(
          'points: a right answer after a rest of 2 days makes it 4: delta +2 days, the green chip +02:00:00',
          pjR?.kind === 'right' && about(pjR.delta, 2 * pjDay) && pjRight.out.includes('+02:00:00'),
          `${JSON.stringify(pjR)} ${pjRight.out}`
        );
        await due(2 * pjDay);
        const pjTip = await ask(['/tip', 'chien']);
        check(
          'points: a right answer after a tip earns less (growth 1.5): delta +1 day',
          about((await pjLast())?.delta, pjDay) && pjTip.out.includes('+01:00:00'),
          pjTip.out
        );
        await this.core.reschedule(askCard.id, { prev: Date.now() - 20 * pjDay, next: Date.now() - 10 * pjDay });
        const pjSame = await ask(['/same']);
        const pjS = await pjLast();
        check(
          'points: /same gives the rest the age of the card (20 days): a rest of 10 days becomes 20, delta +10 days',
          pjS?.kind === 'same' && about(pjS.delta, 10 * pjDay) && pjSame.out.includes('+10:00:00'),
          `${JSON.stringify(pjS)} ${pjSame.out}`
        );
        await due(30 * pjDay);
        const pjNull = await ask(['/nullify']);
        const pjN = await pjLast();
        check(
          'points: /nullify loses the whole rest: a rest of 30 days is delta -30 days, the red chip -30:00:00',
          pjN?.kind === 'fail' && about(pjN.delta, -30 * pjDay) && pjNull.out.includes('-30:00:00'),
          `${JSON.stringify(pjN)} ${pjNull.out}`
        );
        await due(30 * pjDay);
        const pjForgotBefore = (await pjLines()).length;
        const pjForgot = await ask(['/forgot', 'chien']);
        const pjF = await pjLines();
        check(
          'points: /forgot is the same loss, once: the retype writes no second line',
          about(pjF.at(-1).delta, -30 * pjDay) &&
            pjF.at(-1).kind === 'fail' &&
            pjF.length === pjForgotBefore + 1 &&
            pjForgot.out.includes('-30:00:00'),
          pjForgot.out
        );
        await due(60 * MIN);
        await ask(['nope', '/postpone 10m']);
        const pjTwo = (await pjLines()).slice(-2);
        check(
          'points: a wrong answer and /postpone have delta 0 (postpone does not count as an income)',
          pjTwo[0].kind === 'wrong' && pjTwo[1].kind === 'postpone' && pjTwo.every((line) => line.delta === 0),
          JSON.stringify(pjTwo)
        );
        await due(60 * MIN);
        const pjEdit = await run(`edit ${askCard.id} next:+10d`);
        const pjE = await pjLast();
        check(
          'points: edit next: is a manual line with the signed change of the rest (+10 days)',
          pjEdit.err === '' && pjE?.kind === 'manual' && about(pjE.delta, 10 * pjDay),
          `${pjEdit.err} ${JSON.stringify(pjE)}`
        );
        const pjBeforeNull = rest(await cardNow());
        const pjNulled = await run(`null ${askCard.id}`);
        const pjM = await pjLast();
        check(
          'points: null <card> is a manual line that loses the whole rest',
          pjNulled.err === '' && pjM?.kind === 'manual' && about(pjM.delta, -pjBeforeNull),
          `${pjNulled.err} ${JSON.stringify(pjM)}`
        );
        await this.core.reschedule(askCard.id, { prev: Date.now() - 60 * MIN, next: Date.now() + pjDay });
        const pjShape = await cardNow();
        await this.core.record(askCard.id, 'audit', { prev: pjShape.prev, next: pjShape.next }, { kind: 'right' });
        check(
          'points: a right answer of ask -r changes no schedule: delta 0',
          (await pjLast())?.kind === 'right' && (await pjLast())?.delta === 0
        );
        const pjAll = await pjLines();
        check(
          'points: every line has its own uid (the unix ms of the event, -2, -3 on a tie) and a numeric delta',
          pjAll.length > 5 &&
            pjAll.every((line) => typeof line.uid === 'string' && /^\d+(-\d+)?$/.test(line.uid) && typeof line.delta === 'number') &&
            new Set(pjAll.map((line) => line.uid)).size === pjAll.length,
          JSON.stringify(pjAll.slice(-2))
        );
        const pjStats = (await run('stats AskDir')).out;
        check(
          'stats: income, expense and net columns, and the balance line = the total rest of the cards',
          /^period\s+right\s+wrong\s+fail\s+accuracy\s+postponed\s+tip\s+income\s+expense\s+net$/m.test(pjStats) &&
            /^balance: \d+:\d\d:\d\d /m.test(pjStats) &&
            /^all\s.*\+\d+:\d\d:\d\d\s+-\d+:\d\d:\d\d\s+[+-]\d+:\d\d:\d\d$/m.test(pjStats),
          pjStats
        );

        /**
         * JOURNAL FILES: export --log-only / --range, import of a journal with dedupe by uid, clearlog. The lines of this test are
         * made in the far future, so that no real line of the user's log can be inside their window
         */
        const jxFrom = Date.now() + 1000 * pjDay;
        const jxWindow = { from: jxFrom, to: Infinity };
        const jxHead = ['memos', '6', 'journal', '2026-12-26T00:00:00.000Z'];
        const jxLine = (n: number, card = askCard.id, extra: string[] = ['right', '5', '0', '7']) => [
          'review',
          `jx-${n}`,
          card,
          String(jxFrom + n),
          ...extra,
        ];
        const jxFile = toCsv([jxHead, ['reviews'], jxLine(1), jxLine(2), jxLine(3, 'zzzz')]);
        const jxSpec = JSON.stringify((await cardNow()).spec);
        const jxDry = await this.exchange.importCsv(jxFile, true);
        check(
          'import journal: --dry-run counts the lines and writes none',
          jxDry.logOnly && jxDry.reviewsAdded === 2 && (await this.core.reviewCount(jxWindow)) === 0,
          JSON.stringify(jxDry)
        );
        const jxIn = await this.exchange.importCsv(jxFile);
        check(
          'import journal: a log-only file attaches the lines to the cards by id, a line of a missing card is skipped and counted',
          jxIn.logOnly &&
            jxIn.reviewsAdded === 2 &&
            jxIn.reviewsSkipped === 1 &&
            jxIn.reviewsDuplicate === 0 &&
            jxIn.cardsAdded === 0 &&
            jxIn.dirsCreated === 0 &&
            (await this.core.reviewCount(jxWindow)) === 2 &&
            (await db.review.where('uid').equals('jx-1').first())?.delta === 7,
          JSON.stringify(jxIn)
        );
        const jxAgain = await this.exchange.importCsv(jxFile);
        check(
          'import journal: the same file twice adds nothing, the repeated lines are counted as duplicates',
          jxAgain.reviewsAdded === 0 && jxAgain.reviewsDuplicate === 2 && (await this.core.reviewCount(jxWindow)) === 2,
          JSON.stringify(jxAgain)
        );
        const jxBadRows: [string, string[][]][] = [
          ['a bad delta', [['reviews'], jxLine(8), jxLine(9, askCard.id, ['right', '5', '0', 'x'])]],
          ['a line of version 5 in a version 6 file', [['reviews'], jxLine(8), ['review', askCard.id, String(jxFrom + 9), 'right', '5', '0']]],
          ['a bad kind', [['reviews'], jxLine(8), jxLine(9, askCard.id, ['great', '5', '0', '0'])]],
          ['a dir row in a journal of cards', [['reviews'], jxLine(8), ['dir', 'd1', 'X', '', '', '', 'Q']]],
        ];
        const jxAccepted: string[] = [];
        for (const [name, rows] of jxBadRows) {
          try {
            await this.exchange.importCsv(toCsv([jxHead, ...rows]));
            jxAccepted.push(name);
          } catch {
            /** expected */
          }
        }
        check(
          'import journal: a malformed journal refuses the whole file, its good lines are not written either',
          jxAccepted.length === 0 && (await this.core.reviewCount(jxWindow)) === 2,
          `accepted: ${jxAccepted.join(', ')}`
        );
        const jxTwice = await this.exchange.importCsv(toCsv([jxHead, ['reviews'], jxLine(8), jxLine(8)]), true);
        check(
          'import journal: a merged file that repeats a line is not refused: the second copy is a duplicate',
          jxTwice.reviewsAdded === 1 && jxTwice.reviewsDuplicate === 1 && (await this.core.reviewCount(jxWindow)) === 2,
          JSON.stringify(jxTwice)
        );
        const jxOut = await this.exchange.exportCsv({ logOnly: true, window: jxWindow });
        const jxRows = parseCsv(jxOut.text);
        check(
          'export --log-only: the memos row (version 6) and the journal, no dir and no card rows, the key of a card is its id',
          jxRows[0][0] === 'memos' &&
            jxRows[0][1] === '6' &&
            jxRows.slice(1).every((row) => row[0] === 'reviews' || row[0] === 'review') &&
            jxOut.reviews === 2 &&
            jxOut.dirs === 0 &&
            jxOut.cards === 0 &&
            jxRows.filter((row) => row[0] === 'review').every((row) => row[2] === askCard.id && row.length === 8),
          JSON.stringify(jxRows)
        );
        const jxNarrow = await this.exchange.exportCsv({ logOnly: true, window: { from: jxFrom + 2, to: Infinity } });
        const jxBoth = await this.exchange.exportCsv({ window: { from: jxFrom + 2, to: Infinity } });
        const jxNone = await this.exchange.exportCsv({ log: false, window: jxWindow });
        check(
          'export --range: the window limits the journal only (a bare export has the whole deck), --no-log has no journal',
          jxNarrow.reviews === 1 &&
            jxBoth.reviews === 1 &&
            jxBoth.cards > 0 &&
            jxNone.reviews === 0 &&
            !parseCsv(jxNone.text).some((row) => row[0] === 'reviews'),
          `${jxNarrow.reviews} ${jxBoth.reviews} ${jxNone.reviews}`
        );
        const jxEmpty = await this.exchange.exportCsv({ logOnly: true, window: { from: jxFrom + 10 * pjDay, to: Infinity } });
        check(
          'export --log-only: an empty window is a file with the memos row only, no reviews marker',
          jxEmpty.reviews === 0 && parseCsv(jxEmpty.text).length === 1,
          jxEmpty.text
        );
        const jxModes = [
          (await run('export --no-log --log-only')).err,
          (await run('export --no-log --range:30')).err,
          (await run('export --log-only --range:60:30')).err,
          (await run('export --log-only --range:0')).err,
          (await run('export --log-only --range')).err,
          (await run('export --log-only --range:1:2:3')).err,
          (await run('export --range=30')).err,
          (await run('export --log-only --log-only x')).err,
        ];
        check(
          'export: --no-log with --log-only or --range, and a bad --range, are usage errors that write nothing',
          jxModes.every((err) => err !== '') &&
            jxModes[0].includes('exclude') &&
            jxModes[1].includes('--no-log') &&
            jxModes[2].includes('Bad range'),
          jxModes.join(' | ')
        );
        /** the round trip: export the journal, clear it (the counters of the card stay), import it back */
        const jxCleared = await this.core.clearReviewLog(jxWindow);
        check(
          'clearlog: only the lines of the window go, the counters and the schedule of the card stay as they were',
          jxCleared === 2 &&
            (await this.core.reviewCount(jxWindow)) === 0 &&
            JSON.stringify((await cardNow()).spec) === jxSpec &&
            (await pjLines()).length === pjAll.length,
          `${jxCleared}`
        );
        const jxBack = await this.exchange.importCsv(jxOut.text);
        const jxBackAgain = await this.exchange.importCsv(jxOut.text);
        check(
          'journal round trip: export --log-only, clear, import restores the lines with their uid and delta; a second import adds none',
          jxBack.reviewsAdded === 2 &&
            jxBackAgain.reviewsAdded === 0 &&
            jxBackAgain.reviewsDuplicate === 2 &&
            (await db.review.where('uid').equals('jx-2').first())?.delta === 7,
          JSON.stringify([jxBack, jxBackAgain])
        );
        const jxCount = (await db.review.toArray()).length;
        const jxCancel = await shell.capture('clearlog', ['no']);
        check(
          'clearlog: anything but the word clear cancels, the log stays',
          jxCancel.out.includes('Cancelled') && (await db.review.toArray()).length === jxCount && jxCancel.out.includes('clear'),
          jxCancel.out
        );
        const jxUsage = [
          (await run('clearlog --last-month --range:30')).err,
          (await run('clearlog --range:60:30')).err,
          (await run('clearlog --range:0')).err,
          (await run('clearlog --range')).err,
          (await run('clearlog --last-month:3')).err,
          (await run('clearlog now')).err,
        ];
        check(
          'clearlog: --last-month with --range, a bad range and a stray word are usage errors, nothing is cleared',
          jxUsage.every((err) => err !== '') && jxUsage[0].includes('exclude') && (await db.review.toArray()).length === jxCount,
          jxUsage.join(' | ')
        );
        /**
         * --last-month and --range are never run for real here (they would delete lines of the user's log): the confirmation
         * says how many lines it would delete, and that number is compared with the count made here by hand, at the edges
         */
        const jxNow = Date.now();
        const jxMonth = await db.review.filter((line) => line.at < jxNow - 30 * pjDay).count();
        const jxRange = await db.review.filter((line) => line.at >= jxNow - 60 * pjDay && line.at < jxNow - 30 * pjDay).count();
        const jxRecent = await db.review.filter((line) => line.at >= jxNow - 30 * pjDay).count();
        const jxQ1 = await shell.capture('clearlog --last-month', ['no']);
        const jxQ2 = await shell.capture('clearlog --range:30:60', ['no']);
        const jxQ3 = await shell.capture('clearlog --range:30', ['no']);
        const askedFor = (text: string, count: number) =>
          count === 0 ? text.includes('Nothing to clear') : text.includes(`deletes ${count} review line`) && text.includes('Cancelled');
        check(
          'clearlog --last-month / --range: the question counts the lines older than 30 days, of the month between 60 and 30 days ago, and of the last 30 days; cancelling changes nothing',
          askedFor(jxQ1.out, jxMonth) &&
            askedFor(jxQ2.out, jxRange) &&
            askedFor(jxQ3.out, jxRecent) &&
            (await db.review.toArray()).length === jxCount,
          `${jxMonth} ${jxRange} ${jxRecent} | ${jxQ1.out} | ${jxQ2.out} | ${jxQ3.out}`
        );
        await this.core.clearReviewLog(jxWindow);
        check(
          'clearlog: the lines of this test are gone again, the log has no line from the far future',
          (await this.core.reviewCount(jxWindow)) === 0
        );
        check(
          'tab: export completes --no-log, --log-only and --range:, clearlog --last-month and --range:',
          (await tabOptions('export --')).join() === '--no-log,--log-only,--range:' &&
            (await tabOptions('clearlog --')).join() === '--last-month,--range:' &&
            (await tab('clearlog --l')) === 'clearlog --last-month' &&
            (await tab('export --log')) === 'export --log-only',
          `${await tabOptions('export --')} | ${await tabOptions('clearlog --')}`
        );

        /**
         * window.memos (data-driver): the Dexie of the app and the helpers in the global scope, native chains only
         */
        const memos = (window as any).memos;
        const viaGlobal = memos?.db
          ? await memos.db.card.where('owner').equals(askDir).filter((card: Card) => card.id === askCard.id).toArray()
          : [];
        const viaSorted = memos?.db ? await memos.db.card.where('owner').equals(askDir).sortBy('next') : [];
        check(
          'window.memos: db is the app Dexie (directory, card, review), a chain returns the rows, Dexie and the helpers are there',
          memos?.db === db &&
            typeof memos.Dexie === 'function' &&
            typeof memos.Dexie.liveQuery === 'function' &&
            ['directory', 'card', 'review'].every((name) => typeof memos.db[name]?.where === 'function') &&
            viaGlobal.length === 1 &&
            viaGlobal[0].id === askCard.id &&
            viaSorted.length === 1 &&
            (await memos.db.card.where('owner').equals(askDir).count()) === 1,
          JSON.stringify(Object.keys(memos ?? {}))
        );
        /**
         * memos.help (console-help): a function, the text comes from the registry, calling it never throws
         */
        const helpOut: string[] = [];
        const realLog = console.log;
        const realGroup = console.groupCollapsed;
        const realOpen = console.group;
        let helpError = '';
        try {
          console.log = (...args: unknown[]) => void helpOut.push(args.map(String).join(' '));
          console.groupCollapsed = console.group = (...args: unknown[]) => void helpOut.push(args.map(String).join(' '));
          memos?.help?.();
          memos?.help?.('ls');
          memos?.help?.('no-such-topic');
        } catch (e: any) {
          helpError = e?.message ?? 'error';
        } finally {
          console.log = realLog;
          console.groupCollapsed = realGroup;
          console.group = realOpen;
        }
        const lsUsage = COMMANDS.find((command) => command.name === 'ls')?.usage ?? '?';
        check(
          'window.memos.help: a function, consoleHelp(ls) has the usage, the whole reference lists every command, help never throws',
          typeof memos?.help === 'function' &&
            helpError === '' &&
            consoleHelp('ls').includes(`Usage: ${lsUsage}`) &&
            COMMANDS.every((command) => consoleHelp().includes(command.name)) &&
            consoleHelp('no-such-topic').startsWith('No help for') &&
            consoleHelp('cards').includes('Only indexed keys work') &&
            helpOut.some((line) => line.includes('Usage: ls')) &&
            helpOut.some((line) => line.includes('No help for')) &&
            !('help' in window && (window as any).help === memos.help),
          helpError || helpOut.join(' | ').slice(0, 160)
        );
        check(
          'window.memos: the banner names window.memos, db, helpers and memos.help()',
          ['window.memos', 'db', 'helpers', 'memos.help()'].every((part) => bannerText().includes(part)),
          bannerText()
        );
        const nowCard = await cardNow();
        check(
          'window.memos: helpers.intervalOf and generationOf give what the core gives',
          memos?.helpers?.intervalOf(nowCard) === rest(nowCard) &&
            typeof memos.helpers.generationOf(rest(nowCard)) === 'number' &&
            memos.helpers.formatSpan(60 * MIN) === '00:01:00' &&
            typeof memos.helpers.rottenOf(nowCard, Date.now()) === 'number',
          `${memos?.helpers?.intervalOf(nowCard)} / ${rest(nowCard)}`
        );
        /** put the card back as the scenes after expect it: due now */
        await due(60 * MIN);
        check(
          'ask: /help lists /forgot, Tab completes it, the mode commands name it',
          (await ask(['/help', 'done'])).out.includes('/forgot') && (await run('help ask')).out.includes('/forgot'),
          (await ask(['/help', 'done'])).out.slice(0, 200)
        );

        /** show <id>: one card whole, from any directory, a directory id is an error that says so */
        await run(`edit ${askCard.id} 1:?\`${'a long question '.repeat(5).trim()}\``);
        const shown = await run(`show ${askCard.id}`);
        const longText = 'a long question '.repeat(5).trim();
        check(
          'show <id>: every side whole (no dot dot dot), the name and the role of each side, the schedule; from any directory',
          shown.err === '' &&
            shown.out.includes(` * Card ${askCard.id}  in `) &&
            shown.out.includes(longText) &&
            shown.out.includes('[question only]') &&
            shown.out.includes('[answer]') &&
            shown.out.includes('chien') &&
            !shown.out.includes('…') &&
            /next\s+/.test(shown.out) &&
            /fails\s+\d+/.test(shown.out),
          shown.out + shown.err
        );
        check(
          'show: a directory id, no id, two ids and an unknown id are errors that say why',
          (await run(`show ${askDir}`)).err.includes('is a directory') &&
            (await run('show')).err.includes('Usage: show') &&
            (await run(`show ${askCard.id} x`)).err.includes('Usage: show') &&
            (await run('show zzzz')).err.includes('There is no card with the id') &&
            (await run('help show')).out.includes('every side whole'),
          (await run('show zzzz')).err
        );
        await due(60 * MIN);
        const before = await cardNow();
        const strayAsk = await ask(['/frobnicate', '/help', 'done']);
        const unchanged = await cardNow();
        check(
          'ask: an unknown /command is an error, /help lists the commands, done leaves, nothing changes',
          strayAsk.err.includes("No such command of the mode") &&
            strayAsk.out.includes("/postpone") &&
            strayAsk.out.includes('Done: 0 right 0 wrong 0 moved 1 left') &&
            unchanged.next === before.next &&
            unchanged.prev === before.prev,
          strayAsk.out + strayAsk.err
        );
        check(
          'ask: too many words is an error, a path that is not there too; it is in help',
          (await run('ask a b')).err.includes('Usage: ask') &&
            (await run('ask Nowhere')).err.includes('does not exist') &&
            (await run('help')).out.includes('Repetition') &&
            (await run('help ask')).out.includes('/postpone')
        );

        /**
         * edit <card id> next:... prev:...: the times are counted from now, not from the old value.
         * The card of the ask checks above is used again
         */
        const stamp = async () => {
          const card = await cardNow();
          return { next: card.next - Date.now(), prev: card.prev - Date.now() };
        };
        const near = (value: number, shift: number) => Math.abs(value - shift) < 5000;

        await run(`edit ${askCard.id} next:now`);
        const nextNow = await stamp();
        await run(`edit ${askCard.id} prev:now`);
        const prevNow = await stamp();
        check(
          'edit card: next:now and prev:now set the moment to now, each alone',
          near(nextNow.next, 0) && !near(nextNow.prev, 0) && near(prevNow.prev, 0),
          JSON.stringify([nextNow, prevNow])
        );

        await run(`edit ${askCard.id} next:1m`);
        const next1 = await stamp();
        await run(`edit ${askCard.id} next:-1m`);
        const nextMinus1 = await stamp();
        await run(`edit ${askCard.id} prev:1m`);
        const prev1 = await stamp();
        await run(`edit ${askCard.id} prev:-1m`);
        const prevMinus1 = await stamp();
        check(
          'edit card: next:1m / next:-1m / prev:1m / prev:-1m count from now, not from the old value',
          near(next1.next, MIN) &&
            near(nextMinus1.next, -MIN) &&
            near(prev1.prev, MIN) &&
            near(prevMinus1.prev, -MIN) &&
            near(prevMinus1.next, -MIN),
          JSON.stringify([next1, nextMinus1, prev1, prevMinus1])
        );

        const together = await run(`edit ${askCard.id} 2:chienne next:2h prev:-1h`);
        const after = await cardNow();
        check(
          'edit card: sides and times go together in one command, and the report shows both',
          together.err === '' &&
            after.contents[1] === 'chienne' &&
            near(after.next - Date.now(), 120 * MIN) &&
            near(after.prev - Date.now(), -60 * MIN) &&
            together.out.includes('side 2: `chien` -> `chienne`') &&
            together.out.includes('next: ') &&
            together.out.includes('prev: '),
          together.out + together.err
        );

        const beforeBad = JSON.stringify(await cardNow());
        const badTime = await run(`edit ${askCard.id} 2:chien next:soon`);
        const badTwice = await run(`edit ${askCard.id} next:now next:1m`);
        const badSide = await run(`edit ${askCard.id} 9:x next:now`);
        const onDirectory = await run(`edit AskDir next:now`);
        check(
          'edit card: a wrong time, a time twice or a wrong side changes nothing; a directory has no times',
          badTime.err.includes('Time looks like') &&
            badTwice.err.includes('twice') &&
            badSide.err.includes('no side 9') &&
            onDirectory.err !== '' &&
            JSON.stringify(await cardNow()) === beforeBad,
          badTime.err + badTwice.err + badSide.err + onDirectory.err
        );
        check('edit: the help tells about next: and prev:', (await run('help edit')).out.includes('next:-1m'));

        /** nullify: one card at once, a directory only after `confirm`, others stay */
        await run('mkdir NullDir Q A');
        const nullDir = await dirIn(root4, 'NullDir');
        await run('cd NullDir');
        await run('mkdir NullSub Q A');
        const nullSub = await dirIn(nullDir, 'NullSub');
        await this.core.touch(['n1', 'a1'], nullDir, []);
        await this.core.touch(['n2', 'a2'], nullSub, []);
        const nullCards = await db.card.where('owner').anyOf([nullDir, nullSub]).toArray();
        const future = Date.now() + 60 * 60_000;
        const park = async () => {
          for (const card of [...nullCards, askCard])
            await this.core.reschedule(card.id, { prev: Date.now(), next: future });
        };
        const dueIds = async () =>
          (await Promise.all([...nullCards, askCard].map((card) => db.card.get(card.id as any))))
            .filter((card) => (card as Card).next <= Date.now() + 1000)
            .map((card) => (card as Card).id);

        await park();
        const oneNull = await run(`null ${nullCards[0].id}`);
        check(
          'nullify: a card is reset at once without a question, the others stay',
          oneNull.err === '' &&
            oneNull.out.includes(`Nullified card ${nullCards[0].id}`) &&
            (await dueIds()).join() === nullCards[0].id,
          oneNull.out + oneNull.err + (await dueIds()).join()
        );

        await park();
        const noWord = await shell.capture('nullify NullSub', ['yes']);
        check(
          'nullify: a directory without the word confirm changes nothing',
          noWord.out.includes('Cancelled') && (await dueIds()).length === 0,
          noWord.out + noWord.err
        );
        const nullNoAnswer = await run('nullify NullSub');
        check(
          'nullify: a directory with no answer changes nothing',
          (await dueIds()).length === 0 && nullNoAnswer.err === '',
          nullNoAnswer.out + noAnswer.err
        );

        await run('cd ..');
        const dirNull = await shell.capture('nullify NullDir', ['confirm']);
        const reset = (await dueIds()).sort();
        check(
          'nullify: a directory with confirm resets all cards below it and no others',
          dirNull.out.includes('Nullified 2 cards') &&
            reset.join() === nullCards.map((card) => card.id).sort().join() &&
            !reset.includes(askCard.id),
          dirNull.out + dirNull.err + reset.join()
        );
        const noSuch = await run('null zzzzzzzz');
        check('nullify: an unknown name is an error', noSuch.err.includes('There is no card or directory'), noSuch.err);
        check(
          'nullify: help lists it, null is its alias',
          (await run('help')).out.includes('nullify - ') && (await run('help null')).out.includes('nullify <card id'),
        );
        await run('cd /');
        await run(`cd /${TEST_TITLE}`);

        /**
         * priority: German (30) before History (20), whatever is more overdue; a nested directory
         * inherits; a card of its own overrides; `edit priority:` and `ls` show it; `queue` and
         * `ask` use the same order
         */
        await run('mkdir PrioDe Q A');
        await run('mkdir PrioHist Q A');
        const deId = await dirIn(root4, 'PrioDe');
        const histId = await dirIn(root4, 'PrioHist');
        await this.core.touch(['de1', 'ans-de1'], deId, [0]);
        await this.core.touch(['hi1', 'ans-hi1'], histId, [0]);
        await this.core.touch(['hi2', 'ans-hi2'], histId, [0]);
        const deCard = (await db.card.where('owner').equals(deId).toArray())[0];
        const histCards = await db.card.where('owner').equals(histId).toArray();
        /** history is far more overdue than German */
        await this.core.reschedule(deCard.id, { prev: Date.now() - 4 * 60_000, next: Date.now() - 1000 });
        for (const card of histCards)
          await this.core.reschedule(card.id, { prev: Date.now() - 30 * 60 * 60_000, next: Date.now() - 20 * 60 * 60_000 });
        const noPrio = await run('queue PrioDe');
        const flat = await shell.capture('ask', ['/exit']);
        const setDe = await run('edit PrioDe priority:30');
        const setHist = await run('edit PrioHist priority:20');
        const ls30 = await run('ls d');
        const ask1 = await shell.capture(`ask`, ['/exit']);
        const full = await run(`queue full`);
        const askFirst = ask1.out.indexOf('de1') >= 0 && (ask1.out.indexOf('hi1') < 0 || ask1.out.indexOf('de1') < ask1.out.indexOf('hi1'));
        const fullLines = full.out.split('\n');
        const rowOf = (text: string) => fullLines.findIndex((line) => line.includes(text));
        check(
          'priority: German (30) goes before History (20) although History is more overdue; ls shows it',
          setDe.err === '' &&
            setDe.out.includes('priority: inherited -> 30') &&
            setHist.out.includes('priority: inherited -> 20') &&
            /^id\s+icon\s+name\s+sides\s+prio$/m.test(ls30.out) &&
            /PrioDe\s+Q, A\s+30$/m.test(ls30.out) &&
            askFirst &&
            fullLines.some((line) => /^id\s+prio\s+question/.test(line)) &&
            rowOf('de1') > 0 &&
            rowOf('de1') < rowOf('hi1'),
          setDe.out + setDe.err + '\n' + full.out + '\n' + ask1.out
        );
        check(
          'priority: without priorities the old order stays (the most overdue first, no prio column)',
          !noPrio.out.includes('prio') && flat.err === '',
          noPrio.out + flat.err
        );

        await run('cd PrioDe');
        await run('mkdir PrioDeSub Q A');
        const deSub = await dirIn(deId, 'PrioDeSub');
        await this.core.touch(['sub1', 'ans-sub1'], deSub, [0]);
        const subCard = (await db.card.where('owner').equals(deSub).toArray())[0];
        await this.core.reschedule(subCard.id, { prev: Date.now() - 4 * 60_000, next: Date.now() - 1000 });
        await run('cd /');
        await run(`cd /${TEST_TITLE}`);
        const inherited = (await this.core.priorities()).get(deSub);
        await run(`edit ${subCard.id} priority:5`);
        const own = await db.card.get(subCard.id as any);
        const full2 = await run(`queue full`);
        const lines2 = full2.out.split('\n');
        const at = (text: string) => lines2.findIndex((line) => line.includes(text));
        check(
          'priority: a nested directory inherits 30; a card with its own 5 goes after History (20)',
          inherited === 30 && own?.priority === 5 && at('de1') < at('hi1') && at('hi1') < at('sub1'),
          `${inherited} ${own?.priority}\n${full2.out}`
        );

        const clearCard = await run(`edit ${subCard.id} priority:`);
        const clearDir = await run('edit PrioDe priority:default');
        const prioBad = await run('edit PrioDe priority:high');
        const prioTwice = await run(`edit ${deCard.id} priority:1 priority:2`);
        check(
          'priority: nothing after the colon or default takes it away; a word or a repeat is refused',
          clearCard.out.includes('priority: 5 -> inherited') &&
            clearDir.out.includes('priority: 30 -> inherited') &&
            (await db.card.get(subCard.id as any))?.priority === undefined &&
            (await db.directory.get(deId as any))?.priority === undefined &&
            prioBad.err.includes('whole number') &&
            prioTwice.err.includes('twice'),
          clearCard.out + clearDir.out + prioBad.err + prioTwice.err
        );
        check('priority: the help of edit tells about it', (await run('help edit')).out.includes('priority:30'));

        /**
         * meta fields of a card: max, coef, tip, tags (edit), the counters laps / fails /
         * maxReached (ask), and find --tags:x
         */
        await run('mkdir MetaDir Q A');
        const metaDir = await dirIn(root4, 'MetaDir');
        await this.core.touch(['mq', 'ma'], metaDir, [0]);
        await this.core.touch(['other', 'o2'], metaDir, []);
        const metaCards = await db.card.where('owner').equals(metaDir).toArray();
        const metaCard = metaCards.find((c) => c.contents[0] === 'mq') as Card;
        const otherCard = metaCards.find((c) => c.contents[0] === 'other') as Card;
        const metaNow = async () => (await db.card.get(metaCard.id as any)) as Card;
        const metaAsk = (answers: string[]) => shell.capture('ask MetaDir', answers);
        const metaDue = async (restMs: number) =>
          this.core.reschedule(metaCard.id, { prev: Date.now() - restMs, next: Date.now() - 1000 });
        /** the other card is not due, so ask offers only the one under test */
        await this.core.reschedule(otherCard.id, { prev: Date.now(), next: Date.now() + 24 * 60 * 60_000 });

        const setMeta = await run(`edit ${metaCard.id} max:2h coef:1.5 tip:\`mq is a test\` tags:Food,street`);
        const metaSpec = (await metaNow()).spec;
        check(
          'meta: edit sets max, coef, tip and tags (in the spec, not in the sides) and reports them',
          setMeta.err === '' &&
            metaSpec.maxInterval === 2 * 60 * MIN &&
            metaSpec.coef === 1.5 &&
            metaSpec.tip === 'mq is a test' &&
            metaSpec.tags?.join() === 'food,street' &&
            (await metaNow()).contents.join() === 'mq,ma' &&
            setMeta.out.includes('max: none -> 00:02:00') &&
            setMeta.out.includes('coef: default -> 1.5') &&
            setMeta.out.includes('tags: none -> food,street'),
          setMeta.out + setMeta.err + JSON.stringify(metaSpec)
        );

        await metaDue(60 * MIN);
        const metaRight = await metaAsk(['ma']);
        const metaAfterRight = await metaNow();
        check(
          'meta: coef 1.5 changes the growth (1 h -> 1.5 h); laps and maxReached count the right answer',
          about(rest(metaAfterRight), 90 * MIN) &&
            metaAfterRight.spec.laps === 1 &&
            about(metaAfterRight.spec.maxReached ?? 0, 90 * MIN) &&
            metaAfterRight.spec.fails === undefined,
          metaRight.out + JSON.stringify(metaAfterRight.spec)
        );

        await run(`edit ${metaCard.id} coef:3`);
        await metaDue(60 * MIN);
        await metaAsk(['ma']);
        const capped = await metaNow();
        check(
          'meta: max cuts the next rest (3 h wanted, 2 h allowed); maxReached keeps the longest',
          about(rest(capped), 120 * MIN) && capped.spec.laps === 2 && about(capped.spec.maxReached ?? 0, 120 * MIN),
          JSON.stringify(capped.spec) + rest(capped)
        );

        await metaDue(60 * MIN);
        const tipAsk = await metaAsk(['/tip', 'ma']);
        check(
          'meta: /tip shows the tip of the card, not the answer; the tip makes the rest grow slower (3 -> 2.25)',
          tipAsk.out.includes('Tip: mq is a test') &&
            !tipAsk.out.includes('Tip: m_') &&
            about(rest(await metaNow()), 120 * MIN),
          tipAsk.out + rest(await metaNow())
        );
        /** the limit is 2 h, so 2.25 h is cut too: take it away to see the slower growth itself */
        await run(`edit ${metaCard.id} max:`);
        await metaDue(60 * MIN);
        await metaAsk(['/tip', 'ma']);
        check(
          'meta: with the tip the own growth is a quarter less (3 -> 2.25: 1 h becomes 2.25 h)',
          about(rest(await metaNow()), 135 * MIN),
          String(rest(await metaNow()) / MIN)
        );

        await metaDue(60 * MIN);
        const failed = await metaAsk(['/nullify']);
        const afterFail = await metaNow();
        check(
          'meta: /nullify is a fail (fails + 1); laps and maxReached stay',
          afterFail.spec.fails === 1 &&
            afterFail.spec.laps === 4 &&
            about(afterFail.spec.maxReached ?? 0, 135 * MIN) &&
            afterFail.next === afterFail.prev,
          failed.out + JSON.stringify(afterFail.spec)
        );
        const nullCmd = await run(`null ${metaCard.id}`);
        const afterNull = await metaNow();
        check(
          'meta: the null command keeps laps, fails and maxReached (the statistics of the card)',
          nullCmd.err === '' &&
            afterNull.spec.fails === 1 &&
            afterNull.spec.laps === 4 &&
            about(afterNull.spec.maxReached ?? 0, 135 * MIN),
          JSON.stringify(afterNull.spec)
        );

        await metaDue(60 * MIN);
        await metaAsk(['wrong', 'wrong again']);
        const metaAfterWrong = await metaNow();
        check(
          'meta: a wrong answer changes no counter',
          metaAfterWrong.spec.laps === 4 && metaAfterWrong.spec.fails === 1,
          JSON.stringify(metaAfterWrong.spec)
        );

        await run(`edit ${metaCard.id} coef:default`);
        await metaDue(60 * MIN);
        await metaAsk(['ma']);
        check(
          'meta: max: and coef:default take the settings away, the growth is 2 again',
          (await metaNow()).spec.maxInterval === undefined &&
            (await metaNow()).spec.coef === undefined &&
            about(rest(await metaNow()), 120 * MIN),
          JSON.stringify((await metaNow()).spec)
        );

        await run(`edit ${metaCard.id} tags:food,night,street`);
        const withNight = (await metaNow()).spec.tags?.join();
        await run(`edit ${metaCard.id} tags:-street`);
        const withoutStreet = (await metaNow()).spec.tags?.join();
        const plusTag = await run(`edit ${metaCard.id} tags:+x`);
        const hashTag = await run(`edit ${metaCard.id} tags:#x`);
        check(
          'meta: tags:a,b sets exactly these, tags:-x takes out; + and # are errors',
          withNight === 'food,night,street' &&
            withoutStreet === 'food,night' &&
            plusTag.err.includes('no +') &&
            hashTag.err.includes('no #') &&
            (await metaNow()).spec.tags?.join() === 'food,night',
          `${withNight} -> ${withoutStreet} ${plusTag.err} ${hashTag.err}`
        );

        await run(`edit ${otherCard.id} tags:food`);
        const byFood = await run('find --tags:food');
        const byTwo = await run('find --tags:food,night');
        const byNone = await run('find --tags:nothing');
        const byTagText = await run('find --tags:food zzzz');
        check(
          'meta: find --tags:a,b finds by tags (all must be there); a text with it must be in the sides too',
          byFood.out.includes(metaCard.id) &&
            byFood.out.includes(otherCard.id) &&
            byTwo.out.includes(metaCard.id) &&
            !byTwo.out.includes(otherCard.id) &&
            byNone.out.includes('Nothing found') &&
            byTagText.out.includes('Nothing found'),
          byFood.out + '|' + byTwo.out + '|' + byNone.out
        );

        const specBeforeBad = JSON.stringify((await metaNow()).spec);
        const metaBad = await run(`edit ${metaCard.id} coef:0 max:soon`);
        const metaTags = await run(`edit ${metaCard.id} tags:a,-b`);
        const metaTwice = await run(`edit ${metaCard.id} coef:1 coef:2`);
        check(
          'meta: a wrong value, a mixed tag list or a field given twice is refused and changes nothing',
          metaBad.err.includes('Coef is a number') &&
            metaTags.err.includes('not both') &&
            metaTwice.err.includes('twice') &&
            specBeforeBad === JSON.stringify((await metaNow()).spec),
          metaBad.err + metaTags.err + metaTwice.err
        );
        /** ls full / ls f: the cards with everything they carry */
        await run(`edit ${metaCard.id} max:1d coef:1.5 tip:\`a tip\` priority:7`);
        await run('cd MetaDir');
        const lsFull = (await run('ls c full')).out;
        const lsShort = (await run('ls f c')).out;
        const lsPlain = (await run('ls c')).out;
        const fullRows = lsFull.split('\n');
        const fullHead = fullRows.find((line) => /^id\s+Q\s+A\s+next\s+rest/.test(line)) ?? '';
        const fullRow = fullRows.find((line) => line.startsWith(metaCard.id)) ?? '';
        const otherRow = fullRows.find((line) => line.startsWith(otherCard.id)) ?? '';
        check(
          'ls full: the table of cards has rest, prio, max, coef, laps, fails, best, tags and tip; f is the same',
          /\bprio\s+max\s+coef\s+laps\s+fails\s+rev\s+best\s+tags\s+tip$/.test(fullHead) &&
            !/\baside\b/.test(fullHead) &&
            /\b7\s+01:00:00\s+1\.5\s+\d+\s+1\s+0\s/.test(fullRow) &&
            fullRow.includes('food,night') &&
            /a tip$/.test(fullRow) &&
            /-\s+-\s+-\s+0\s+0\s+0\s+-\s+(food|-)\s+-$/.test(otherRow) &&
            lsShort === lsFull,
          lsFull
        );
        check(
          'ls: without full the cards have no meta columns, and the first line is the title of the table',
          !/\bcoef\b/.test(lsPlain) &&
            !/\blaps\b/.test(lsPlain) &&
            lsPlain.startsWith(' * Cards\n\nid') &&
            /\bprio\b/.test(lsPlain),
          lsPlain
        );
        const lsBoth = (await run('ls')).out;
        check(
          'ls: directories and cards are two tables, a table is not printed when there is nothing in it',
          !lsBoth.includes(' * Directories') &&
            lsBoth.includes(' * Cards') &&
            (await run('ls d')).out === '' &&
            (await run('ls full x')).err.includes('Usage: ls') &&
            (await run('help ls')).out.includes('ls full'),
          lsBoth
        );
        await run('cd ..');
        check(
          'meta: the help of edit and find tell about coef: and #tags',
          (await run('help edit')).out.includes('coef:1.5') && (await run('help find')).out.includes('find --tags:food')
        );

        /**
         * review log: every answer, wrong answer and postponing is a line, with the time
         * and whether a tip was used; the log is written together with the schedule
         */
        await run('mkdir LogDir Q A');
        const logDir = await dirIn(root4, 'LogDir');
        await this.core.touch(['lq', 'la'], logDir, [0]);
        const logCard = (await db.card.where('owner').equals(logDir).toArray())[0];
        const logs = async () =>
          (await db.review.where('card').equals(logCard.id).toArray()).sort((a, b) => a.id! - b.id!);
        const logDue = async (restMs: number) =>
          this.core.reschedule(logCard.id, { prev: Date.now() - restMs, next: Date.now() - 1000 });
        const logAsk = (answers: string[]) => shell.capture('ask LogDir', answers);

        await logDue(60 * MIN);
        await logAsk(['nope', '/tip', 'la']);
        const afterType = await logs();
        check(
          'review log: a wrong answer, then a right one after a tip: two lines, with the tip and the rest',
          afterType.length === 2 &&
            afterType[0].kind === 'wrong' &&
            afterType[0].tip === false &&
            afterType[0].rest === 0 &&
            afterType[1].kind === 'right' &&
            afterType[1].tip === true &&
            about(afterType[1].rest, 90 * MIN) &&
            Math.abs(afterType[1].at - Date.now()) < 5000,
          JSON.stringify(afterType)
        );

        await logDue(60 * MIN);
        await logAsk(['/same']);
        await logDue(60 * MIN);
        await logAsk(['/postpone 5m']);
        const afterMore = (await logs()).slice(2);
        check(
          'review log: /same is a line of its own kind, /postpone is a line with no rest',
          afterMore.length === 2 &&
            afterMore[0].kind === 'same' &&
            afterMore[1].kind === 'postpone' &&
            afterMore[1].rest === 0,
          JSON.stringify(afterMore)
        );

        /**
         * there is one mode: ask flip, /show, /know and the mode of a line are gone (/forgot is back, as /nullify with the answer)
         */
        await logDue(60 * MIN);
        const noFlip = await run('ask flip LogDir');
        const noShow = await logAsk(['/show', '/know', '/exit']);
        const askHelp = (await run('help ask')).out;
        check(
          'no flip: ask takes only a path, /show and /know are not commands of the mode',
          noFlip.err !== '' &&
            (await run('ask a b c')).err.includes('Usage: ask [path]') &&
            noShow.err.includes('No such command') &&
            !askHelp.includes('flip') &&
            !askHelp.includes('/show') &&
            (await logs()).every((line) => !('mode' in line)),
          noFlip.err + noShow.err
        );

        /**
         * the order of the sides: all ordered pairs, in a fixed order, from spec.round; nothing random
         */
        await run('mkdir RotDir A B C');
        const rotDir = await dirIn(root4, 'RotDir');
        await this.core.touch(['a1', 'b1'], rotDir);
        await this.core.touch(['x', 'y', 'z'], rotDir);
        await this.core.touch(['q', 'p', 'r'], rotDir, [0]);
        const rotCards = await db.card.where('owner').equals(rotDir).toArray();
        const two = rotCards.find((card) => card.contents[0] === 'a1') as Card;
        const three = rotCards.find((card) => card.contents[0] === 'x') as Card;
        const quest = rotCards.find((card) => card.contents[0] === 'q') as Card;
        const roundOf = async (card: Card) =>
          (((await db.card.get(card.id as any)) as Card).spec.round ?? 0) as number;
        const rotDue = (card: Card) =>
          this.core.reschedule(card.id, { prev: Date.now() - 60 * MIN, next: Date.now() - 1000 });
        /** answer one card with the text, the other cards of RotDir are put off first */
        const rotAsk = async (card: Card, typed: string[]) => {
          for (const other of rotCards)
            if (other.id !== card.id)
              await this.core.reschedule(other.id, { prev: Date.now(), next: Date.now() + 60 * MIN });
          await rotDue(card);
          return shell.capture('ask RotDir', [...typed, '/exit']);
        };

        const twoSeq: number[] = [];
        for (const typed of ['b1', 'a1', 'b1', 'a1']) {
          await rotAsk(two, [typed]);
          twoSeq.push(await roundOf(two));
        }
        check(
          'rotation: two sides go 1>2, 2>1, 1>2, 2>1 (the typed side is 2, 1, 2, 1) and the round counts up',
          twoSeq.join() === '1,2,3,4',
          twoSeq.join()
        );

        const threeSeq: number[] = [];
        for (const typed of ['y', 'z', 'x', 'z', 'x', 'y', 'y']) {
          await rotAsk(three, [typed]);
          threeSeq.push(await roundOf(three));
        }
        check(
          'rotation: three sides walk 1>2, 1>3, 2>1, 2>3, 3>1, 3>2 and then start again',
          threeSeq.join() === '1,2,3,4,5,6,7',
          threeSeq.join()
        );

        const questSeq: number[] = [];
        for (const typed of ['r', 'p', 'r']) {
          await rotAsk(quest, [typed]);
          questSeq.push(await roundOf(quest));
        }
        const questShown = (await rotAsk(quest, ['/exit'])).out;
        check(
          'rotation: a question only side is always shown and never typed, the other two take turns',
          questSeq.join() === '1,2,3' && questShown.includes('q'),
          questSeq.join()
        );

        const rotBefore = await roundOf(two);
        await rotAsk(two, ['nope', '/exit']);
        const rotWrong = await roundOf(two);
        await rotAsk(two, ['wrong again', '/exit']);
        await rotAsk(two, ['/postpone 5m']);
        const rotPostpone = await roundOf(two);
        await rotAsk(two, ['/nullify']);
        const rotNullify = await roundOf(two);
        await run(`null ${two.id}`);
        const rotNull = await roundOf(two);
        /** the pair of round 4 is 1>2: b1 is typed; a wrong answer first changes nothing */
        await rotAsk(two, ['a1', 'b1']);
        check(
          'rotation: a wrong answer, /postpone, /nullify and null keep the round; the same pair is asked until it is right',
          rotWrong === rotBefore &&
            rotPostpone === rotBefore &&
            rotNullify === rotBefore &&
            rotNull === rotBefore &&
            (await roundOf(two)) === rotBefore + 1,
          `${rotBefore} ${rotWrong} ${rotPostpone} ${rotNullify} ${rotNull} ${await roundOf(two)}`
        );
        const sameBefore = await roundOf(three);
        await rotAsk(three, ['/same']);
        check(
          'rotation: /same is a right answer, the round goes on',
          (await roundOf(three)) === sameBefore + 1
        );
        await run('rmdir RotDir');

        /**
         * ask -r: the auditor. Cards that are NOT due only; a right answer keeps prev and next, review + 1,
         * round + 1, no laps; a fail is a standard fail; the official ask clears review
         */
        await run('mkdir AudDir Q A');
        const audDir = await dirIn(root4, 'AudDir');
        await this.core.touch(['aq1', 'aa1'], audDir);
        await this.core.touch(['aq2', 'aa2'], audDir);
        const audCards = await db.card.where('owner').equals(audDir).toArray();
        const audA = audCards.find((card) => card.contents[0] === 'aq1') as Card;
        const audB = audCards.find((card) => card.contents[0] === 'aq2') as Card;
        const audGet = async (card: Card) => (await db.card.get(card.id as any)) as Card;
        const audNow = Date.now();
        const audDay = 86_400_000;
        /** A: rested 10 days, due in 290 days (the blind spot); B: due already */
        await db.card.update(audA.id as any, { prev: audNow - 10 * audDay, next: audNow + 290 * audDay });
        await db.card.update(audB.id as any, { prev: audNow - 3_600_000, next: audNow - 1000 });
        const audBefore = await audGet(audA);

        const audBad = await run('ask -r AudDir x y');
        const audOnly = await shell.capture('ask -r AudDir', ['/exit']);
        check(
          'ask -r: too many words are refused; only the card that is not due is shown, never the due one',
          audBad.err.includes('Usage: ask') && audOnly.out.includes('aq1') && !audOnly.out.includes('aq2'),
          audBad.err + audOnly.out
        );

        /** the first pair is 1>2: the answer is side 2 */
        await shell.capture('ask -r AudDir', ['wrong answer', 'aa1']);
        const audRight = await audGet(audA);
        const audLog = (await db.review.where('card').equals(audA.id).toArray()).sort((a, b) => a.id! - b.id!);
        check(
          'ask -r: a right answer keeps prev and next, review + 1, round + 1, laps unchanged',
          audRight.prev === audBefore.prev &&
            audRight.next === audBefore.next &&
            audRight.spec.review === 1 &&
            audRight.spec.round === 1 &&
            audRight.spec.laps === undefined &&
            audRight.spec.maxReached === undefined,
          JSON.stringify([audBefore, audRight])
        );
        check(
          'ask -r: a wrong answer is only a wrong line, a right one is a right line with rest = next - prev',
          audLog.length === 2 &&
            audLog[0].kind === 'wrong' &&
            audLog[1].kind === 'right' &&
            audLog[1].rest === audBefore.next - audBefore.prev,
          JSON.stringify(audLog)
        );

        /** the second pair is 2>1: the answer is side 1 */
        await shell.capture('ask -r AudDir', ['aq1']);
        const audTwo = await audGet(audA);
        check(
          'ask -r: the side cycle goes on after a right answer (2>1), review counts 2',
          audTwo.spec.review === 2 && audTwo.spec.round === 2 && audTwo.next === audBefore.next,
          JSON.stringify(audTwo.spec)
        );

        await shell.capture('ask -r AudDir', ['/postpone 1h']);
        const audPost = await audGet(audA);
        check(
          'ask -r: /postpone moves next only, review stays',
          audPost.spec.review === 2 && audPost.next === audBefore.next + 3_600_000 && audPost.prev === audBefore.prev,
          JSON.stringify(audPost)
        );
        check(
          'ask -r: review goes through export (the spec of the card)',
          (await this.exchange.exportCsv()).text.includes('""review"":2')
        );

        /** max: the longest rest, the least audited */
        await run('mkdir AudMax Q A');
        const maxDir = await dirIn(root4, 'AudMax');
        for (const q of ['m1', 'm2', 'm3']) await this.core.touch([q, q + 'a'], maxDir);
        const maxCards = (await db.card.where('owner').equals(maxDir).toArray()).sort((a, b) =>
          a.contents[0] < b.contents[0] ? -1 : 1
        );
        /** rest in days, days left, review */
        const maxShape: [number, number, number][] = [
          [300, 290, 2],
          [300, 290, 0],
          [30, 20, 0],
        ];
        for (const [at, [rest, left, review]] of maxShape.entries())
          await db.card.update(maxCards[at].id as any, {
            prev: audNow + left * audDay - rest * audDay,
            next: audNow + left * audDay,
            spec: { ...maxCards[at].spec, ...(review ? { review } : {}) },
          });
        const first = (await shell.capture('ask -r --max AudMax', ['/exit'])).out;
        check(
          'ask -r --max: the longest rest first, among equal ones the least audited (m2, not m1)',
          first.includes('m2') && !first.includes('m1') && !first.includes('m3'),
          first
        );
        /** m1 has review 2: m2 is audited twice (the pairs 1>2, then 2>1) and only then equals it, and m1 wins by id */
        await shell.capture('ask -r --max AudMax', ['m2a']);
        const secondM2 = (await shell.capture('ask -r --max AudMax', ['/exit'])).out;
        await shell.capture('ask -r --max AudMax', ['m2']);
        const second = (await shell.capture('ask -r --max AudMax', ['/exit'])).out;
        check(
          'ask -r --max: a card with fewer audits stays first until the counts are equal, then the next one by id',
          secondM2.includes('m2a') &&
            (await audGet(maxCards[1])).spec.review === 2 &&
            /** equal counts (2 and 2): the smaller id goes first, and ids are random */
            second.includes(maxCards[0].id < maxCards[1].id ? 'm1' : 'm2') &&
            !second.includes(maxCards[0].id < maxCards[1].id ? 'm2' : 'm1') &&
            !second.includes('m3'),
          secondM2 + second
        );
        const maxThree = (await shell.capture('ask -r --max:3 AudMax', ['/exit'])).out;
        check('ask -r --max:N: the first of N is shown, /exit leaves', maxThree.includes('m') && !maxThree.includes('Usage'), maxThree);
        await run('rmdir AudMax');

        /** a fail in ask -r is a standard fail */
        await db.card.update(audA.id as any, { next: audBefore.next, prev: audBefore.prev });
        await shell.capture('ask -r AudDir', ['/nullify']);
        const audFail = await audGet(audA);
        check(
          'ask -r: /nullify is a standard fail: due at once, fails + 1, review back to 0 (not kept)',
          audFail.next <= Date.now() &&
            audFail.spec.fails === 1 &&
            !('review' in audFail.spec) &&
            audFail.spec.laps === undefined,
          JSON.stringify(audFail)
        );
        await db.card.update(audA.id as any, {
          spec: { ...audFail.spec, review: 3, fails: 7 },
          prev: audNow - 10 * audDay,
          next: audNow + 290 * audDay,
        });
        await shell.capture('ask -r AudDir', ['/nullify']);
        const audLeech = await audGet(audA);
        check(
          'ask -r: the eighth fail is a leech: tagged only, review 0',
          audLeech.spec.fails === 8 &&
            !('suspended' in audLeech.spec) &&
            audLeech.spec.tags?.includes('leech') === true &&
            !('review' in audLeech.spec),
          JSON.stringify(audLeech.spec)
        );
        const oldR = await run('ask r AudDir');
        const oldRandom = await run('ask random AudDir');
        const longFlag = await shell.capture('ask --random AudDir', ['/exit']);
        const reviewFlag = await shell.capture('ask --review --max:2 AudDir', ['/exit']);
        const maxAlone = await run('ask --max:3 AudDir');
        const maxEquals = await run('ask -r --max=3 AudDir');
        check(
          'ask: the old ask r and ask random are errors that say ask -r; -r, --random and --review are one auditor; --max:3 and --count:2 take their number after a colon',
          oldR.err.includes('ask -r') &&
            oldRandom.err.includes('ask -r') &&
            longFlag.err === '' &&
            reviewFlag.err === '' &&
            maxAlone.err.includes('belong to the auditor') &&
            maxEquals.err.includes('--max:3'),
          oldR.err + oldRandom.err + longFlag.err + reviewFlag.err + maxAlone.err + maxEquals.err
        );
        await db.card.update(audA.id as any, { prev: audNow - 10 * audDay, next: audNow + 290 * audDay });
        /** the leech is a normal card that is due (a fail), so it is not audited; the other card is far away, so it is */
        await db.card.update(audB.id as any, { prev: audNow - 10 * audDay, next: audNow + 290 * audDay });
        await db.card.update(audA.id as any, { spec: { ...audLeech.spec }, prev: audNow, next: audNow - 1000 });
        const audOnlyDue = await shell.capture('ask -r AudDir', ['/exit']);
        check(
          'ask -r: a leech that is due is not audited (it is in ask); the other card is',
          audOnlyDue.err === '' && !audOnlyDue.out.includes('Nothing to audit now'),
          audOnlyDue.out + audOnlyDue.err
        );
        await db.card.update(audB.id as any, { prev: audNow, next: audNow - 1000 });
        const audAside = await shell.capture('ask -r AudDir', ['/exit']);
        check(
          'ask -r: nothing to audit when every card is due is not an error',
          audAside.out.includes('Nothing to audit now') && audAside.err === '',
          audAside.out + audAside.err
        );
        await db.card.update(audB.id as any, { prev: audNow, next: audNow + 5 * audDay });
        await db.card.update(audA.id as any, { prev: audNow - 10 * audDay, next: audNow + 290 * audDay });

        /** the official ask and null clear review; B is put far away so only A is due */
        await db.card.update(audB.id as any, { prev: audNow, next: audNow + 5 * audDay });
        const audPlain = { status: audA.spec.status };
        const audDue = { prev: audNow - 3_600_000, next: audNow - 1000 };
        await db.card.update(audA.id as any, { spec: { ...audPlain, review: 2 }, ...audDue });
        await shell.capture('ask AudDir', ['aa1', '/exit']);
        const audOfficial = await audGet(audA);
        check(
          'ask: an official right answer clears review and counts laps',
          !('review' in audOfficial.spec) && audOfficial.spec.laps === 1,
          JSON.stringify(audOfficial.spec)
        );
        await db.card.update(audA.id as any, { spec: { ...audPlain, review: 2 }, ...audDue });
        await shell.capture('ask AudDir', ['/same']);
        check('ask: /same clears review too', !('review' in (await audGet(audA)).spec));
        await db.card.update(audA.id as any, { spec: { ...audPlain, review: 2 } });
        await run(`null ${audA.id}`);
        check('null <card>: starts the card over and clears review', !('review' in (await audGet(audA)).spec));
        await db.card.update(audA.id as any, { spec: { ...audPlain, review: 2, round: 3 } });
        await shell.capture('null AudDir', ['confirm']);
        check(
          'null <dir>: clears review of every card, round is kept',
          !('review' in (await audGet(audA)).spec) && (await audGet(audA)).spec.round === 3,
          JSON.stringify((await audGet(audA)).spec)
        );

        const audHelp = (await run('help ask')).out;
        await run('cd AudDir');
        const audLs = (await run('ls c full')).out;
        await run('cd ..');
        check(
          'ask -r: help names ask -r [--max[:N]] [--count:N] [path], review; ask --random works; ls full has the rev column',
          audHelp.includes('ask -r [--max[:N]] [--count:N] [path]') &&
            audHelp.includes('review') &&
            (await shell.capture('ask --random AudDir', ['/exit'])).err === '' &&
            /\brev\b/.test(audLs),
          audLs
        );
        await run('rmdir AudDir');

        const logStats = (await run('stats LogDir')).out;
        const row = (name: string) => logStats.split('\n').find((line) => line.startsWith(name)) ?? '';
        check(
          'stats: today, 7 days and all, with right, wrong, fail, accuracy, postponed and tip, no flip column',
          /^period\s+right\s+wrong\s+fail\s+accuracy\s+postponed\s+tip\s+income\s+expense\s+net$/m.test(logStats) &&
            !logStats.includes('flip') &&
            /^all\s+2\s+1\s+0\s+67%\s+1\s+1(\s+\S+){3}$/.test(row('all')) &&
            /^today\s+2\s+1/.test(row('today')) &&
            /^7 days\s+2\s+1/.test(row('7 days')) &&
            logStats.includes('1 card, 0 leeches') &&
            !logStats.includes('put aside'),
          logStats
        );

        /** a leech: the 8th start-over tags the card, it stays in the queue */
        for (let i = 1; i <= 7; i++)
          await this.core.record(logCard.id, 'fail', { prev: Date.now(), next: Date.now() });
        const beforeLeech = ((await db.card.get(logCard.id as any)) as Card).spec;
        await logDue(60 * MIN);
        const eighth = await logAsk(['/nullify']);
        const leech = (await db.card.get(logCard.id as any)) as Card;
        check(
          'leech: seven fails are only counted; the eighth tags the card leech (only a tag, no suspended), and says so',
          beforeLeech.fails === 7 &&
            !beforeLeech.tags?.includes('leech') &&
            leech.spec.fails === 8 &&
            !('suspended' in leech.spec) &&
            leech.spec.tags?.includes('leech') === true &&
            eighth.out.includes('leech'),
          JSON.stringify(leech.spec) + eighth.out
        );

        const asideAsk = await logAsk(['/exit']);
        const asideQueue = await run('queue LogDir');
        const asideFind = await run('find --tags:leech');
        /** stats -c: the calendar of the review log as vertical bars: a month by days, a year by months, a day by hours */
        const calNow = new Date();
        const calPad = (n: number) => String(n).padStart(2, '0');
        const calToday = `${calPad(calNow.getDate())}.${calPad(calNow.getMonth() + 1)}.${calNow.getFullYear()}`;
        const calMonth = `${calPad(calNow.getMonth() + 1)}.${calNow.getFullYear()}`;
        const calYear = String(calNow.getFullYear());
        /** the whole log of LogDir was written today, so the plain `today` row is the total of the month, the year and the day */
        const calPlain = (await run('stats LogDir')).out.split('\n').find((line) => line.startsWith('today')) ?? '';
        const [, tRight, tWrong, tFail, tAcc, tPost] = calPlain.split(/\s+/);
        const tAll = Number(tRight) + Number(tWrong) + Number(tFail);
        const totalOf = (name: string) =>
          `${name}: ${tAll} (${tRight} right, ${tWrong} wrong, ${tFail} fail, ${tAcc} accuracy), ${tPost} postponed`;
        const calDefault = (await run('stats -c LogDir')).out;
        const calMonthOut = (await run(`stats -c -d:${calMonth} LogDir`)).out;
        const calYearOut = (await run('stats -c -y LogDir')).out;
        const calYearD = (await run(`stats --calendar -y -d:${calYear} LogDir`)).out;
        const calTodayOut = (await run('stats -c -t LogDir')).out;
        const calDay = (await run(`stats --calendar -d:${calToday} LogDir`)).out;
        const plotRows = (text: string) => text.split('\n').filter((line) => / \|( |$)/.test(line));
        const hasBars = (text: string) => text.includes('█');
        check(
          'stats -c: this month as vertical bars by day (1..N), the caption says what is repeated, the same as -d:MM.YYYY',
          calDefault === calMonthOut &&
            calDefault.includes('Repeats - ') &&
            calDefault.includes('repeated = right + wrong + fail') &&
            plotRows(calDefault).length >= 5 &&
            hasBars(calDefault) &&
            /^\s*0 \+-+$/m.test(calDefault) &&
            /^\s+1\s+2\s+3\s+4\s/m.test(calDefault) &&
            !/^date\s+day\s+repeated/m.test(calDefault) &&
            tAll > 0 &&
            calDefault.includes(totalOf(`Repeated in ${calNow.toLocaleString('en-US', { month: 'long' })} ${calYear}`)),
          calDefault
        );
        check(
          'stats -c -y: the year as vertical bars by month (Jan..Dec) with the total of the year; -d:YYYY is the same',
          calYearOut === calYearD &&
            hasBars(calYearOut) &&
            /^\s+Jan\s+Feb\s+Mar\s+Apr\s+May\s+Jun\s+Jul\s+Aug\s+Sep\s+Oct\s+Nov\s+Dec$/m.test(calYearOut) &&
            calYearOut.includes(totalOf(`Repeated in ${calYear}`)),
          calYearOut
        );
        check(
          'stats -c -t and -d:DD.MM.YYYY: today as 24 vertical bars by hour, labelled 00 03 ... 21 23, with the total of the day',
          calTodayOut === calDay &&
            hasBars(calDay) &&
            /^\s+00\s+03\s+06\s+09\s+12\s+15\s+18\s+21\s+23$/m.test(calDay) &&
            calDay.includes(calToday) &&
            calDay.includes(totalOf(`Repeated on ${calToday}`)),
          calDay
        );
        const calBad = [
          (await run('stats -c -d:13.2026')).err,
          (await run('stats -c -d:31.04.2026')).err,
          (await run('stats -d:07.2026')).err,
          (await run('stats -c -d:xx')).err,
          (await run('stats -z')).err,
          (await run('stats -c -t -d:22.03.2026')).err,
          (await run('stats -t')).err,
          (await run('stats -y')).err,
          (await run('stats -c -y -d:07.2026')).err,
          (await run('stats -c -t -y')).err,
          (await run('stats -c -d:1969')).err,
        ];
        check(
          'stats -c: a bad date, -d/-t/-y without -c, -t with -d or -y, -y with a month are errors that say why',
          calBad[0].includes('month is from 01 to 12') &&
            calBad[1].includes('April 2026 has 30 days') &&
            calBad[2].includes('needs the calendar') &&
            calBad[3].includes('Bad date') &&
            calBad[4].includes('Unknown option') &&
            calBad[5].includes('can not be used together') &&
            calBad[6].includes('-t needs the calendar') &&
            calBad[7].includes('-y needs the calendar') &&
            calBad[8].includes('-y shows a year') &&
            calBad[9].includes('can not be used together') &&
            calBad[10].includes('year is from 1970'),
          calBad.join(' | ')
        );
        check(
          'stats: the plain stats ends with the hint that stats -c exists, the table is as before',
          logStats.includes('More: stats -c') &&
            logStats.includes('stats -c -y') &&
            logStats.includes('stats -c -t') &&
            logStats.includes('stats -c --date:DD.MM.YYYY') &&
            /^period\s+right\s+wrong/m.test(logStats),
          logStats
        );
        /** status: the dashboard of the deck; reviewed = right + fail (not wrong, not postponed) */
        const stOut = (await run('status LogDir')).out;
        const stLines = stOut.split('\n');
        const stLine = (start: string) => stLines.find((line) => line.trimStart().startsWith(start))?.trim() ?? '';
        await run('mkdir StEmpty');
        const stEmpty = (await run('status StEmpty')).out;
        const stBad = [(await run('status -x')).err, (await run('status LogDir StEmpty')).err];
        check(
          'status: the dashboard of LogDir has the title, the icons, the bars, cards left today, adults with the weakest adult and reviewed = right + fail, without wrong',
          stLines[0] === '  Status \u2014 LogDir' &&
            stLine('\u23f0\ufe0e Next').length > 0 &&
            stLine('\u2630 Today') ===
              `\u2630 Today      \u2750 ${Number(tRight) + Number(tFail)} reviewed (${tRight} right, ${tFail} fail, ${tPost} postponed)` &&
            /^ {2}\u231b\ufe0e Due {8}\d+ \/ \d+ cards?$/m.test(stOut) &&
            /^ {2}\u2630 Today {6}\u2750 \d+ cards? left today \(\d+ due now, \d+ later\)$/m.test(stOut) &&
            /^ {15}[\u25b0\u25b1]{10} \d+%$/m.test(stOut) &&
            /^ {2}\u2b22 Integrity {2}\d+%  \(safe \d+:\d\d:\d\d \/ total \d+:\d\d:\d\d\)$/m.test(stOut) &&
            /^ {15}[\u25b0\u25b1]{10}  at risk \d+:\d\d:\d\d$/m.test(stOut) &&
            /^ {2}\u2b1f Adults {5}\d+ \/ \d+ cards? \(rest > 24h\)$/m.test(stOut) &&
            /^ {15}[\u25b0\u25b1]{10} \d+%(  weakest: (\S+ )?\S+ \d+:\d\d:\d\d \(\d+ fails?\))?$/m.test(stOut) &&
            !/Children|Resting/.test(stOut) &&
            !/wrong|NaN/.test(stOut),
          stOut
        );
        check(
          'status: an empty directory is 0 / 0 cards, integrity 100%, nothing to wait for, no NaN',
          stEmpty.includes('0 / 0 cards') &&
            stEmpty.includes('no cards to wait for') &&
            stEmpty.includes('Integrity  100%') &&
            stEmpty.includes('\u2750 0 cards left today (0 due now, 0 later)') &&
            stEmpty.includes('Adults     0 / 0 cards (rest > 24h)') &&
            !stEmpty.includes('weakest') &&
            stEmpty.includes('\u2750 0 reviewed (0 right, 0 fail, 0 postponed)') &&
            !stEmpty.includes('NaN'),
          stEmpty
        );
        check(
          'status: an unknown flag or two paths are an error that says the usage',
          stBad.every((message) => message.includes('Usage: status [-f|--full] [path]')),
          stBad.join(' | ')
        );
        /** status -f / --full: the dashboard, then the full section (summary + vertical histogram by time ranges) */
        const stFull = (await run('status -f LogDir')).out;
        const stFullLong = (await run('status --full LogDir')).out;
        const stFullEmpty = (await run('status -f StEmpty')).out;
        const stFullBad = [
          (await run('status -f -x')).err,
          (await run('status --terms')).err,
          (await run('status -f LogDir StEmpty')).err,
          (await run('status -f:1')).err,
        ];
        const stFullLines = stFull.split('\n');
        const stChart = stFullLines.filter((line) => /^ {2} *\d+ \|/.test(line));
        const stBase = stFullLines.findIndex((line) => /^ +\+-{63,}$/.test(line));
        const stRanges = ['<7d', '7-30d', '1-3m', '3-6m', '6-12m', '1-2y', '2-3y', '3-5y', '>5y'];
        const stCounts = (stFullLines[stBase + 2] ?? '').trim().split(/\s+/);
        check(
          'status -f: the usual dashboard, then the summary and a vertical histogram of the 9 time ranges with the counts under the labels; --full is -f; bare status has no full section',
          stFull.startsWith(stOut.split('\n').slice(0, 3).join('\n')) &&
            stFull.includes('Full state (by rest)') &&
            /^ {2}Total cards {3}\d+$/m.test(stFull) &&
            /^ {2}Children {6}\d+ \(rest <= 24h\)$/m.test(stFull) &&
            /^ {2}Adults {8}\d+ \(rest > 24h\)$/m.test(stFull) &&
            /^ {2}Median rest {3}\d+\.\dd$/m.test(stFull) &&
            /^ {2}Mean rest {5}\d+\.\dd$/m.test(stFull) &&
            /^ {2}Peak {10}\S+ {2}(<1|\d+)% \(\d+\)$/m.test(stFull) &&
            stChart.length === 14 &&
            stBase === stFullLines.lastIndexOf(stChart[13]) + 1 &&
            (stFullLines[stBase + 1] ?? '').trim().split(/\s+/).join(' ') === stRanges.join(' ') &&
            stCounts.length === 9 &&
            stCounts.every((count) => /^\d+$/.test(count)) &&
            stCounts.reduce((sum, count) => sum + Number(count), 0) === Number(/Total cards {3}(\d+)/.exec(stFull)?.[1]) &&
            stFullLong.slice(stFullLong.indexOf('Full state')) === stFull.slice(stFull.indexOf('Full state')) &&
            !stOut.includes('Full state') &&
            !/NaN|[\u25b0\u25b1]{20}|[\u{1F300}-\u{1FAFF}]/u.test(stFull.slice(stFull.indexOf('Full state'))),
          stFull
        );
        check(
          'status -f: an empty directory has zero totals, no bars, all nine zeros under the labels and no NaN; a bad flag, two paths or a value is the usage error',
          stFullEmpty.includes('Full state (by rest)') &&
            /^ {2}Total cards {3}0$/m.test(stFullEmpty) &&
            /^ {2}Peak {10}-$/m.test(stFullEmpty) &&
            /^ {2}Mean rest {5}0\.0d$/m.test(stFullEmpty) &&
            !stFullEmpty.includes('\u2588') &&
            /^ 0 0 0 0 0 0 0 0 0$/m.test(stFullEmpty.replace(/ {2,}/g, ' ')) &&
            !stFullEmpty.includes('NaN') &&
            stFullBad.every((message) => message.includes('Usage: status [-f|--full] [path]') || message.includes('takes no value')),
          stFullEmpty + stFullBad.join(' | ')
        );
        const stHelp = (await run('help status')).out;
        const stTab = (await shell.complete('status -')).options;
        check(
          'status -f: help names -f|--full, and Tab offers -f and --full',
          stHelp.includes('status [-f|--full] [path]') &&
            stHelp.includes('status -f') &&
            ['-f', '--full'].every((flag) => stTab.includes(flag)),
          stHelp + JSON.stringify(stTab)
        );
        const asideStats = (await run('stats LogDir')).out;
        check(
          'leech: a leech stays in ask and in the queue; find --tags:leech finds it; stats counts it, nothing is put aside',
          asideAsk.out.includes('[LogDir]') &&
            !asideAsk.out.includes('Nothing to repeat') &&
            asideQueue.out.includes('due: 1') &&
            !asideQueue.out.includes('put aside') &&
            asideFind.out.includes(logCard.id) &&
            asideStats.includes('1 leech') &&
            !asideStats.includes('put aside'),
          asideAsk.out + asideQueue.out + asideFind.out + asideStats
        );

        await run('cd LogDir');
        const lsAside = (await run('ls c full')).out;
        await run('cd ..');
        const editSuspended = await run(`edit ${logCard.id} suspended:yes`);
        check(
          'suspended is gone: edit suspended: is an error that changes nothing; ls full has no aside column',
          !/\baside\b/.test(lsAside) &&
            editSuspended.err !== '' &&
            !('suspended' in ((await db.card.get(logCard.id as any)) as Card).spec),
          lsAside + editSuspended.out + editSuspended.err
        );
        /** an old card with spec.suspended (from an old base or csv) is a normal card: counted, asked, in the queue */
        await db.card.update(logCard.id as any, {
          spec: { ...((await db.card.get(logCard.id as any)) as Card).spec, suspended: true } as any,
        });
        await logDue(60 * MIN);
        const oldQueue = await run('queue LogDir');
        const oldAsk = await logAsk(['/exit']);
        check(
          'old spec.suspended is ignored: the card is in the queue and in ask, as a normal one',
          oldQueue.out.includes('due: 1') && oldAsk.out.includes('[LogDir]'),
          oldQueue.out + oldAsk.out
        );
        await logAsk(['/nullify']);
        const notAgain = ((await db.card.get(logCard.id as any)) as Card).spec;
        check(
          'leech: the next fail is counted and the tag stays once, a card with an old suspended key keeps working',
          notAgain.fails === 9 && notAgain.tags?.filter((tag) => tag === 'leech').length === 1,
          JSON.stringify(notAgain)
        );

        const logLines = (await logs()).length;
        await run(`rm ${logCard.id}`);
        check(
          'review log: removing a card removes its lines',
          logLines > 10 && (await db.review.where('card').equals(logCard.id).count()) === 0,
          `${logLines} lines`
        );
        await this.core.touch(['rq', 'ra'], logDir, [0]);
        const rmCard = (await db.card.where('owner').equals(logDir).toArray())[0];
        await this.core.record(rmCard.id, 'right', { prev: Date.now(), next: Date.now() + MIN });
        const rmBefore = await db.review.where('card').equals(rmCard.id).count();
        await run('rmdir LogDir');
        check(
          'review log: rmdir removes the lines of the cards inside',
          rmBefore === 1 && (await db.review.where('card').equals(rmCard.id).count()) === 0,
          `${rmBefore} -> ${await db.review.where('card').equals(rmCard.id).count()}`
        );

        await run('cd /');
        const helpText = (await run('help')).out;
        const missingLine = (command: (typeof COMMANDS)[number]) =>
          !helpText.includes(
            `    · ${command.name} - ${command.description} (type help ${command.name} for more)`
          );
        check(
          'help: one short line per command from the registry, grouped, no examples',
          COMMANDS.every((command) => !missingLine(command)) &&
            ['Navigation', 'Data manipulation', 'Repetition', 'Import and export', 'System', 'Testing and diagnostics'].every(
              (title) => helpText.split('\n').includes(` * ${title}`)
            ) &&
            !helpText.includes('Examples'),
          COMMANDS.filter(missingLine).map((command) => command.name).join()
        );

        const touchHelp = (await run('help touch')).out;
        check(
          'help touch: what it is for, examples and rules',
          touchHelp.trim().startsWith('touch <sides...>') &&
            touchHelp.includes('Why') &&
            touchHelp.includes('Examples') &&
            touchHelp.includes('touch `Un chat` `A cat`') &&
            touchHelp.includes('Notes'),
          touchHelp
        );
        const poor: string[] = [];
        for (const command of COMMANDS) {
          const text = (await run(`help ${command.name}`)).out;
          if (!text.includes(command.usage) || !text.includes('Why') || !text.includes('Examples'))
            poor.push(command.name);
        }
        check('help <command> works for every command in the registry', poor.length === 0, poor.join());
        const stuck = (text: string) =>
          text.split('\n').filter((line) => line !== '' && !line.startsWith(' '));
        check(
          'help: nothing sticks to the left edge: " * Title", then items as "    · item"',
          stuck(helpText).length === 0 &&
            stuck(touchHelp).length === 0 &&
            helpText.includes('\n * Data manipulation\n\n') &&
            helpText.includes('\n    · touch - create a card'),
          [...stuck(helpText), ...stuck(touchHelp)].join(' | ')
        );
        check(
          'help: an unknown command or too many words are errors',
          (await run('help nosuch')).err.includes('No such command') &&
            (await run('help a b')).err.includes('Usage: help')
        );
        check(
          'help: ends with the Planned list and exactly one empty line before the next prompt',
          helpText.endsWith(
            ' * Planned (not implemented yet)\n\n' +
              '    · cp <what> <where> - copy a card or a directory\n' +
              '    · rename <what> <new title> - rename a directory\n\n'
          ) &&
            !helpText.endsWith('\n\n\n') &&
            touchHelp.endsWith('\n\n') &&
            !touchHelp.endsWith('\n\n\n'),
          JSON.stringify(helpText.slice(-160))
        );

        /**
         * The screen: selected text must stay selected, or it can not be copied
         */
        const screen = document.querySelector('.terminal') as HTMLElement | null;
        const box = screen?.querySelector('input') as HTMLInputElement | null;
        const written = Array.from(screen?.querySelectorAll('pre.line') ?? []).find(
          (line) => (line.textContent ?? '').trim() !== ''
        );
        if (screen && box && written) {
          const selection = window.getSelection() as Selection;
          const click = () => screen.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          const press = (init: KeyboardEventInit) =>
            document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));

          /** a mouse selection takes the focus out of the input, and while an input has the
           * focus the browser does not report a selection made elsewhere */
          box.blur();
          selection.removeAllRanges();
          const range = document.createRange();
          range.selectNodeContents(written);
          selection.addRange(range);
          /** a page that is not drawn (a hidden or minimised window) reports no selection at all,
           * so there is nothing to check: say so instead of failing */
          const reportable = selection.toString() !== '';
          click();
          const kept = !reportable || selection.toString() !== '';

          selection.removeAllRanges();
          box.blur();
          click();
          const refocused = document.activeElement === box;

          box.blur();
          press({ key: 'a' });
          const typingGoesToInput = document.activeElement === box;

          box.blur();
          press({ key: 'c', ctrlKey: true });
          const shortcutUntouched = document.activeElement !== box;

          selection.removeAllRanges();
          box.focus();
          check(
            'screen: a click keeps a selection; with none it focuses the input; typing returns to the input, Ctrl+C is left alone',
            kept && refocused && typingGoesToInput && shortcutUntouched,
            `kept: ${kept}, click focuses: ${refocused}, typing: ${typingGoesToInput}, ctrl+c untouched: ${shortcutUntouched}`
          );
          if (!reportable)
            lines.push(
              '  (the selection part of the check above was skipped: the page is not drawn, so the browser reports no selection)'
            );
        }

        /** remove the tree while standing inside it: the session has to step out */
        await run(`cd \`/${TEST_TITLE}/Sub Dir\``);
        /** count what is below root4 at any depth, straight from the database */
        const below: string[] = [];
        for (let level = [root4]; level.length > 0; ) {
          const kids = await db.directory.where('owner').anyOf(level).toArray();
          level = kids.map((kid) => kid.id);
          below.push(...level);
        }
        const insideCards = await db.card.where('owner').anyOf([root4, ...below]).count();
        const removedOut = (await run(`rmdir ${root4}`)).out;
        check(
          'terminal: rmdir removes the whole tree and counts what was inside it',
          removedOut.includes(
            `with ${below.length} inner director${below.length === 1 ? 'y' : 'ies'} ` +
              `and ${insideCards} card${insideCards === 1 ? '' : 's'}`
          ),
          removedOut
        );
        check(
          'terminal: after rmdir of the current directory the session steps out',
          (await run('pwd')).out === '/'
        );
      }

      /**
       * CSV: the pure part of export and import
       */
      const sample = [['a,b', 'say "hi"', 'two\nlines', '😀', '', ' padded '], ['x'], ['', '']];
      check(
        'csv: commas, quotes, line breaks, emoji and empty cells survive a round trip',
        JSON.stringify(parseCsv(toCsv(sample))) === JSON.stringify(sample),
        JSON.stringify(parseCsv(toCsv(sample)))
      );
      check(
        'csv: Windows line breaks, a missing final line break and blank lines are fine',
        JSON.stringify(parseCsv('a,b\r\n\r\nc,d')) === JSON.stringify([['a', 'b'], ['c', 'd']])
      );
      let unclosed = false;
      try {
        parseCsv('a,"b');
      } catch {
        unclosed = true;
      }
      check('csv: an unclosed quote is an error', unclosed);

      /**
       * EXPORT AND IMPORT: a tree with awkward names and progress goes out, is deleted,
       * comes back from the file, and must be the same. The real database is exported
       * as a whole, so only the test's own rows are cut out of the file for the import.
       */
      const ownPath = (path: string) => path === TEST_TITLE || path.startsWith(TEST_TITLE + '/');
      /** the rows of a version 3 file that belong to the test: its directories, their cards, their history */
      const mine = (text: string) => {
        const rows = parseCsv(text).slice(1);
        const dirKeys = new Set(rows.filter((row) => row[0] === 'dir' && ownPath(row[2])).map((row) => row[1]));
        const cardKeys = new Set(rows.filter((row) => row[0] === 'card' && dirKeys.has(row[2])).map((row) => row[1]));
        const own = rows.filter(
          (row) =>
            (row[0] === 'dir' && dirKeys.has(row[1])) ||
            (row[0] === 'card' && cardKeys.has(row[1])) ||
            (row[0] === 'review' && cardKeys.has(row[2]))
        );
        return own.some((row) => row[0] === 'review') ? [...own.filter((row) => row[0] !== 'review'), ['reviews'], ...own.filter((row) => row[0] === 'review')] : own;
      };
      /**
       * rows without file-local keys (they depend on what else is in the database): a directory is
       * its path, a card its path and sides, a review line the card it belongs to
       */
      const canon = (rows: string[][]) => {
        const file = readLayers([['memos', '6'], ...rows]);
        const name = new Map<string, string>();
        file.deck.forEach((row, at) => {
          const key = file.keys[at];
          if (key !== undefined) name.set(key, JSON.stringify([row[1], row.slice(6)]));
        });
        return [
          ...file.deck.map((row) => JSON.stringify(row)),
          ...file.reviews.map((line) => JSON.stringify(['review', line.uid, name.get(line.key), line.at, line.kind, line.rest, line.tip, line.delta])),
        ]
          .sort()
          .join('\n');
      };

      const root5 = String(await this.core.mkdir('/', '🧪', TEST_TITLE, ['Front', 'Back']));
      const verbs = String(
        await this.core.mkdir(root5, '📁', 'Verbs irregular', ['Q', 'A', 'Tip'])
      );
      const verbsDeep = String(await this.core.mkdir(verbs, '📂', 'deep', ['Q', 'A']));
      await this.core.touch(['Un chat, "le" chat', 'A cat\nwith a line break'], root5);
      await this.core.touch(['être', 'to be', 'irregular'], verbs);
      await this.core.touch(['aller', 'to go', ''], verbs);
      await this.core.touch(['q', 'a'], verbsDeep);
      await this.core.touch(['q2', 'a2'], verbsDeep);
      const etre = (await db.card.where('owner').equals(verbs).toArray()).find(
        (card) => card.contents[0] === 'être'
      );
      await db.card.update((etre as any).id, {
        next: 1900000000000,
        prev: 1800000000000,
        spec: { status: [[1], [0], []], qfields: [2], maxInterval: 30 },
      });

      const exported = await this.exchange.exportCsv();
      const before = mine(exported.text);
      check(
        'export: the file has the directories, the cards and the progress',
        before.filter((row) => row[0] === 'dir').length === 3 &&
          before.filter((row) => row[0] === 'card').length === 5 &&
          before.some(
            (row) =>
              row[0] === 'card' &&
              row[3] === '1900000000000' &&
              row[4] === '1800000000000' &&
              row[6].includes('"qfields":[2]')
          ),
        `${before.length} rows`
      );
      check(
        'export: starts with the format row, no BOM',
        exported.text.startsWith(`memos,6,${db.name},`) && !exported.text.startsWith('﻿')
      );
      check(
        'export: the file is named <database>-<date>.csv',
        this.exchange.fileName(new Date(2026, 9, 14)) === `${db.name}-2026-10-14.csv`,
        this.exchange.fileName(new Date(2026, 9, 14))
      );

      const only = toCsv([parseCsv(exported.text)[0], ...before]);
      await this.core.removeDir(root5);
      check('import: setup, the tree is gone before the import', (await this.findTestRoots()).length === 0);

      const dry = await this.exchange.importCsv(only, true);
      check(
        'import --dry-run: reports what would happen and writes nothing',
        dry.dirsCreated === 3 &&
          dry.cardsAdded === 5 &&
          (await this.findTestRoots()).length === 0,
        JSON.stringify(dry)
      );

      const imported = await this.exchange.importCsv(only);
      check(
        'import: creates the directories and the cards',
        imported.dirsCreated === 3 &&
          imported.cardsAdded === 5 &&
          imported.cardsSkipped === 0 &&
          imported.warnings.length === 0,
        JSON.stringify(imported)
      );
      check(
        'import: what comes back equals what went out (names, sides, icons, progress)',
        canon(mine((await this.exchange.exportCsv()).text)) === canon(before)
      );

      const again = await this.exchange.importCsv(only);
      check(
        'import: a second import adds nothing (merge, same cards are skipped)',
        again.dirsCreated === 0 &&
          again.dirsMerged === 3 &&
          again.cardsAdded === 0 &&
          again.cardsSkipped === 5,
        JSON.stringify(again)
      );

      const bad: string[] = [];
      for (const text of ['hello,world\n', 'memos,7\n', 'memos,1\nfoo,bar\n', 'memos,1\ndir,../x,I\n', 'memos,1\ncard,a,1,2\n', 'memos,2\nfoo,bar\n', 'memos,2\ndir,../x,I,\n', 'memos,2\ndir,x,I\n', 'memos,2\ncard,a,1,2,3\n']) {
        try {
          await this.exchange.importCsv(text);
          bad.push(JSON.stringify(text));
        } catch {
          /** expected */
        }
      }
      check('import: refuses files that are not a Memos CSV', bad.length === 0, `accepted: ${bad.join()}`);

      /**
       * PRIORITY: it survives export and import, an old (version 1) file imports as it did,
       * and the schema is v3
       */
      await this.purge(await this.findTestRoots());
      const prioRoot = String(await this.core.mkdir('/', '🧪', TEST_TITLE, ['Front', 'Back']));
      const prioDir = String(await this.core.mkdir(prioRoot, '📁', 'PrioDir', ['Q', 'A']));
      await this.core.touch(['p1', 'a1'], prioDir);
      await this.core.touch(['p2', 'a2'], prioDir);
      const prioCards = await db.card.where('owner').equals(prioDir).toArray();
      await db.directory.update(prioDir as any, { priority: 30 });
      await db.card.update(prioCards[0].id as any, { priority: -4 });
      const prioText = (await this.exchange.exportCsv()).text;
      const prioRows = mine(prioText);
      check(
        'priority export: the cells of a directory and of a card hold it, empty when not set',
        prioRows.some((row) => row[0] === 'dir' && row[2] === `${TEST_TITLE}/PrioDir` && row[4] === '30') &&
          prioRows.some((row) => row[0] === 'dir' && row[2] === TEST_TITLE && row[4] === '') &&
          prioRows.filter((row) => row[0] === 'card' && row[5] === '-4').length === 1 &&
          prioRows.filter((row) => row[0] === 'card' && row[5] === '').length === 1,
        JSON.stringify(prioRows.map((row) => row.slice(0, 6)))
      );
      const prioFile = toCsv([parseCsv(prioText)[0], ...prioRows]);
      await this.core.removeDir(prioRoot);
      await this.exchange.importCsv(prioFile);
      const backRoot = (await this.findTestRoots())[0];
      const backDir = (await this.core.lsdir(String(backRoot), 0)).find((dir) => dir.title === 'PrioDir');
      const backCards = backDir ? await db.card.where('owner').equals(backDir.id).toArray() : [];
      check(
        'priority import: a directory and a card come back with their priority, the other card has none',
        backDir?.priority === 30 &&
          backCards.length === 2 &&
          backCards.filter((card) => card.priority === -4).length === 1 &&
          backCards.filter((card) => card.priority === undefined).length === 1,
        JSON.stringify([backDir?.priority, backCards.map((card) => card.priority)])
      );
      await this.purge(await this.findTestRoots());

      const oldFile = 'memos,1,old,2020-01-01T00:00:00.000Z\ndir,__test__,🧪,Front,Back\ncard,__test__,1,2,"{""status"":[[],[]]}",x,y\n';
      const oldDry = await this.exchange.importCsv(oldFile);
      const oldRoot = (await this.findTestRoots())[0];
      const oldCard = oldRoot ? (await db.card.where('owner').equals(String(oldRoot)).toArray())[0] : undefined;
      check(
        'priority import: a version 1 file (no priority cells) imports as before, nothing has a priority',
        oldDry.dirsCreated === 1 &&
          oldDry.cardsAdded === 1 &&
          oldCard?.contents.join() === 'x,y' &&
          oldCard?.next === 1 &&
          oldCard?.prev === 2 &&
          oldCard?.priority === undefined &&
          (await db.directory.get(String(oldRoot) as any))?.priority === undefined,
        JSON.stringify([oldDry, oldCard])
      );
      await this.purge(await this.findTestRoots());
      check('db: the schema is at version 3 or later (priority)', db.verno >= 3, `v${db.verno}`);

      /**
       * EXPORT OF THE REVIEW LOG: layer 2 of the file (version 3). The history goes out with
       * the cards, the cards are deleted, the file comes back, and stats must say the same
       */
      await this.purge(await this.findTestRoots());
      const xRoot = String(await this.core.mkdir('/', '🧪', TEST_TITLE, ['Front', 'Back']));
      const xDir = String(await this.core.mkdir(xRoot, '📁', 'LogDir', ['Q', 'A']));
      await this.core.touch(['xlog1', 'a1'], xDir);
      await this.core.touch(['xlog2', 'a2'], xDir);
      const xCards = await db.card.where('owner').equals(xDir).toArray();
      const xFirst = xCards.find((card) => card.contents[0] === 'xlog1') as Card;
      const xSecond = xCards.find((card) => card.contents[0] === 'xlog2') as Card;
      await db.card.update(xFirst.id as any, { spec: { ...xFirst.spec, laps: 3, fails: 1, round: 4 } });
      const xNow = Date.now();
      /** two lines share a time: the order of the file must still be the same every time */
      const xLines: [Card, number, 'right' | 'wrong' | 'fail' | 'postpone', number, boolean][] = [
        [xFirst, xNow - 5000, 'wrong', 0, false],
        [xFirst, xNow - 4000, 'right', 7200000, true],
        [xSecond, xNow - 3000, 'right', 60000, false],
        [xFirst, xNow - 3000, 'postpone', 0, false],
        [xSecond, xNow - 1000, 'fail', 0, false],
      ];
      for (const [card, at, kind, rest, tip] of xLines)
        await db.review.add({ card: card.id, at, kind, rest, tip, delta: 0, uid: await freeUid(at) });
      const xStats = async (ids: string[]) =>
        JSON.stringify(periods(await db.review.where('card').anyOf(ids).toArray(), xNow));
      const xIds = (await db.card.where('owner').equals(xDir).toArray()).map((card) => card.id);
      const statsBefore = await xStats(xIds);

      const xOut = await this.exchange.exportCsv();
      const xRows = mine(xOut.text);
      const xReviews = xRows.filter((row) => row[0] === 'review');
      check(
        'export log: layer 2 has the reviews marker and a review row per line, with the exact time',
        xRows.filter((row) => row[0] === 'reviews').length === 1 &&
          xReviews.length === 5 &&
          xOut.reviews >= 5 &&
          xLines.every(([, at]) => xReviews.some((row) => row[3] === String(at))),
        JSON.stringify(xReviews)
      );
      check(
        'export log: review rows are sorted by time, a review has its uid first and names its card by a file key (not an id)',
        xReviews.every((row, at) => at === 0 || Number(xReviews[at - 1][3]) <= Number(row[3])) &&
          xReviews.every((row) => /^c\d+$/.test(row[2]) && !xIds.includes(row[2]) && /^\d+(-\d+)?$/.test(row[1]) && row.length === 8) &&
          new Set(xReviews.map((row) => row[1])).size === xReviews.length &&
          xRows.filter((row) => row[0] === 'card').every((row) => /^c\d+$/.test(row[1]) && /^d\d+$/.test(row[2])),
        JSON.stringify(xRows.slice(0, 3))
      );
      const xBefore = canon(xRows);
      const xFile = toCsv([parseCsv(xOut.text)[0], ...xRows]);

      await this.core.removeDir(xRoot);
      check(
        'import log: setup, the cards and their lines are gone',
        (await db.review.where('card').anyOf(xIds).count()) === 0
      );
      const xDry = await this.exchange.importCsv(xFile, true);
      check(
        'import log: --dry-run counts the lines and writes none',
        xDry.reviewsAdded === 5 && (await this.findTestRoots()).length === 0,
        JSON.stringify(xDry)
      );
      const xBack = await this.exchange.importCsv(xFile);
      const xRootNew = (await this.findTestRoots())[0];
      const xDirNew = await db.directory.where('[owner+title]').equals([xRootNew, 'LogDir']).first();
      const xIdsNew = xDirNew ? (await db.card.where('owner').equals(xDirNew.id).toArray()).map((card) => card.id) : [];
      check(
        'import log: the lines come back on the new card ids, none on the old ones',
        xBack.reviewsAdded === 5 &&
          xBack.reviewsSkipped === 0 &&
          xIdsNew.length === 2 &&
          xIdsNew.every((id) => !xIds.includes(id)) &&
          (await db.review.where('card').anyOf(xIdsNew).count()) === 5 &&
          (await db.review.where('card').anyOf(xIds).count()) === 0,
        JSON.stringify(xBack)
      );
      check(
        'import log: stats before the export equals stats after the import',
        (await xStats(xIdsNew)) === statsBefore,
        `${statsBefore} / ${await xStats(xIdsNew)}`
      );
      check(
        'import log: at, kind, rest and tip come back verbatim, the round of a card too; a second export is the same file',
        canon(mine((await this.exchange.exportCsv()).text)) === xBefore
      );
      if (shell) {
        const xStat = (await shell.capture(`stats ${TEST_TITLE}/LogDir`)).out;
        check(
          'import log: the stats command sees the imported history',
          xStat.includes('all') && /all\s+2\s+1\s+1/.test(xStat),
          xStat
        );
      }

      const xAgain = await this.exchange.importCsv(xFile);
      check(
        'import log: the same file again skips the cards and their lines, stats is not doubled',
        xAgain.cardsAdded === 0 &&
          xAgain.cardsSkipped === 2 &&
          xAgain.reviewsAdded === 0 &&
          xAgain.reviewsSkipped === 5 &&
          (await db.review.where('card').anyOf(xIdsNew).count()) === 5 &&
          (await xStats(xIdsNew)) === statsBefore,
        JSON.stringify(xAgain)
      );

      /**
       * BORN: the birth of a card (spec.born, unix ms) is set by touch and travels in spec.
       * The cards of the round trip above were made by touch, so they must have it, equal to before
       */
      const bornBefore = xCards.map((card) => card.spec.born);
      const bornNew = await db.card.bulkGet(xIdsNew as any);
      const bornAfter = bornNew.map((card) => card?.spec.born);
      check(
        'born: a new card gets spec.born, unix ms of its creation, equal to its prev and next',
        xCards.every(
          (card) =>
            typeof card.spec.born === 'number' &&
            Number.isInteger(card.spec.born) &&
            card.spec.born === card.prev &&
            card.spec.born === card.next &&
            Math.abs(card.spec.born - xNow) < 60_000
        ),
        JSON.stringify(bornBefore)
      );
      check(
        'born: export then import keeps born as it was',
        bornBefore.length === 2 &&
          [...bornBefore].sort().join() === [...bornAfter].sort().join() &&
          xRows.filter((row) => row[0] === 'card' && /"born":\d+/.test(row[6])).length === 2,
        `${bornBefore} / ${bornAfter}`
      );
      check(
        'born: a second import of the same file does not touch the card that is there',
        (await db.card.bulkGet(xIdsNew as any)).map((card) => card?.spec.born).join() === bornAfter.join(),
        `${bornAfter}`
      );
      check(
        'born: a card imported from a file without born stays without it, it is not invented',
        xBack.cardsAdded === 2 &&
          (await (async () => {
            const bareRow = ['card', 'c1', 'd1', '1', '2', '', '{"status":[[],[]]}', 'bq', 'ba'];
            const bareFile = toCsv([
              ['memos', '4', 'old', '2020-01-01T00:00:00.000Z'],
              ['dir', 'd1', '__test__/BornDir', '', '', 'Q', 'A'],
              bareRow,
            ]);
            await this.exchange.importCsv(bareFile);
            const bareDir = (await db.directory.toArray()).find((dir) => dir.title === 'BornDir');
            const bare = bareDir ? await db.card.where('owner').equals(bareDir.id).toArray() : [];
            const kept = bare.length === 1 && bare[0].spec.born === undefined && !('born' in bare[0].spec);
            /** the scratch directory goes at once, so the exports below see only their own cards */
            if (bareDir) await this.core.removeDir(bareDir.id);
            return kept;
          })()),
        'a card without born must stay without it'
      );

      /**
       * DIRECTORY BORN (version 5 of the file): Directory.born, unix ms, set by mkdir, read only.
       * The directories of the round trip above were made by mkdir, so they have it
       */
      const dbNow = Date.now();
      const dbDirs = (await db.directory.toArray()).filter((dir) => dir.title === 'LogDir' || dir.title === TEST_TITLE);
      check(
        'dir born: a new directory gets born, a whole unix ms close to now',
        dbDirs.length >= 2 &&
          dbDirs.every(
            (dir) => Number.isInteger(dir.born) && Math.abs((dir.born as number) - dbNow) < 120_000
          ),
        JSON.stringify(dbDirs.map((dir) => dir.born))
      );
      const dbRows = mine(xOut.text).filter((row) => row[0] === 'dir');
      check(
        'dir born: the export writes it in the dir row (version 6, the cell after the priority)',
        xOut.text.startsWith(`memos,6,`) &&
          dbRows.length >= 2 &&
          dbRows.every((row) => /^\d+$/.test(row[5])),
        JSON.stringify(dbRows.map((row) => row.slice(0, 7)))
      );
      const dbNewDirs = (await db.directory.toArray()).filter((dir) => dir.title === 'LogDir' && dir.owner === String(xRootNew));
      /** the born that was written in the file, before the directories were deleted and imported */
      const dbWritten = dbRows.find((row) => row[2] === `${TEST_TITLE}/LogDir`)?.[5];
      check(
        'dir born: export then import keeps born of the directory as it was',
        dbNewDirs.length === 1 && dbWritten !== undefined && String(dbNewDirs[0].born) === dbWritten,
        `${dbWritten} / ${dbNewDirs.map((dir) => dir.born)}`
      );
      /** rename, icon, priority, sides and mv never touch it */
      const dbDir = dbNewDirs[0];
      const dbBorn = dbDir?.born;
      if (dbDir) {
        const dbOther = String(await this.core.mkdir(String(xRootNew), '📁', 'BornOther', ['A', 'B']));
        const dbOtherBorn = (await db.directory.get(dbOther as any))?.born;
        /** the sides of the other directory: one is renamed, a third is added */
        await this.core.editDirectory(dbOther, [
          { position: 1, value: 'Front' },
          { position: 3, value: 'Extra' },
        ]);
        /** the name, the icon and the priority of the imported one, then it moves into the other */
        await this.core.editDirectory(dbDir.id, [], { icon: '🇫🇷', name: 'LogDirRenamed', priority: 7 });
        await this.core.moveDir(dbDir.id, dbOther);
        const dbAfter = await db.directory.get(dbDir.id as any);
        check(
          'dir born: edit (name, icon, priority, sides) and mv do not change born',
          dbAfter?.born === dbBorn &&
            dbAfter?.title === 'LogDirRenamed' &&
            dbAfter?.priority === 7 &&
            dbAfter?.owner === dbOther &&
            (await db.directory.get(dbOther as any))?.born === dbOtherBorn &&
            typeof dbOtherBorn === 'number',
          JSON.stringify(dbAfter)
        );
        /** back where it was, so what follows sees the directory as before */
        await this.core.moveDir(dbDir.id, String(xRootNew));
        await this.core.editDirectory(dbDir.id, [], { name: 'LogDir' });
        await this.core.removeDir(dbOther);
      }
      /** a file of version 4 (no born cell) and a version 5 one with an empty cell: none is invented */
      const dbV5 = toCsv([
        ['memos', '5', 'new', '2020-01-01T00:00:00.000Z'],
        ['dir', 'd1', `${TEST_TITLE}/BornV5`, '', '', '', 'Q', 'A'],
        ['dir', 'd2', `${TEST_TITLE}/BornHas`, '', '', '1700000000000', 'Q', 'A'],
      ]);
      await this.exchange.importCsv(toCsv([['memos', '4', 'old', '2020-01-01T00:00:00.000Z'], ['dir', 'd1', `${TEST_TITLE}/BornV4`, '', '', 'Q', 'A']]));
      await this.exchange.importCsv(dbV5);
      const dbGet = async (title: string) => (await db.directory.toArray()).find((dir) => dir.title === title);
      check(
        'dir born: an old file (version 4, no born cell) imports without born, none is invented',
        (await dbGet('BornV4')) !== undefined &&
          (await dbGet('BornV4'))?.born === undefined &&
          !('born' in ((await dbGet('BornV4')) as object)) &&
          (await dbGet('BornV5'))?.born === undefined &&
          (await dbGet('BornHas'))?.born === 1700000000000,
        JSON.stringify([await dbGet('BornV4'), await dbGet('BornV5'), await dbGet('BornHas')])
      );
      /** merging into a directory that exists does not replace it: not its born, not its icon */
      const dbBefore = await dbGet('BornHas');
      await this.exchange.importCsv(
        toCsv([
          ['memos', '5', 'new', '2020-01-01T00:00:00.000Z'],
          ['dir', 'd1', `${TEST_TITLE}/BornHas`, '🔥', '9', '1800000000000', 'Q', 'A'],
        ])
      );
      const dbMerged = await dbGet('BornHas');
      check(
        'dir born: importing a directory that is already there leaves it, and its born, as it was',
        dbBefore !== undefined &&
          dbMerged?.born === 1700000000000 &&
          dbMerged?.icon === dbBefore.icon &&
          dbMerged?.priority === dbBefore.priority,
        JSON.stringify([dbBefore, dbMerged])
      );

      /** --no-log: the deck only, the counters of the cards (in spec) stay */
      const xPlain = await this.exchange.exportCsv({ log: false });
      const xPlainRows = mine(xPlain.text);
      check(
        'export --no-log: no reviews marker, no review rows, zero lines reported',
        xPlain.reviews === 0 &&
          !parseCsv(xPlain.text).some((row) => row[0] === 'reviews' || row[0] === 'review') &&
          xPlainRows.filter((row) => row[0] === 'card').length === 2,
        `${xPlain.reviews}`
      );
      await this.core.removeDir(String(xRootNew));
      const xNoLog = await this.exchange.importCsv(toCsv([parseCsv(xPlain.text)[0], ...xPlainRows]));
      const xRoot2 = (await this.findTestRoots())[0];
      const xDir2 = await db.directory.where('[owner+title]').equals([xRoot2, 'LogDir']).first();
      const xCards2 = xDir2 ? await db.card.where('owner').equals(xDir2.id).toArray() : [];
      const xLaps = xCards2.find((card) => card.contents[0] === 'xlog1');
      check(
        'import --no-log file: no history, the counters of the card are kept, stats stays empty',
        xNoLog.cardsAdded === 2 &&
          xNoLog.reviewsAdded === 0 &&
          (await db.review.where('card').anyOf(xCards2.map((card) => card.id)).count()) === 0 &&
          xLaps?.spec.laps === 3 &&
          xLaps?.spec.fails === 1 &&
          xLaps?.spec.round === 4,
        JSON.stringify([xNoLog, xLaps?.spec])
      );
      await this.purge(await this.findTestRoots());

      /** a bad line of the history refuses the whole file: nothing is created, no line is written */
      const xGood = toCsv([parseCsv(xOut.text)[0], ...xRows]);
      const xHead = parseCsv(xGood).slice(0, 1);
      const xDeck = xRows.filter((row) => row[0] === 'dir' || row[0] === 'card');
      const xLog = xRows.filter((row) => row[0] === 'review');
      const xKey = (xDeck.find((row) => row[0] === 'card') as string[])[1];
      /** a version 6 review row: uid, key, at, kind, rest, tip, delta */
      const rv = (...cells: string[]) => ['review', 'bad-uid', ...cells];
      const xBad: [string, string[][]][] = [
        ['unknown card key', [...xDeck, ['reviews'], rv('c99', '1', 'right', '0', '0', '0')]],
        ['bad kind', [...xDeck, ['reviews'], rv(xKey, '1', 'great', '0', '0', '0')]],
        ['bad time', [...xDeck, ['reviews'], rv(xKey, '1.5', 'right', '0', '0', '0')]],
        ['bad rest', [...xDeck, ['reviews'], rv(xKey, '1', 'right', 'x', '0', '0')]],
        ['bad tip', [...xDeck, ['reviews'], rv(xKey, '1', 'right', '0', 'yes', '0')]],
        ['bad delta', [...xDeck, ['reviews'], rv(xKey, '1', 'right', '0', '0', 'x')]],
        ['an empty uid', [...xDeck, ['reviews'], ['review', '', xKey, '1', 'right', '0', '0', '0']]],
        ['a ninth cell in version 6', [...xDeck, ['reviews'], rv(xKey, '1', 'right', '0', '0', '0', 'type')]],
        ['a version 5 row in a version 6 file', [...xDeck, ['reviews'], ['review', xKey, '1', 'right', '0', '0']]],
        ['short row', [...xDeck, ['reviews'], ['review', 'bad-uid', xKey, '1']]],
        ['a card row after reviews', [...xDeck, ['reviews'], ...xLog.slice(0, 1), xDeck[xDeck.length - 1]]],
        ['a good line after a bad one', [...xDeck, ['reviews'], rv(xKey, '1', 'nope', '0', '0', '0'), ...xLog]],
        ['reviews twice', [...xDeck, ['reviews'], ...xLog, ['reviews']]],
        ['a key twice', [...xDeck, xDeck[xDeck.length - 1], ['reviews'], ...xLog]],
        ['a card of an unknown directory key', [['card', 'c1', 'd99', '1', '2', '', '{"status":[[],[]]}', 'a', 'b']]],
      ];
      const xAccepted: string[] = [];
      for (const [name, rows] of xBad) {
        try {
          await this.exchange.importCsv(toCsv([...xHead, ...rows]));
          xAccepted.push(name);
        } catch {
          /** expected */
        }
      }
      check(
        'import log: a bad review row refuses the whole file',
        xAccepted.length === 0,
        `accepted: ${xAccepted.join(', ')}`
      );
      check(
        'import log: after the refusals nothing was created and no line was written',
        (await this.findTestRoots()).length === 0 && (await db.review.where('card').anyOf(xIdsNew).count()) === 0
      );

      check(
        'import log: files of version 1 and 2 still import, with no lines',
        (await this.exchange.importCsv('memos,2,old,2020-01-01T00:00:00.000Z\ndir,__test__,🧪,,Front,Back\ncard,__test__,1,2,,"{""status"":[[],[]]}",x,y\n'))
          .reviewsAdded === 0
      );
      await this.purge(await this.findTestRoots());

      /** the imported copy must go before the next scenario uses the same title */
      await this.purge(await this.findTestRoots());

      /**
       * UNIQUE TITLES
       */
      root3 = String(await this.core.mkdir('/', '🧪', TEST_TITLE, []));
      const same = String(await this.core.mkdir(root3, '📁', 'same', []));
      const other = String(await this.core.mkdir(root3, '📁', 'other', []));
      const inner = String(await this.core.mkdir(other, '📁', 'same', []));
      check(
        'mkdir: the same title is fine in different directories',
        same !== inner && (await db.directory.get(inner as any))?.owner === other
      );

      let rejected = '';
      try {
        await this.core.mkdir(root3, '📁', 'same', []);
      } catch (e: any) {
        rejected = e?.message ?? 'error';
      }
      const twins = await db.directory
        .where('owner')
        .equals(root3)
        .filter((dir) => dir.title === 'same')
        .count();
      check(
        'mkdir: refuses a duplicate title in the same directory',
        rejected !== '' && twins === 1,
        `${twins} dirs titled "same"`
      );

      let rejectedRoot = '';
      try {
        await this.core.mkdir('/', '🧪', TEST_TITLE, []);
      } catch (e: any) {
        rejectedRoot = e?.message ?? 'error';
      }
      check('mkdir: refuses a duplicate title in root too', rejectedRoot !== '');

      const badTitles: string[] = [];
      for (const title of ['..', '.', '', 'a/b']) {
        try {
          await this.core.mkdir(root3, '📁', title, []);
          badTitles.push(JSON.stringify(title));
        } catch {
          /** expected */
        }
      }
      check(
        'mkdir: refuses titles that can not be used in a path',
        badTitles.length === 0,
        `accepted: ${badTitles.join()}`
      );

      /**
       * ID COLLISIONS: force makeId to return ids that are already taken
       * for the first attempts, the real ones are the 3rd one
       */
      await this.core.touch(['first', 'card'], same);
      const firstCard = (await db.card.where('owner').equals(same).toArray())[0];
      const real = this.math.makeId.bind(this.math);
      let attempts = 0;
      (this.math as any).makeId = (length: number) =>
        ++attempts <= 2 ? root3 : real(length);
      let collidedDir = '';
      try {
        collidedDir = String(await this.core.mkdir(root3, '📁', 'collide', []));
      } finally {
        delete (this.math as any).makeId;
      }
      check(
        'ids: mkdir retries when the id is taken',
        collidedDir !== '' &&
          collidedDir !== root3 &&
          attempts === 3 &&
          (await db.directory.get(root3 as any))?.title === TEST_TITLE,
        `attempts: ${attempts}, id: ${collidedDir}`
      );

      attempts = 0;
      (this.math as any).makeId = (length: number) =>
        ++attempts <= 2 ? firstCard.id : real(length);
      try {
        await this.core.touch(['second', 'card'], same);
      } finally {
        delete (this.math as any).makeId;
      }
      const cardsInSame = await db.card.where('owner').equals(same).toArray();
      check(
        'ids: touch retries when the id is taken',
        cardsInSame.length === 2 &&
          attempts === 3 &&
          cardsInSame.some((card) => card.id === firstCard.id && card.contents[0] === 'first'),
        `attempts: ${attempts}, cards: ${cardsInSame.length}`
      );
    } catch (e: any) {
      check('unexpected error', false, e?.message ?? String(e));
    } finally {
      /**
       * CLEANUP: always, even when something above has failed
       */
      await this.purge([root, a, b, deep, root2, stray, root3, root4].filter((id) => id !== ''));
      /** whatever else sits under the reserved title, for example an imported copy after a failure */
      await this.purge(await this.findTestRoots());
      await db.card.bulkDelete(strayCards as any);
      /** the terminal scenario moved around: put the user back where they were */
      this.terminal.setPath(userPath);
      await this.terminal.revalidate();
      const lostFoundId = await this.doctor.findLostFound();
      if (lostFoundIsOurs && lostFoundId !== null) {
        const inside =
          (await db.directory.where('owner').equals(lostFoundId).count()) +
          (await db.card.where('owner').equals(lostFoundId).count());
        if (inside === 0) await db.directory.delete(lostFoundId as any);
      }
      const left = await this.findTestRoots();
      check('cleanup: no test directories left in /', left.length === 0);
    }

    lines.push('');
    lines.push(`${passed} passed, ${failed} failed`);
    return lines.join('\n');
  }

  /**
   * Remove /__test__ left by a previous (probably crashed) run
   */
  public async cleanTest(): Promise<string> {
    const roots = await this.findTestRoots();
    if (roots.length === 0) return 'Nothing to clean';
    await this.purge(roots);
    return `Removed ${roots.length} test director${roots.length === 1 ? 'y' : 'ies'} with all content`;
  }

  /**
   * Test directories in the root, found by reserved title
   */
  private async findTestRoots(): Promise<string[]> {
    const dirs = await db.directory
      .where('owner')
      .equals('/')
      .filter((d) => d.title === TEST_TITLE)
      .toArray();
    return dirs.map((d) => d.id);
  }

  /**
   * Delete given directories and everything below them (dirs and cards).
   * Walks down by owner links, so it works even for orphans whose parent is already gone
   */
  private async purge(ids: string[]) {
    const all = new Set<string>(ids);
    let frontier = [...ids];
    while (frontier.length > 0) {
      const children = await db.directory.where('owner').anyOf(frontier).toArray();
      frontier = children.map((d) => d.id).filter((id) => !all.has(id));
      frontier.forEach((id) => all.add(id));
    }
    const list = [...all];
    await db.card.where('owner').anyOf(list).delete();
    await db.directory.bulkDelete(list as any);
  }
}
