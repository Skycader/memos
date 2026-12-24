# Proposal

## Why

The owner tested the idea of `ask flip` and decided it was an unwanted command: there is one
repetition mode, typing the answer. At the same time, side selection in `planRound` must not be
random: a card with two sides should alternate `1→2`, `2→1`, `1→2` …, and a card with three sides
should walk **every ordered pair** (`1→2`, `1→3`, `2→1`, `2→3`, `3→1`, `3→2`), so nothing is left
to chance and both directions are covered.

## What Changes

1. **Deterministic side rotation** in `ask`: replace `Math.random()` in `repeat/schedule.ts`
   (`planRound`) with a cycle over all ordered pairs of askable sides, driven by a counter
   `spec.round` stored on the card (default 0, never reset by `null`). A wrong answer keeps the same
   pair for the next attempt; only a successful answer (`right` / `same`) advances the counter.
2. **Remove `ask flip` completely**: no `flip` argument, no `/show`, `/know`, `/forgot`, no `mode`
   field in `Review`, no `flip` column in `stats`, no `flip` cell in CSV review rows. Record the
   decision so it is not reintroduced.
3. Docs, `help`, in-app `test` and Karma specs follow both changes.

## Capabilities

### New Capabilities
- `side-rotation`: deterministic, stored rotation over all ordered pairs of a card's askable sides.

### Modified Capabilities
- `csv-exchange` (`export-review-log` change): CSV version 4 drops the `mode` cell from `review`
  rows; version 3 stays readable (its seventh cell is ignored).

## Out of scope

- Separate schedules per direction (`original → translation` vs back) stay open (roadmap stage 3,
  `operational-terminal` 6.9); this change only makes the side order deterministic.
- SM-2 / FSRS / grading curves: postponed indefinitely (owner decision 2026-12-24).
- No GUI, no new dependencies.
