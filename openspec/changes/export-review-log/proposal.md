# Proposal

## Why

Dexie `version(4)` writes one `review` row per answer in `ask` (`at`, `kind`, `rest`, `tip`, `mode`),
and `stats` reads it, but `export` still reads only `db.directory` and `db.card`. A CSV copy therefore
loses the whole history: after `import` into another browser `stats` shows zero for `today`, `7 days`
and `all`, even though the card counters (`laps`, `fails`, `maxReached`) survive in `spec`. The owner
wants `export` to carry the history as a **second layer of the same .csv**, with a flag to leave it out
when sharing decks without personal review history.

## What Changes

- CSV format **version 3** with two layers in one file:
  1. Layer 1 — the deck (`memos`, `dir`, `card`), each row with a file-local key;
  2. Layer 2 — the history (`reviews` marker followed by `review` rows), linked to layer 1 by key.
- `export` writes both layers by default; `export --no-log` writes layer 1 only.
- `import` reads both layers in one transaction, assigns new ids as before and remaps each `review`
  row's `cardKey` to the newly created card id, so `stats` after import matches `stats` before export.
- `docs/exchange.md`, `help export`, `help import` and `test` (in-app suite + Karma) follow the format.

## Capabilities

### New Capabilities
- `csv-exchange`: CSV version 3 with a deck layer and a review-log layer, `export --no-log`, and
  id-remapping `import` of both layers.

### Modified Capabilities
<!-- None: openspec/specs/ is empty; csv-exchange is new. -->

## Out of scope

- **SM-2 / FSRS / grading curves**: postponed indefinitely by the owner (2026-12-24). The schedule
  stays plain `age * coef` (default `x2`) with `coef`, `maxInterval`, `tip`. The log is exported as
  history for `stats`, not to train a scheduler.
- Settings (theme, font, line space) and a separate JSON backup (`backup` module): still parked, see
  `docs/roadmap.md` stage 4.
- Anki compatibility or sync.
- Backward compatibility with old data is not a goal in this alpha; CSV v1/v2 stay readable only
  because it costs nothing (they simply have no second layer).
