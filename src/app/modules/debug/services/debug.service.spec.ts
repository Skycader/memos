import { TestBed } from '@angular/core/testing';

import { ShellService } from '../../terminal/services/shell.service';
import { exposeMemos } from '../../core/console-api';
import { DebugService } from './debug.service';

describe('DebugService', () => {
  let service: DebugService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(DebugService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  /**
   * The self-test of the `test` command, run by Karma. The Chrome of Karma has its own empty
   * profile, so the IndexedDB of the user is not touched
   */
  it('the self-test of the terminal passes: no failed checks', async () => {
    const shell = TestBed.inject(ShellService);
    /** what AppComponent does at the start of the app: the self-test checks the global, it does not make it */
    exposeMemos();
    /** the check of the line height reads the style of the terminal element, which Karma has not */
    const screen = document.createElement('div');
    screen.className = 'terminal';
    screen.style.lineHeight = 'var(--line)';
    document.body.appendChild(screen);
    let report: string;
    try {
      report = await service.selfTest({
        capture: (line, answers) => shell.capture(line, answers),
        complete: (buffer) => shell.complete(buffer),
      });
    } finally {
      screen.remove();
    }
    /** a failed check with its details: they may take several lines, up to the next check */
    const lines = report.split('\n');
    const failed = lines
      .map((line, at) => ({ line, at }))
      .filter(({ line }) => line.includes('✖'))
      .map(({ at }) => {
        let end = at + 1;
        while (end < lines.length && !/^(✔|✖)/.test(lines[end])) end++;
        return lines.slice(at, end).join('\n');
      });
    expect(failed).toEqual([]);
    expect(report).toContain('✔ nullify: a directory with confirm resets all cards below it and no others');
    expect(report).toContain('✔ nullify: a card is reset at once without a question');
    /** the checks of later stages must really have run, not only not failed */
    for (const name of [
      'priority: German (30) goes before History (20)',
      'priority import: a version 1 file',
      'meta: edit sets max, coef, tip and tags',
      'meta: /nullify is a fail',
      'meta: find --tags:a,b finds by tags',
      'meta: tags:a,b sets exactly these',
      'ask: the old ask r and ask random are errors',
      'font: --text:Name and --emoji:Name set the fonts',
      'ls full: the table of cards has rest, prio',
      'ls: directories and cards are two tables',
      'review log: a wrong answer, then a right one after a tip',
      'no flip: ask takes only a path',
      'rotation: two sides go 1>2, 2>1, 1>2, 2>1',
      'rotation: three sides walk 1>2, 1>3, 2>1, 2>3, 3>1, 3>2',
      'rotation: a question only side is always shown',
      'rotation: a wrong answer, /postpone, /nullify and null keep the round',
      'rotation: /same is a right answer',
      'ls --sort: rotten (r) puts the more rotten first',
      'ls --sort: interval is the longest first by default',
      'ls --sort: last-repeat (last) is now - prev',
      'ls --sort:queue: the order of ask',
      'ls: all 12 directories are listed',
      'ls --sort: a bare --sort, an unknown criterion',
      'ls --page:N:SIZE: 2 cards a page, cut after sorting',
      'ls --all: no limit of cards',
      'ls: no cards at /, only the direct ones in a directory; ls -r lists the cards of the whole tree under it',
      'ls: the first page has all the directories, then 10 cards',
      'ask -r: too many words are refused',
      'ask -r: a right answer keeps prev and next',
      'ask -r: a wrong answer is only a wrong line',
      'ask -r: the side cycle goes on',
      'ask -r: /postpone moves next only',
      'ask -r: review goes through export',
      'ask -r --max: the longest rest first',
      'ask -r --max: a card with fewer audits stays first',
      'ask -r: /nullify is a standard fail',
      'ask -r: the eighth fail is a leech',
      'ask -r: a leech that is due is not audited',
      'ask -r: nothing to audit when every card is due',
      'ask: an official right answer clears review',
      'ask: /same clears review too',
      'null <card>: starts the card over and clears review',
      'null <dir>: clears review of every card',
      'ask -r: help names ask -r',
      'stats: today, 7 days and all',
      'leech: seven fails are only counted',
      'leech: a leech stays in ask and in the queue',
      'suspended is gone',
      'old spec.suspended is ignored',
      'review log: rmdir removes the lines',
      'export log: layer 2 has the reviews marker',
      'export log: review rows are sorted by time',
      'import log: --dry-run counts the lines',
      'import log: the lines come back on the new card ids',
      'import log: stats before the export equals stats after the import',
      'import log: at, kind, rest and tip come back verbatim, the round of a card too',
      'import log: the stats command sees the imported history',
      'import log: the same file again skips the cards and their lines',
      'born: a new card gets spec.born',
      'born: export then import keeps born as it was',
      'born: a second import of the same file does not touch the card',
      'born: a card imported from a file without born stays without it',
      'font --emoji: NotoColorEmoji and system are applied and remembered',
      'font --emoji: the Noto Color Emoji file loads',
      'mkdir 🇩🇪 German Original Translation: the emoji is the icon',
      'mkdir German Original Translation: no icon',
      'mkdir: a one-character title, a bare icon, special characters',
      'ask: /forgot is a fail (due at once, fails + 1, one line of the log) and shows the right answer; /nullify shows no answer',
      'ask: after /forgot the card stays with the whole answer as the gray hint; a wrong retype keeps it, the right one (matches) closes it with one fail only',
      'ask: while the answer is being retyped /same, /postpone and /nullify are refused, nothing more is logged and the schedule stays',
      'ask: /exit while retyping leaves the mode, the fail stays, nothing more is logged',
      'points: a right answer after a rest of 2 days makes it 4',
      'points: a right answer after a tip earns less',
      'points: /same gives the rest the age of the card',
      'points: /nullify loses the whole rest',
      'points: /forgot is the same loss, once',
      'points: a wrong answer and /postpone have delta 0',
      'points: edit next: is a manual line',
      'points: null <card> is a manual line',
      'points: a right answer of ask -r changes no schedule',
      'points: every line has its own uid',
      'stats: income, expense and net columns, and the balance line',
      'import journal: --dry-run counts the lines and writes none',
      'import journal: a log-only file attaches the lines to the cards by id',
      'import journal: the same file twice adds nothing',
      'import journal: a malformed journal refuses the whole file',
      'import journal: a merged file that repeats a line is not refused',
      'export --log-only: the memos row (version 6) and the journal',
      'export --range: the window limits the journal only',
      'export --log-only: an empty window is a file with the memos row only',
      'export: --no-log with --log-only or --range, and a bad --range, are usage errors',
      'clearlog: only the lines of the window go',
      'journal round trip: export --log-only, clear, import restores the lines',
      'clearlog: anything but the word clear cancels',
      'clearlog: --last-month with --range, a bad range and a stray word are usage errors',
      'clearlog --last-month / --range: the question counts the lines',
      'clearlog: the lines of this test are gone again',
      'tab: export completes --no-log, --log-only and --range:',
      'window.memos: db is the app Dexie (directory, card, review), a chain returns the rows, Dexie and the helpers are there',
      'window.memos.help: a function, consoleHelp(ls) has the usage, the whole reference lists every command, help never throws',
      'window.memos: the banner names window.memos, db, helpers and memos.help()',
      'window.memos: helpers.intervalOf and generationOf give what the core gives',
      'ask: /help lists /forgot, Tab completes it, the mode commands name it',
      'show <id>: every side whole (no dot dot dot), the name and the role of each side, the schedule; from any directory',
      'show: a directory id, no id, two ids and an unknown id are errors that say why',
      'edit N:? makes a side question only and keeps its value; N:! takes it off and keeps the value',
      'edit N:?text, N:!text, N:??text, N:!!text and a plain N:text set the value and the role (a plain edit takes question only off)',
      'edit: 2: empties the side; several sides and a field at once; not every side can be question only; a place past the end is an error',
      'help edit: describes 2:? and 2:! and no longer says that the marks stay',
      'cd NAME: from anywhere to the only directory with that title (or id); two with the same title are an error that lists both; a name in the current directory wins; an absolute path and the names after the first are not searched for',
      'rm <card id>: removes the card from any directory, also one far from where you stand',
      'terminal: mkdir says directory added and the id of the new directory (chips)',
      'terminal: touch says Card added and the id of the new card (chips)',
      'mkdir: help names the icon and the rules of a title',
      'ls: the icon of a directory is a column of its own',
      'tab: cd, rmdir, rm -rf, mv (second word), ask, stats and null complete a directory',
      'tab: a directory is not offered where a card is taken',
      'stats -c: this month as vertical bars by day',
      'stats -c -y: the year as vertical bars by month',
      'stats -c -t and -d:DD.MM.YYYY: today as 24 vertical bars by hour',
      'stats -c: a bad date, -d/-t/-y without -c, -t with -d or -y, -y with a month are errors',
      'stats: the plain stats ends with the hint that stats -c exists',
      'status: the dashboard of LogDir has the title, the icons, the bars, cards left today, adults with the weakest adult and reviewed = right + fail, without wrong',
      'status: an empty directory is 0 / 0 cards, integrity 100%, nothing to wait for, no NaN',
      'status -f: the usual dashboard, then the summary and a vertical histogram of the 9 time ranges',
      'status -f: an empty directory has zero totals, no bars',
      'status -f: help names -f|--full',
      'status: an unknown flag or two paths are an error that says the usage',
      'dir born: a new directory gets born',
      'dir born: the export writes it in the dir row',
      'dir born: export then import keeps born of the directory',
      'dir born: edit (name, icon, priority, sides) and mv do not change born',
      'dir born: an old file (version 4, no born cell) imports without born',
      'dir born: importing a directory that is already there leaves it',
      'rm -rf <title>: removes the directory',
      'rm -rf <id>: removes a directory by its id',
      'rm -rf: the id of a card is not a directory, the card stays',
      'rm -rf: no argument, two arguments and an unknown flag are errors',
      'rm <card id> without a flag works as before',
      'rm -rf: removing the directory we stand in steps the session out',
      'tab: rm -rf completes the title and the id of a directory',
      'export --no-log: no reviews marker',
      'import --no-log file: no history, the counters of the card are kept',
      'import log: a bad review row refuses the whole file',
      'import log: after the refusals nothing was created',
      'import log: files of version 1 and 2 still import',
    ])
      expect(report).toContain('✔ ' + name);
    expect(report).toMatch(/\d+ passed, 0 failed/);
  }, 120_000);
});
