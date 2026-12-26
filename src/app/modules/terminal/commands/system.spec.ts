import { CommandContext } from './command';
import { EMOJI_DEFAULT, EmojiFont, Font } from '../../core/services/font.service';
import { font, parseFontArgs } from './system';

/** `font` on a fake context: a recorder instead of the document and the localStorage */
function fake() {
  const state = { text: 'default' as Font, emoji: EMOJI_DEFAULT as EmojiFont, line: 1.25 };
  const out: string[] = [];
  const ctx = {
    out: (text: string) => out.push(text),
    font: {
      get current() {
        return state.text;
      },
      get emoji() {
        return state.emoji;
      },
      get line() {
        return state.line;
      },
      set: (value: Font) => (state.text = value),
      setEmoji: (value: EmojiFont) => (state.emoji = value),
      setLine: (value: number) => (state.line = value),
      parseLine: (value: string) => (/^\d+([.,]\d+)?$/.test(value) ? Number(value.replace(',', '.')) : undefined),
      find: (name?: string) => (['default', 'JetBrainsMono'] as Font[]).find((f) => f.toLowerCase() === name?.toLowerCase()),
      findEmoji: (name?: string) =>
        name?.toLowerCase() === 'default'
          ? EMOJI_DEFAULT
          : (['NotoColorEmoji', 'system'] as EmojiFont[]).find((f) => f.toLowerCase() === name?.toLowerCase()),
    },
  } as unknown as CommandContext;
  return { ctx, state, out };
}

describe('font', () => {
  it('parseFontArgs: a bare name is the text font, the flags name the two fonts', () => {
    expect(parseFontArgs(['JetBrainsMono'])).toEqual({ text: 'JetBrainsMono' });
    expect(parseFontArgs(['--text=JetBrainsMono'])).toEqual({ text: 'JetBrainsMono' });
    expect(parseFontArgs(['--emoji=system'])).toEqual({ emoji: 'system' });
    expect(parseFontArgs(['--emoji', 'system'])).toEqual({ emoji: 'system' });
    expect(parseFontArgs(['--text=default', '--emoji=NotoColorEmoji'])).toEqual({
      text: 'default',
      emoji: 'NotoColorEmoji',
    });
    expect(parseFontArgs(['--emoji=system', 'JetBrainsMono'])).toEqual({ text: 'JetBrainsMono', emoji: 'system' });
  });

  it('parseFontArgs refuses an unknown flag, a flag twice, a flag without a name, two bare names', () => {
    expect(() => parseFontArgs(['--size=3'])).toThrowError(/Unknown option "--size=3"/);
    expect(() => parseFontArgs(['--emoji=a', '--emoji=b'])).toThrowError(/given twice/);
    expect(() => parseFontArgs(['--text=a', 'b'])).toThrowError(/given twice/);
    expect(() => parseFontArgs(['--emoji='])).toThrowError(/needs a name/);
    expect(() => parseFontArgs(['--emoji'])).toThrowError(/needs a name/);
  });

  it('a bare name changes the text font only, the emoji font stays', () => {
    const { ctx, state, out } = fake();
    state.emoji = 'system';
    font.run(['JetBrainsMono'], ctx);
    expect(state).toEqual(jasmine.objectContaining({ text: 'JetBrainsMono', emoji: 'system' }));
    expect(out).toEqual(['Font: JetBrainsMono']);
  });

  it('--emoji changes the emoji font only; --text and --emoji together change both', () => {
    const one = fake();
    one.state.text = 'JetBrainsMono';
    font.run(['--emoji=system'], one.ctx);
    expect(one.state).toEqual(jasmine.objectContaining({ text: 'JetBrainsMono', emoji: 'system' }));
    expect(one.out).toEqual(['Emoji: system']);

    const both = fake();
    font.run(['--text=JetBrainsMono', '--emoji=system'], both.ctx);
    expect(both.state).toEqual(jasmine.objectContaining({ text: 'JetBrainsMono', emoji: 'system' }));
    expect(both.out).toEqual(['Font: JetBrainsMono\nEmoji: system']);
  });

  it('--emoji=default is the bundled Noto Color Emoji; names ignore case', () => {
    const { ctx, state } = fake();
    state.emoji = 'system';
    font.run(['--emoji=default'], ctx);
    expect(state.emoji).toBe('NotoColorEmoji');
    font.run(['--emoji=SYSTEM', '--text=jetbrainsmono'], ctx);
    expect(state).toEqual(jasmine.objectContaining({ text: 'JetBrainsMono', emoji: 'system' }));
  });

  it('a wrong name changes nothing, not even the other font of the same command', () => {
    const { ctx, state } = fake();
    expect(() => font.run(['--text=JetBrainsMono', '--emoji=comic'], ctx)).toThrowError(/There is no emoji font "comic"/);
    expect(() => font.run(['--text=comic'], ctx)).toThrowError(/There is no text font "comic"/);
    expect(state).toEqual(jasmine.objectContaining({ text: 'default', emoji: 'NotoColorEmoji' }));
  });

  it('without arguments it shows both fonts and what is available; line works as before', () => {
    const { ctx, state, out } = fake();
    font.run([], ctx);
    expect(out[0]).toContain('Font: default');
    expect(out[0]).toContain('Emoji: NotoColorEmoji');
    expect(out[0]).toContain('Available: default, JetBrainsMono');
    expect(out[0]).toContain('Emoji available: NotoColorEmoji, system');
    font.run(['line', '1,5'], ctx);
    expect(state.line).toBe(1.5);
    expect(() => font.run(['line', 'wide'], ctx)).toThrowError(/Usage: font line/);
  });

  it('Tab completes the names, the flags and the values after them', async () => {
    const { ctx } = fake();
    const tab = async (partial: string, before: string[] = []) =>
      (await (font.complete as NonNullable<typeof font.complete>)(partial, ctx, before)).sort();
    expect(await tab('J')).toEqual(['JetBrainsMono']);
    expect(await tab('--')).toEqual(['--emoji=', '--text=']);
    expect(await tab('--e')).toEqual(['--emoji=']);
    expect(await tab('--emoji=')).toEqual(['--emoji=NotoColorEmoji', '--emoji=default', '--emoji=system']);
    expect(await tab('--emoji=No')).toEqual(['--emoji=NotoColorEmoji']);
    expect(await tab('--text=J')).toEqual(['--text=JetBrainsMono']);
    expect(await tab('N', ['--emoji'])).toEqual(['NotoColorEmoji']);
    expect(await tab('--', ['--emoji=system'])).toEqual(['--emoji=', '--text=']);
  });

  it('usage and examples name both flags', () => {
    expect(font.usage).toContain('--text=');
    expect(font.usage).toContain('--emoji=');
    expect(font.examples.some((example) => example.startsWith('font --emoji=NotoColorEmoji'))).toBeTrue();
  });
});

