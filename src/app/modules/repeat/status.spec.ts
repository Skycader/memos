import { Review, ReviewKind } from '../database/services/db';
import { HOUR, MINUTE } from './schedule';
import { bar, BAR_WIDTH, integrityOf, nextText, renderStatus, share, statusOf, StatusCard } from './status';

describe('status', () => {
  const now = new Date(2026, 2, 22, 12, 0).getTime();
  /** a card that rested `rest` ms and is due in `due` ms (negative: it is due already) */
  const card = (rest: number, due: number, suspended = false): StatusCard => ({
    prev: now + due - rest,
    next: now + due,
    spec: suspended ? { suspended } : {},
  });
  const cards = (count: number, rest: number, due: number) => Array.from({ length: count }, () => card(rest, due));
  const review = (kind: ReviewKind, at: number): Review => ({ card: 'c1', at, kind, rest: 0, tip: false });

  describe('integrity', () => {
    it('20 cards of 5 h, 2 of them due: total 100 h, at risk 10 h, integrity 90%', () => {
      const found = statusOf([...cards(2, 5 * HOUR, -MINUTE), ...cards(18, 5 * HOUR, HOUR)], [], now);
      expect(found.totalPower).toBe(100 * HOUR);
      expect(found.atRiskPower).toBe(10 * HOUR);
      expect(found.due).toBe(2);
      expect(found.total).toBe(20);
      expect(integrityOf(found)).toBe(90);
    });

    it('no cards: nothing due, nothing at risk, integrity 100%, no NaN', () => {
      const found = statusOf([], [], now);
      expect(found).toEqual(jasmine.objectContaining({ total: 0, due: 0, totalPower: 0, atRiskPower: 0, reviewed: 0 }));
      expect(found.nextAt).toBeUndefined();
      expect(integrityOf(found)).toBe(100);
      const text = renderStatus('/', found, now).join('\n');
      expect(text).not.toContain('NaN');
      expect(text).toContain('0 / 0 cards');
      expect(text).toContain('no cards to wait for');
    });

    it('total power 0 (new cards: no rest) is 100%, due cards or not', () => {
      const found = statusOf(cards(3, 0, -MINUTE), [], now);
      expect(found.due).toBe(3);
      expect(found.totalPower).toBe(0);
      expect(integrityOf(found)).toBe(100);
      const text = renderStatus('/', found, now).join('\n');
      expect(text).not.toContain('NaN');
      expect(text).toContain('Integrity    100%  (safe 00:00:00 / total 00:00:00)');
      expect(text).toContain('at risk 00:00:00');
    });

    it('all due: everything is at risk, integrity 0%', () => {
      const found = statusOf(cards(4, 2 * HOUR, -HOUR), [], now);
      expect(found.due).toBe(4);
      expect(found.atRiskPower).toBe(8 * HOUR);
      expect(integrityOf(found)).toBe(0);
      expect(nextText(found, now)).toBe('due now');
    });

    it('none due: integrity 100%, the next is in dd:hh:mm to the nearest card', () => {
      const found = statusOf([card(HOUR, 3 * HOUR), card(HOUR, 45 * MINUTE)], [], now);
      expect(found.due).toBe(0);
      expect(found.atRiskPower).toBe(0);
      expect(integrityOf(found)).toBe(100);
      expect(nextText(found, now)).toBe('in 00:00:45');
    });

    it('the rounding does not lie: 1 h of 1000 h at risk is 99%, not 100%', () => {
      expect(integrityOf({ totalPower: 1000 * HOUR, atRiskPower: HOUR })).toBe(99);
      expect(integrityOf({ totalPower: 1000 * HOUR, atRiskPower: 0 })).toBe(100);
    });

    it('cards put aside are not due and have no power', () => {
      const found = statusOf([card(5 * HOUR, -HOUR, true), card(5 * HOUR, HOUR)], [], now);
      expect(found.total).toBe(2);
      expect(found.due).toBe(0);
      expect(found.totalPower).toBe(5 * HOUR);
      expect(found.atRiskPower).toBe(0);
      expect(found.nextAt).toBe(now + HOUR);
    });

    it('a card due exactly now is due', () => {
      expect(statusOf([card(HOUR, 0)], [], now).due).toBe(1);
    });
  });

  describe('today reviewed', () => {
    const midnight = new Date(2026, 2, 22, 0, 0).getTime();

    it('reviewed = right + same + fail; wrong and postpone are not reviewed', () => {
      const log = [
        review('right', now - HOUR),
        review('right', now - 2 * HOUR),
        review('same', now - 3 * HOUR),
        review('fail', now - 4 * HOUR),
        review('wrong', now - 5 * HOUR),
        review('wrong', now - 6 * HOUR),
        review('postpone', now - 7 * HOUR),
      ];
      const found = statusOf([], log, now);
      expect(found.reviewed).toBe(4);
      expect(found.right).toBe(3);
      expect(found.fail).toBe(1);
      expect(found.postponed).toBe(1);
      const text = renderStatus('/', found, now).join('\n');
      expect(text).toContain('☰ Today      ❐ 4 reviewed (3 right, 1 fail, 1 postponed)');
      expect(text.toLowerCase()).not.toContain('wrong');
    });

    it('only the local day of now: yesterday is not counted, the start of today is', () => {
      const log = [review('right', midnight - 1), review('right', midnight), review('fail', now)];
      expect(statusOf([], log, now).reviewed).toBe(2);
    });

    it('an empty log is 0 reviewed (0 right, 0 fail, 0 postponed)', () => {
      expect(renderStatus('/', statusOf([], [], now), now).join('\n')).toContain(
        '❐ 0 reviewed (0 right, 0 fail, 0 postponed)'
      );
    });
  });

  describe('bar', () => {
    it('is always the same width and fills in proportion', () => {
      for (const ratio of [0, 0.01, 0.1, 0.23, 0.5, 0.83, 0.99, 1]) expect(bar(ratio).length).toBe(BAR_WIDTH);
      expect(bar(0)).toBe('▱▱▱▱▱▱▱▱▱▱');
      expect(bar(1)).toBe('▰▰▰▰▰▰▰▰▰▰');
      expect(bar(0.5)).toBe('▰▰▰▰▰▱▱▱▱▱');
      expect(bar(0.23)).toBe('▰▰▱▱▱▱▱▱▱▱');
    });

    it('a share above 0 shows one, a share under 100% leaves one empty, a bad number is 0', () => {
      expect(bar(0.001)).toBe('▰▱▱▱▱▱▱▱▱▱');
      expect(bar(0.999)).toBe('▰▰▰▰▰▰▰▰▰▱');
      expect(bar(NaN)).toBe(bar(0));
      expect(bar(5)).toBe(bar(1));
      expect(bar(-1)).toBe(bar(0));
    });

    it('share has no division by zero', () => {
      expect(share(3, 0)).toBe(0);
      expect(share(23, 100)).toBe(23);
      expect(share(1, 3)).toBe(33);
    });
  });

  describe('render', () => {
    it('prints the title with the path, the icons and the numbers of the example', () => {
      const log = [
        ...Array.from({ length: 8 }, () => review('right', now - MINUTE)),
        ...Array.from({ length: 3 }, () => review('wrong', now - MINUTE)),
        review('fail', now - MINUTE),
      ];
      const list = [...cards(2, 5 * HOUR, -MINUTE), ...cards(18, 5 * HOUR, 45 * MINUTE)];
      const lines = renderStatus('/French', statusOf(list, log, now), now);
      expect(lines[0]).toBe('  Status — /French');
      expect(lines).toContain('  ⏰︎ Next       due now');
      expect(lines).toContain('  ☰ Today      ❐ 9 reviewed (8 right, 1 fail, 0 postponed)');
      expect(lines).toContain('  Due          2 / 20 cards');
      expect(lines).toContain('               ▰▱▱▱▱▱▱▱▱▱ 10%');
      expect(lines).toContain('  Integrity    90%  (safe 03:18:00 / total 04:04:00)');
      expect(lines).toContain('               ▰▰▰▰▰▰▰▰▰▱  at risk 00:10:00');
    });

    /** formatSpan is dd:hh:mm: 90 h is 3 days 18 h, 100 h is 4 days 4 h */
    it('says card in the singular; the Next line counts down when nothing is due', () => {
      const lines = renderStatus('/', statusOf([card(HOUR, HOUR)], [], now), now);
      expect(lines).toContain('  Due          0 / 1 card');
      expect(lines).toContain('  ⏰︎ Next       in 00:01:00');
      expect(lines).toContain('               ▱▱▱▱▱▱▱▱▱▱ 0%');
    });
  });
});

