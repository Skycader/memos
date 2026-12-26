import { Card } from '../../database/services/db';
import { HOUR } from '../../repeat/schedule';
import { cardBlock, roleOf } from './card-view';
import { cardTable } from './listing';

describe('card-view: show <id>', () => {
  const NOW = new Date(2026, 2, 22, 12, 0).getTime();
  const LONG = 'Ich lese kurz die Nachrichten, und danach gehe ich spazieren';
  const card = (extra: Partial<Card> = {}, spec: Partial<Card['spec']> = {}): Card => ({
    id: 'QLfD',
    owner: 'd',
    contents: [LONG, 'I quickly read the newspaper'],
    prev: NOW - HOUR,
    next: NOW + HOUR,
    spec: { status: [[], []], ...spec },
    ...extra,
  });

  it('prints every side whole, never cut, with its name and its role', () => {
    const lines = cardBlock(card({}, { qfields: [1] }), ['Original', 'Translation'], '/Languages/German', NOW);
    expect(lines[0]).toBe(' * Card QLfD  in /Languages/German');
    expect(lines).toContain(`  Original     [answer]         ${LONG}`);
    expect(lines).toContain('  Translation  [question only]  I quickly read the newspaper');
    expect(lines.join('\n')).not.toContain('…');
  });

  it('names a side that the directory does not name Side N', () => {
    const lines = cardBlock(card({ contents: ['a', 'b', 'c'] }), ['One'], '/x', NOW);
    expect(lines.join('\n')).toContain('Side 2');
    expect(lines.join('\n')).toContain('Side 3');
  });

  it('keeps the line breaks of a side and shows an empty side as (empty)', () => {
    const lines = cardBlock(card({ contents: ['one\ntwo', ''] }), ['A', 'B'], '/x', NOW).join('\n');
    expect(lines).toContain('one\n');
    expect(lines).toMatch(/\n\s+two\n/);
    expect(lines).toContain('(empty)');
  });

  it('tells when the card comes back and its fields', () => {
    const text = cardBlock(
      card({ priority: 5 }, { maxInterval: HOUR, coef: 1.5, laps: 3, fails: 1, tags: ['food'], tip: 'a tip', suspended: true }),
      ['A', 'B'],
      '/x',
      NOW
    ).join('\n');
    expect(text).toMatch(/next\s+in 00:01:00/);
    expect(text).toMatch(/rest\s+00:02:00/);
    expect(text).toMatch(/prio\s+5/);
    expect(text).toMatch(/max\s+00:01:00/);
    expect(text).toMatch(/coef\s+1.5/);
    expect(text).toMatch(/laps\s+3/);
    expect(text).toMatch(/fails\s+1/);
    expect(text).toMatch(/tags\s+#food/);
    expect(text).toMatch(/tip\s+a tip/);
    expect(text).toMatch(/aside\s+yes/);
    expect(cardBlock(card({ next: NOW - 1 }), ['A', 'B'], '/x', NOW).join('\n')).toMatch(/next\s+due/);
  });

  it('roleOf follows spec.qfields', () => {
    expect(roleOf(card({}, { qfields: [0] }), 0)).toBe('[question only]');
    expect(roleOf(card({}, { qfields: [0] }), 1)).toBe('[answer]');
    expect(roleOf(card(), 0)).toBe('[answer]');
  });
});

describe('cardTable: the width of the screen', () => {
  const NOW = 1000000000000;
  const LONG = 'Ich lese kurz die Nachrichten, und danach gehe ich spazieren';
  const cards: Card[] = [
    { id: 'QLfD', owner: 'd', contents: [LONG, 'I quickly read the newspaper'], prev: NOW, next: NOW, spec: { status: [[], []] } },
  ];

  it('without the width of the screen a side is cut at 28 as it always was', () => {
    const text = cardTable(cards, ['Original', 'Translation'], NOW).join('\n');
    expect(text).toContain('…');
    expect(text).not.toContain(LONG);
  });

  it('on a wide screen the text is not cut', () => {
    const lines = cardTable(cards, ['Original', 'Translation'], NOW, false, 140);
    expect(lines.join('\n')).toContain(LONG);
    expect(lines.join('\n')).not.toContain('…');
  });

  it('on a narrow screen the sides share what is left, and a side is never narrower than 12', () => {
    const narrow = cardTable(cards, ['Original', 'Translation'], NOW, false, 60).join('\n');
    expect(narrow).toContain('…');
    for (const line of cardTable(cards, ['Original', 'Translation'], NOW, false, 60)) expect(line.length).toBeLessThanOrEqual(60);
    const tiny = cardTable(cards, ['Original', 'Translation'], NOW, false, 10).join('\n');
    expect(tiny).toContain('…');
  });
});
