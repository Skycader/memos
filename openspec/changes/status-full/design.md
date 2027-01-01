# Design

## Context

`status` (`terminal/commands/repeat.ts`) reads `core.cardsUnder(owner)`, the review log and now,
and prints `renderStatus` (`repeat/status.ts`). `status -f` / `--full` was first built as a
horizontal bar list with power-of-two buckets (`1d..2048d`); the owner's review (2027-01-02,
`image.png`) says the visualization is wrong and must look like the attached chart: a vertical
ASCII histogram with a y-axis, range buckets and counts under the labels. There is no
`suspended` state any more (`openspec/changes/remove-suspended/`): all cards in the scope are
counted.

## Flag and output (C3, C4 A)

- `status [-f|--full] [path]` (boolean flag, no colon; one path at most; anything else is
  `Usage: status [-f|--full] [path]`). `-f` and `--full` are the same.
- Without the flag: output is byte-for-byte what it is today (aside from the Adults change).
- With the flag: the compact dashboard, a blank line, then the full section:
  summary lines (total, children, adults, median, mean, peak) and the vertical histogram.
- Only summary + histogram (C4 A): no per-directory breakdown, no points, no queue.

## Time-range buckets (like the owner's image)

Reference (`image.png`): header `Всего узлов: 2185 | Средний интервал: 623.5 дн.`; y-axis ticks
`657, 610, 563, …, 47`; bars; baseline `+----…`; labels
`< 7 дн. | 7-30 дн. | 1-3 мес. | 3-6 мес. | 6-12 мес. | 1-2 года | 2-3 года | 3-5 лет | > 5 лет`;
counts under the labels `17, 19, 114, 171, 358, 657, 586, 263, 0`.

Buckets of `rest = next - prev` (ms), half-open `[from, to)`, `MONTH = 30 days`,
`YEAR = 365 days`:

| Label | Range |
|---|---|
| `<7d` | `rest < 7d` |
| `7-30d` | `7d <= rest < 30d` |
| `1-3m` | `30d <= rest < 90d` |
| `3-6m` | `90d <= rest < 180d` |
| `6-12m` | `180d <= rest < 365d` |
| `1-2y` | `365d <= rest < 730d` |
| `2-3y` | `730d <= rest < 1095d` |
| `3-5y` | `1095d <= rest < 1825d` |
| `>5y` | `rest >= 1825d` |

- Labels are in English in the app (`<7d`, `7-30d`, `1-3m`, `3-6m`, `6-12m`, `1-2y`, `2-3y`,
  `3-5y`, `>5y`); the owner's image is Russian only as an illustration.
- All 9 buckets are always printed, with the count of cards of each bucket under its label
  (including `0`).
- Summary keeps: total cards, children (`rest <= 24h`), adults (`rest > 24h`), median rest, mean
  rest (in days with one decimal, like `623.5d`), peak bucket and its share.

## Vertical ASCII histogram

- About 14 rows of height (a constant): the top row equals the largest bucket count (0 when all
  empty); each row's tick label on the left is `round(level)` where `level` steps from the top
  down to the first step (`top / rows`), right-aligned; the axis is `|` for each row; the
  baseline is `+` followed by `-` up to the last bar column.
- Each bucket has a bar column (e.g. 3 chars wide, gap after it) filled from the baseline up to
  its count with `█`, empty above; all bar columns fit in ~60–80 columns.
- Under the baseline: a row of labels (centered under each bar column), then a row of counts
  (right-aligned under the label).
- All monospace-aligned; empty scope prints zeros / no bars, never `NaN`.
- Pure functions (`repeat/generations.ts`): `bucketOf(restMs)`, `generationsOf(cards)` (counts
  per bucket, total, children, adults, median, mean, peak), `renderFull(found)`; the command
  only passes cards.

## Tests

- Karma specs: bucket boundaries (0, 7d-1ms, 7d, 30d, 30d-1ms, 90d, 180d, 365d, 730d, 1095d,
  1825d), counts, shares, median/mean, children (`<= 24h`), adults (`> 24h`), peak, empty
  scope, vertical chart rows/axis/labels/counts alignment, no color emoji, no `NaN`.
- `debug.service.ts` in-app `test`: `status -f` shows the dashboard + summary + vertical chart
  + counts; bad flag usage; bare `status` unchanged; `--full` equals `-f`.
- Karma green, `npx tsc -p tsconfig.app.json --noEmit` clean.
