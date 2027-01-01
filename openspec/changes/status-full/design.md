# Design

## Context

`status` (`terminal/commands/repeat.ts`) reads `core.cardsUnder(owner)`, the review log and now,
and prints `renderStatus` (`repeat/status.ts`). It has no flags except a path; `ls` already uses
`-f` / `--full` for the long form. `repeat/calendar.ts` has a vertical ASCII histogram for
`stats -c`; for this panel the owner chose **horizontal** bars (C2). There is no `suspended`
state any more (`openspec/changes/remove-suspended/`): all cards in the scope are counted.

## Flag and output (C3, C4 A)

- `status [-f|--full] [path]` (boolean flag, no colon; one path at most; anything else is
  `Usage: status [-f|--full] [path]`). `-f` and `--full` are the same.
- Without the flag: output is byte-for-byte what it is today (aside from the Adults change).
- With the flag: the compact dashboard, a blank line, then the full section:
  summary lines (total, children, adults, median, mean, peak) and the horizontal histogram.
- Only summary + histogram (C4 A): no per-directory breakdown, no points, no queue.

## Generation buckets (C1, owner: "точь-в-точь как на картинке")

The photo: cards grouped by repetition generation, steps x2: `1д, 2д, 4д, 8д, 16д, 32д, 64д,
128д, 256д, 512д, 1024д, 2048д`; header `Всего карточек 2 185`, `Пик ступени 1 024 дня`, `Доля
пика 35,4 %`. The owner's example JS computes `step = 2 ** Math.round(log2(days))` (nearest
power of two).

Pure function `generationOf(restMs)`:

- `rest < 1 day`: bucket `0` (new / reset / weak);
- `rest >= 1 day`: `step = 2 ** Math.round(log2(rest / DAY))` days; labels `${step}d` (`1d`,
  `2d`, `4d`, `8d`, `16d`, ..., `1024d`, `2048d`); everything above the last shown step is
  collected in the last bucket.
- Counts and shares are over all cards of the scope (no suspended filtering exists any more).
- The `0` bucket is labelled `0` (it holds the cards without a day of rest).

Summary on the panel: total cards, children (`rest <= 24h`), adults (`rest > 24h`), median
rest, mean rest, peak generation and its share. Median and mean are over all cards in scope,
shown in `dd:hh:mm` (or days/hours for readability).

## Horizontal bars (C2)

One line per generation that has cards (or all generations? — only non-empty buckets plus the
peak; see tests), ASCII/text: bar width fixed (e.g. 10 cells), filled with a monochrome block
character (`█`; the status bars use `▰`/`▱` — the same `bar(ratio)` helper can be reused), then
the percent and the count:

```
  1d  ████████ 35% (120)
  4d  ██ 8% (27)
```

All labels are right-aligned in a monospace font so the bars start in the same column; no color
emoji; empty scope prints zeros / nothing, never `NaN`.

## Tests

- Karma specs for `generationOf` boundaries (0, <1d, 1d, nearest round: 1.4d -> 1d, 3d -> 4d,
  2.9d -> 4d; 2048d+ -> last bucket), counts, shares, median/mean, children (`<= 24h`),
  adults (`> 24h`), empty scope.
- `debug.service.ts` in-app `test`: `status -f` shows the dashboard + summary + horizontal
  histogram + children, no `NaN`; bad flag usage; bare `status` unchanged; `--full` equals `-f`.
- Karma green, `npx tsc -p tsconfig.app.json --noEmit` clean.
