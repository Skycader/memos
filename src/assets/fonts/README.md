# Fonts

## JetBrains Mono

- File: `JetBrainsMono-Regular.ttf` (regular weight only, which is all the terminal uses)
- Author: JetBrains, https://www.jetbrains.com/lp/mono/
- License: SIL Open Font License 1.1, which allows bundling and redistribution
- Used by the `font JetBrainsMono` command, see `core/services/font.service.ts`
  and the `@font-face` in `src/styles.scss`

## Twemoji (emoji fallback)

- File: `twemoji.ttf` (Mozilla Twemoji COLR/CPAL)
- Source: https://github.com/mozilla/twemoji-colr
- License: font build under Apache-2.0; Twemoji graphics under CC BY 4.0 (attribution required)
- Used as the default emoji fallback in the terminal font stack (`src/styles.scss`), so emoji render consistently across systems. Not a selectable `font` command value (it is not a monospace text font).

To add another text font: put the file here, add an `@font-face` and a `data-font` rule in
`styles.scss`, and add its name to `FONTS` in `font.service.ts`.
