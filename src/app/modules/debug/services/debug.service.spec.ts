import { TestBed } from '@angular/core/testing';

import { ShellService } from '../../terminal/services/shell.service';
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
      'meta: find #tag finds by tags',
      'ls full: the table of cards has rest, prio',
      'ls: directories and cards are two tables',
      'review log: a wrong answer, then a right one after a tip',
      'ask flip: /show shows the answer',
      'stats: today, 7 days and all',
      'leech: seven fails are only counted',
      'leech: a card put aside is not asked',
      'review log: rmdir removes the lines',
    ])
      expect(report).toContain('✔ ' + name);
    expect(report).toMatch(/\d+ passed, 0 failed/);
  }, 120_000);
});
