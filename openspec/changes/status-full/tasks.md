# Tasks

Format and design: `proposal.md`, `design.md`, `specs/status-full/spec.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

Owner decisions: `Plans/questions.md`, section C (closed: nearest power of two `1d..2048d`,
horizontal ASCII bars, `status -f|--full`, summary+histogram only, by steps only; suspended
removed separately in `openspec/changes/remove-suspended/`).

## 1. Pure generation statistics

- [ ] 1.1 `generationOf(restMs)`: bucket `0` for rest < 1 day; else `2^round(log2(days))`, labels `1d`, `2d`, `4d`, ... `1024d`, `2048d`; everything above the last shown step in the last bucket
- [ ] 1.2 `generationsOf(cards)`: counts per bucket, shares, total, children (`rest <= 24h`), adults (`rest > 24h`), median and mean rest, peak bucket and its share; no suspended filtering (no suspended state after `remove-suspended`)
- [ ] 1.3 rendering: summary lines + horizontal ASCII bars (one line per non-empty generation, fixed-width bar, percent and count, right-aligned labels), monochrome UTF-8 symbols only, no color emoji, no `NaN` on an empty scope

## 2. `status -f` command

- [ ] 2.1 parse `-f` / `--full` before the optional path; reject unknown flags / two paths with `Usage: status [-f|--full] [path]`; Tab completes `-f|--full` and a path
- [ ] 2.2 `status -f` and `status --full` print the usual dashboard plus the full section; bare `status` is unchanged
- [ ] 2.3 `usage`, `why`, `examples`, `notes`; the `-f` full section is documented in `docs/MEMOS.md` and `openspec/config.yaml`

## 3. Tests

- [ ] 3.1 Karma specs for `generationOf` boundaries (0, <1d, 1d, 1.4d -> 1d, 3d -> 4d, 2.9d -> 4d, 2048d+), counts, shares, median/mean, children/adults, empty scope
- [ ] 3.2 `debug.service.ts` in-app `test`: `status -f` shows the dashboard + summary + horizontal histogram + children, no NaN; bad flag usage; bare `status` unchanged; `--full` equals `-f`
- [ ] 3.3 Karma green, `npx tsc -p tsconfig.app.json --noEmit` clean
