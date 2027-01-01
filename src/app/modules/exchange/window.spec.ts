import { DAY } from '../repeat/schedule';
import { inWindow, MONTH, olderThanMonth, parseRange, WHOLE } from './window';

describe('log window (--range, --last-month)', () => {
  const NOW = new Date(2026, 11, 26, 12, 0, 0).getTime();

  it('--range:30 is now back 30 days, up to now', () => {
    const window = parseRange('30', NOW);
    expect(window.from).toBe(NOW - 30 * DAY);
    expect(inWindow(NOW - 30 * DAY, window)).toBeTrue();
    expect(inWindow(NOW - 30 * DAY - 1, window)).toBeFalse();
    expect(inWindow(NOW, window)).toBeTrue();
  });

  it('--range:30:60 is from 60 days ago, up to (not including) 30 days ago', () => {
    const window = parseRange('30:60', NOW);
    expect(inWindow(NOW - 60 * DAY, window)).toBeTrue();
    expect(inWindow(NOW - 60 * DAY - 1, window)).toBeFalse();
    expect(inWindow(NOW - 30 * DAY - 1, window)).toBeTrue();
    expect(inWindow(NOW - 30 * DAY, window)).toBeFalse();
  });

  it('adjacent chunks never share a line, and 0:30 is the last 30 days', () => {
    const recent = parseRange('0:30', NOW);
    const older = parseRange('30:60', NOW);
    for (const at of [NOW, NOW - 29 * DAY, NOW - 30 * DAY, NOW - 45 * DAY, NOW - 60 * DAY, NOW - 61 * DAY])
      expect(inWindow(at, recent) && inWindow(at, older)).toBeFalse();
    expect(recent).toEqual(parseRange('30', NOW));
  });

  it('refuses a missing value, 0, a reversed or an odd range', () => {
    for (const bad of [undefined, '', '0', '60:30', '30:30', '1:2:3', 'x', '-5', '1.5', '30:', ':30', '30 '])
      expect(() => parseRange(bad, NOW)).toThrowError(/Bad range/);
  });

  it('--last-month is the older side: everything before now - 30 days; the last 30 days stay', () => {
    const window = olderThanMonth(NOW);
    expect(MONTH).toBe(30 * DAY);
    expect(inWindow(NOW - 30 * DAY - 1, window)).toBeTrue();
    expect(inWindow(NOW - 30 * DAY, window)).toBeFalse();
    expect(inWindow(NOW, window)).toBeFalse();
  });

  it('no window is the whole log', () => {
    expect(inWindow(0, WHOLE)).toBeTrue();
    expect(inWindow(NOW * 2, WHOLE)).toBeTrue();
  });
});
