import { DOCUMENT } from '@angular/common';
import { Inject, Injectable } from '@angular/core';

/**
 * Fonts the terminal can use: the name typed in `font <name>`.
 * `default` is the browser's own monospace font. Every other name needs its
 * @font-face and a [data-font] rule in styles.scss
 */
export const FONTS = ['default', 'JetBrainsMono'] as const;
export type Font = (typeof FONTS)[number];

/**
 * Fonts of the emoji, set apart from the text font: `font --emoji:<name>`.
 * `NotoColorEmoji` is the bundled file (the same emoji on every system, the default);
 * `system` leaves the emoji to the fonts of the system
 */
export const EMOJI_FONTS = ['NotoColorEmoji', 'system'] as const;
export type EmojiFont = (typeof EMOJI_FONTS)[number];
export const EMOJI_DEFAULT: EmojiFont = 'NotoColorEmoji';

const STORAGE_KEY = 'memos.font';
const EMOJI_KEY = 'memos.emoji';
const LINE_KEY = 'memos.line';

/** The space between lines is a plain number (the CSS line-height): 1 is tight, 2 is airy */
export const LINE_DEFAULT = 1.25;
export const LINE_MIN = 1;
export const LINE_MAX = 3;

@Injectable({
  providedIn: 'root',
})
export class FontService {
  /**
   * Font of the terminal
   * Works like the theme: the font is a data-font attribute on <html>,
   * the CSS variable --font does the rest, and the choice is remembered
   */
  public current: Font = 'JetBrainsMono';

  /** Font of the emoji (data-emoji on <html>), remembered as `memos.emoji` */
  public emoji: EmojiFont = EMOJI_DEFAULT;

  /** Space between the lines of the terminal (line-height), set by `font line` */
  public line = LINE_DEFAULT;

  constructor(@Inject(DOCUMENT) private document: Document) {
    this.apply(this.load());
    this.applyEmoji(this.loadEmoji());
    this.applyLine(this.loadLine());
  }

  /**
   * Switch the font of the emoji and remember the choice
   */
  public setEmoji(font: EmojiFont) {
    this.applyEmoji(font);
    try {
      localStorage.setItem(EMOJI_KEY, font);
    } catch {
      /** no storage: the choice just won't be remembered */
    }
  }

  /**
   * Find an emoji font by the typed name, ignoring case; `default` is the bundled one
   */
  public findEmoji(name: string | undefined): EmojiFont | undefined {
    if (name?.toLowerCase() === 'default') return EMOJI_DEFAULT;
    return EMOJI_FONTS.find((font) => font.toLowerCase() === name?.toLowerCase());
  }

  /**
   * Set the space between lines and remember it. The caller checks the value with parseLine
   */
  public setLine(line: number) {
    this.applyLine(line);
    try {
      localStorage.setItem(LINE_KEY, String(line));
    } catch {
      /** no storage: the value just won't be remembered */
    }
  }

  /**
   * The typed value as a number, or undefined when it is not a number from LINE_MIN to LINE_MAX.
   * `default` is the standard space; a comma works as a point (1,5)
   */
  public parseLine(text: string | undefined): number | undefined {
    if (text?.toLowerCase() === 'default') return LINE_DEFAULT;
    if (text === undefined || !/^\d+([.,]\d+)?$/.test(text)) return undefined;
    const value = Number(text.replace(',', '.'));
    return value >= LINE_MIN && value <= LINE_MAX ? value : undefined;
  }

  /**
   * Switch the font and remember the choice
   */
  public set(font: Font) {
    this.apply(font);
    try {
      localStorage.setItem(STORAGE_KEY, font);
    } catch {
      /** no storage (private mode, server side): the font just won't be remembered */
    }
  }

  /**
   * Find a font by the typed name, ignoring case: jetbrainsmono works too
   */
  public find(name: string | undefined): Font | undefined {
    return FONTS.find((font) => font.toLowerCase() === name?.toLowerCase());
  }

  private apply(font: Font) {
    this.current = font;
    this.document.documentElement.setAttribute('data-font', font);
  }

  private applyEmoji(font: EmojiFont) {
    this.emoji = font;
    this.document.documentElement.setAttribute('data-emoji', font);
  }

  private loadEmoji(): EmojiFont {
    try {
      return this.findEmoji(localStorage.getItem(EMOJI_KEY) ?? undefined) ?? EMOJI_DEFAULT;
    } catch {
      return EMOJI_DEFAULT;
    }
  }

  private applyLine(line: number) {
    this.line = line;
    this.document.documentElement.style.setProperty('--line', String(line));
  }

  private loadLine(): number {
    try {
      return this.parseLine(localStorage.getItem(LINE_KEY) ?? undefined) ?? LINE_DEFAULT;
    } catch {
      return LINE_DEFAULT;
    }
  }

  private load(): Font {
    try {
      return this.find(localStorage.getItem(STORAGE_KEY) ?? undefined) ?? 'JetBrainsMono';
    } catch {
      /** no storage: the default */
      return 'JetBrainsMono';
    }
  }
}
