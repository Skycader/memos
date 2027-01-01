import { Review, ReviewKind } from '../database/services/db';
import { HOUR, MINUTE } from './schedule';
import {
  bar,
  BAR_WIDTH,
  ADULT_INTERVAL_MS,
  endOfDay,
  integrityOf,
  isAdult,
  nextText,
  renderStatus,
  share,
  statusOf,
  StatusCard,
  weakestOf,
} from './status';

describe('status', () => {
  const now = new Date(2026, 2, 22, 12, 0).getTime();
  /** a card that rested `rest` ms and is due in `due` ms (negative: it is due already) */
  const card = (rest: number, due: number): StatusCard => ({
    prev: now + due - rest,
    next: now + due,
    spec: {},
  });
  /** a card of an old base: it still has the dead key spec.suspended, which nothing reads */
  const legacy = (rest: number, due: number): StatusCard => ({
    ...card(rest, due),
    spec: { suspended: true } as StatusCard['spec'],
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
      expect(text).toContain('⬢ Integrity  100%  (safe 00:00:00 / total 00:00:00)');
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

    it('a card with an old spec.suspended is a normal card: due, with power', () => {
      const found = statusOf([legacy(5 * HOUR, -HOUR), card(5 * HOUR, HOUR)], [], now);
      expect(found.total).toBe(2);
      expect(found.due).toBe(1);
      expect(found.totalPower).toBe(10 * HOUR);
      expect(found.atRiskPower).toBe(5 * HOUR);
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

    it('the two ❐ lines share the exact prefix, so they align in any terminal', () => {
      const lines = renderStatus('/', statusOf([], [], now), now);
      const reviewed = lines.find((line) => line.includes('❐') && line.includes('reviewed')) as string;
      const left = lines.find((line) => line.includes('❐') && line.includes('left today')) as string;
      expect(reviewed.slice(0, reviewed.indexOf('❐'))).toBe(left.slice(0, left.indexOf('❐')));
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

  describe('left today', () => {
    /** 23:59:59.999 of the local day of now */
    const end = new Date(2026, 2, 22, 23, 59, 59, 999).getTime();

    it('endOfDay is the last millisecond of the local day', () => {
      expect(endOfDay(now)).toBe(end);
      expect(endOfDay(end)).toBe(end);
    });

    it('left = due now + later today; a card for tomorrow is not counted', () => {
      const found = statusOf(
        [card(HOUR, -MINUTE), card(HOUR, 0), card(HOUR, HOUR), card(HOUR, 5 * HOUR), card(HOUR, 13 * HOUR)],
        [],
        now
      );
      expect(found.due).toBe(2);
      expect(found.laterToday).toBe(2);
      const text = renderStatus('/', found, now).join('\n');
      expect(text).toContain('❐ 4 cards left today (2 due now, 2 later)');
    });

    it('the border: the last millisecond of the day is today, the next one is tomorrow', () => {
      const last = { prev: end - HOUR, next: end, spec: {} };
      const first = { prev: end, next: end + 1, spec: {} };
      expect(statusOf([last], [], now).laterToday).toBe(1);
      expect(statusOf([first], [], now).laterToday).toBe(0);
      /** exactly now is due now, not later */
      expect(statusOf([card(HOUR, 0)], [], now).laterToday).toBe(0);
    });

    it('cards with an old spec.suspended are counted, due or not', () => {
      const found = statusOf([legacy(HOUR, -MINUTE), legacy(HOUR, HOUR), card(HOUR, 2 * HOUR)], [], now);
      expect(found.due).toBe(1);
      expect(found.laterToday).toBe(2);
      expect(renderStatus('/', found, now).join('\n')).toContain('❐ 3 cards left today (1 due now, 2 later)');
    });

    it('an empty scope is 0 cards left today, no NaN', () => {
      const found = statusOf([], [], now);
      expect(found.laterToday).toBe(0);
      const text = renderStatus('/', found, now).join('\n');
      expect(text).toContain('❐ 0 cards left today (0 due now, 0 later)');
      expect(text).not.toContain('NaN');
    });
  });

  describe('adults and the weakest adult', () => {
    const named = (id: string, rest: number, fails = 0, born?: number, icon?: string): StatusCard => ({
      id,
      prev: now - rest,
      next: now,
      ...(icon ? { icon } : {}),
      spec: { fails, ...(born === undefined ? {} : { born }) },
    });

    it('the threshold is 24 h, named; exactly 24 h is not an adult, nor is rest 0', () => {
      expect(ADULT_INTERVAL_MS).toBe(24 * HOUR);
      const found = statusOf(
        [named('a', 24 * HOUR - 1), named('b', 24 * HOUR), named('c', 24 * HOUR + 1), named('d', 0), named('e', 90 * HOUR)],
        [],
        now
      );
      expect(found.adults).toBe(2);
      expect(isAdult(named('x', 24 * HOUR))).toBeFalse();
      expect(isAdult(named('x', 24 * HOUR + 1))).toBeTrue();
    });

    it('a card with an old spec.suspended counts like any card', () => {
      const old = { ...named('a', 30 * HOUR, 9, 1), spec: { fails: 9, born: 1, suspended: true } as StatusCard['spec'] };
      const found = statusOf([old, named('b', 5 * HOUR)], [], now);
      expect(found.total).toBe(2);
      expect(found.adults).toBe(1);
      expect(found.weakest?.id).toBe('a');
    });

    it('weakest: the shortest rest; with equal rests more fails, then the older, then the id', () => {
      expect(weakestOf([named('a', 2 * HOUR), named('b', HOUR)])?.id).toBe('b');
      expect(weakestOf([named('a', HOUR, 1), named('b', HOUR, 3), named('c', HOUR, 2)])?.id).toBe('b');
      expect(weakestOf([named('a', HOUR, 2, 500), named('b', HOUR, 2, 100)])?.id).toBe('b');
      /** a card with a birth goes before one without */
      expect(weakestOf([named('a', HOUR, 2), named('b', HOUR, 2, 100)])?.id).toBe('b');
      expect(weakestOf([named('b', HOUR, 2, 100), named('a', HOUR, 2, 100)])?.id).toBe('a');
      expect(weakestOf([named('x', 0), named('y', HOUR)])).toEqual({ id: 'x', interval: 0, fails: 0 });
    });

    it('statusOf names the weakest ADULT: a shorter child is never named', () => {
      const found = statusOf([named('kid', 2 * HOUR, 5), named('grown', 25 * HOUR, 1), named('old', 90 * HOUR)], [], now);
      expect(found.weakest).toEqual({ id: 'grown', interval: 25 * HOUR, fails: 1 });
    });

    it('prints the count, the share of the scope and the weakest adult with its rest and fails', () => {
      const list = [named('k8Qm', 25 * HOUR, 3), ...Array.from({ length: 8 }, (_, at) => named('z' + at, 20 * HOUR))];
      const lines = renderStatus('/', statusOf(list, [], now), now);
      expect(lines).toContain('  ⬟ Adults     1 / 9 cards (rest > 24h)');
      expect(lines).toContain('               ▰▱▱▱▱▱▱▱▱▱ 11%  weakest: k8Qm 01:01:00 (3 fails)');
    });

    it('10 adults of 100 cards: a bar at 10%', () => {
      const list = [
        ...Array.from({ length: 10 }, (_, at) => named('a' + at, 48 * HOUR)),
        ...Array.from({ length: 90 }, (_, at) => named('c' + at, 24 * HOUR)),
      ];
      const lines = renderStatus('/', statusOf(list, [], now), now);
      expect(lines).toContain('  ⬟ Adults     10 / 100 cards (rest > 24h)');
      expect(lines.join('\n')).toContain('▰▱▱▱▱▱▱▱▱▱ 10%');
    });

    it('the icon of the directory goes before the id; without an icon only the id', () => {
      const withIcon = renderStatus('/', statusOf([named('k8Qm', 30 * HOUR, 2, undefined, '🇫🇷')], [], now), now).join('\n');
      expect(withIcon).toContain('weakest: 🇫🇷 k8Qm 01:06:00 (2 fails)');
      const without = renderStatus('/', statusOf([named('k8Qm', 30 * HOUR, 2)], [], now), now).join('\n');
      expect(without).toContain('weakest: k8Qm 01:06:00 (2 fails)');
    });

    it('one fail is singular', () => {
      const text = renderStatus('/', statusOf([named('q', 25 * HOUR, 1)], [], now), now).join('\n');
      expect(text).toContain('(1 fail)');
    });

    it('no adults: an empty bar and no weakest, even with cards', () => {
      const lines = renderStatus('/', statusOf([named('w', 2 * HOUR), named('v', 24 * HOUR)], [], now), now);
      expect(lines).toContain('  ⬟ Adults     0 / 2 cards (rest > 24h)');
      const text = lines.join('\n');
      expect(text).toContain('▱▱▱▱▱▱▱▱▱▱ 0%');
      expect(text).not.toContain('weakest');
    });

    it('no cards: 0 / 0, no weakest, no NaN, no Children word', () => {
      const found = statusOf([], [], now);
      expect(found.adults).toBe(0);
      expect(found.weakest).toBeUndefined();
      const text = renderStatus('/', found, now).join('\n');
      expect(text).not.toContain('weakest');
      expect(text).not.toContain('NaN');
      expect(text).not.toContain('Children');
      expect(text).toContain('⬟ Adults     0 / 0 cards (rest > 24h)');
    });

    it('new cards (no rest) are not adults', () => {
      expect(statusOf(cards(3, 0, -MINUTE), [], now).adults).toBe(0);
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
      expect(lines).toContain('  ⌛︎ Due        2 / 20 cards');
      /** the bar is the resting share: 18 of 20 */
      expect(lines).toContain('               ▰▰▰▰▰▰▰▰▰▱ 90%');
      expect(lines).toContain('  ⬢ Integrity  90%  (safe 03:18:00 / total 04:04:00)');
      expect(lines).toContain('               ▰▰▰▰▰▰▰▰▰▱  at risk 00:10:00');
    });

    /** formatSpan is dd:hh:mm: 90 h is 3 days 18 h, 100 h is 4 days 4 h */
    it('says card in the singular; the Next line counts down when nothing is due', () => {
      const lines = renderStatus('/', statusOf([card(HOUR, HOUR)], [], now), now);
      expect(lines).toContain('  ⌛︎ Due        0 / 1 card');
      expect(lines).toContain('  ⏰︎ Next       in 00:01:00');
      /** nothing is due: all of the scope rests */
      expect(lines).toContain('               ▰▰▰▰▰▰▰▰▰▰ 100%');
    });

    it('Due keeps its text due / total; the bar is the resting share: 6 of 328 due is 98%, all due is empty', () => {
      const lines = renderStatus('/', statusOf([...cards(6, HOUR, -MINUTE), ...cards(322, HOUR, HOUR)], [], now), now);
      expect(lines).toContain('  ⌛︎ Due        6 / 328 cards');
      expect(lines).toContain('               ▰▰▰▰▰▰▰▰▰▱ 98%');
      expect(lines.join('\n')).not.toContain('Resting');
      const all = renderStatus('/', statusOf(cards(4, HOUR, -MINUTE), [], now), now);
      expect(all).toContain('  ⌛︎ Due        4 / 4 cards');
      expect(all).toContain('               ▱▱▱▱▱▱▱▱▱▱ 0%');
    });

    it('no cards: the Due bar is empty at 0%, no NaN', () => {
      const lines = renderStatus('/', statusOf([], [], now), now);
      expect(lines).toContain('  ⌛︎ Due        0 / 0 cards');
      expect(lines.join('\n')).not.toContain('NaN');
    });
  });
});

