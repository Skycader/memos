# Tasks

Format and design: `proposal.md`, `design.md`, `specs/status-full/spec.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

Owner decisions: `Plans/questions.md`, section C; visualization **revised 2027-01-02** to match
`image.png`: vertical ASCII histogram with time-range buckets and y-axis (replacing the
horizontal power-of-two bar list). Summary+histogram only; `-f|--full`; no suspended cards.

## 1. Pure range statistics (`repeat/generations.ts`)

- [x] 1.1 range buckets of `rest` (half-open, `m=30d`, `y=365d`): `<7d`, `7-30d`, `1-3m`, `3-6m`, `6-12m`, `1-2y`, `2-3y`, `3-5y`, `>5y` (last `>= 1825d`); `bucketOf(restMs)` returns the index
- [x] 1.2 `generationsOf(cards)`: counts per all 9 buckets, total, children (`rest <= 24h`), adults (`rest > 24h`), median and mean rest, peak bucket and its share
- [x] 1.3 `renderFull(found)`: summary lines + vertical ASCII histogram (y-axis with numeric ticks ~14 rows, `|` axis, `█` bars, `+---` baseline, labels row, counts row under labels, all 9 buckets, monospace aligned, monochrome, no `NaN` for empty scope)

## 2. `status -f` command

- [x] 2.1 parse `-f` / `--full` before/after the optional path; reject unknown flags / two paths / a value on a flag with `Usage: status [-f|--full] [path]`; Tab completes `-f|--full` once and then a path
- [x] 2.2 `status -f` and `status --full` print the usual dashboard plus the full section; bare `status` is unchanged
- [x] 2.3 `usage`, `why`, `examples`, `notes`; docs (`docs/MEMOS.md`, `docs/terminal.md`, `openspec/config.yaml`) describe the range buckets and the vertical chart with an example

## 3. Tests

- [x] 3.1 Karma specs: bucket boundaries, counts/shares, median/mean, children/adults, peak, empty scope, chart rows/axis/labels/counts alignment, no emoji, no `NaN`
- [x] 3.2 `debug.service.ts` in-app `test`: `status -f` shows dashboard + summary + vertical chart + counts; bad flag usage; bare `status` unchanged; `--full` equals `-f`
- [x] 3.3 Karma green, `npx tsc -p tsconfig.app.json --noEmit` clean
