# Fonts

## JetBrains Mono

- File: `JetBrainsMono-Regular.ttf` (regular weight only, which is all the terminal uses)
- Author: JetBrains, https://www.jetbrains.com/lp/mono/
- License: SIL Open Font License 1.1, which allows bundling and redistribution
- Used by the `font JetBrainsMono` command, see `core/services/font.service.ts`
  and the `@font-face` in `src/styles.scss`

## Noto Color Emoji (the emoji font)

- Files: `NotoColorEmoji.0.woff2` ... `NotoColorEmoji.10.woff2` (11 files, 2 MB in all), the woff2 pieces of the
  font as Google Fonts serves them, each with its own `unicode-range` in `src/styles.scss`
- Source: https://fonts.googleapis.com/css2?family=Noto+Color+Emoji (the font: https://github.com/googlefonts/noto-emoji)
- License: SIL Open Font License 1.1, which allows bundling and redistribution
- Used for all emoji (icons of directories, flags), so they look the same on every system. It is the
  default of `font --emoji=NotoColorEmoji`; `font --emoji=system` leaves emoji to the system fonts.
  See `core/services/font.service.ts` (`EMOJI_FONTS`) and the `@font-face` rules in `src/styles.scss`.
- The browser fetches only the pieces whose characters are on the screen (the flags are the biggest, 0.7 MB).
  Not a value of `font --text` (it is not a text font).
- To update: fetch the css above with a modern browser User-Agent, download the woff2 files it lists and
  copy their `unicode-range` into `styles.scss`.

To add another text font: put the file here, add an `@font-face` and a `data-font` rule in
`styles.scss`, and add its name to `FONTS` in `font.service.ts`.
