# Proposal

## Why

The terminal has to be good enough to learn from every day (for example German) without a UI: see the
size of the queue before entering `ask`, reset cards for a test, put one topic before another, tune
single cards, and keep a record of how the repetition goes. The source of the decisions is
`Plans/operational-plan.md` (kept as the long text: why, behaviour, formats); this change is its
**checklist**: what is done and what is not.

## What Changes

Five stages, in the order they were built:

1. **`queue` (`que`)**: how many cards are due, `full` / `N` tables, read only, the same order as `ask`.
2. **`nullify` (`null`)**: start a card over; a directory only after the word `confirm`.
3. **Priority** of directories and cards (a z-index: the bigger the earlier, inherited down the tree).
4. **Meta fields of a card**: `max`, `coef`, `tip`, `tags`, counters `laps`, `fails`, `maxReached`; `find #tag`.
5. **Review log, leeches and modes**: the `review` table, `stats`, `ask flip`, leeches put aside.

Also done on the way (asked by the owner): `ls` and `find` print aligned tables, `ls full` shows the meta
fields, the in-app `test` runs under Karma (`debug.service.spec.ts`).

## Out of scope

- Compatibility with old data and old CSV files is **not** a goal in this alpha (owner's decision, 2026-12-24);
  what is still read (CSV version 1, a missing `priority` means "inherit") stays only because it costs nothing.
- Anki compatibility, sync, a GUI.

## Impact

- Code: `modules/repeat/` (`queue.ts`, `meta.ts`, `stats.ts`, `schedule.ts`), `modules/terminal/commands/`
  (`repeat.ts`, `edit.ts`, `navigation.ts`, `inspect.ts`), `modules/terminal/services/` (`table.ts`, `listing.ts`, `edits.ts`),
  `modules/database/` (Dexie v3 `priority`, v4 `review`), `modules/exchange/` (CSV version 2).
- Docs: `docs/terminal.md`, `docs/exchange.md`, `docs/architecture.md`, `docs/roadmap.md`.
