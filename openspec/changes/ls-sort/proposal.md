# Proposal

## Why

`ls` currently shows only the direct cards of the current directory in database insertion order, sliced
before any ordering (`CoreService.list` uses `offset().limit()`). The owner needs `ls` as an inspection
tool ordered by the same intuition as study urgency: a young card with a short interval should come
before a veteran whose `next` was yesterday relative to a 300-day interval. That measure is the
fraction of one interval already spent overdue: **rotten** (the earlier candidate name "integrity" is
retired).

## What Changes

1. **Pure sorting functions** in a new `repeat/rotten.ts` / `terminal/services/ls-sort.ts`:
   `rottenOf(card, now) = max(0, now - next) / max(next - prev, MIN_INTERVAL)` (0 while not due),
   plus criteria `interval` (`next - prev`), `last-repeat` (`now - prev`), `repeat-in` (`next - now`)
   and `queue` (reuses `dueOrder` + `effectivePriority`, due first, remaining cards after).
2. **New `ls` flags** in the form `ls [d|c|dc] [full|-f] [-all] [-s <criterion[:asc|:desc]>] [page[:size]]`:
   `-s` requires a criterion; default directions are `rotten desc`, `interval desc`, `last-repeat desc`,
   `repeat-in asc`, `queue` fixed; ties break by `id asc`. `-all` removes the card limit and implies
   `-s queue` (an explicit `-s <other>` wins on criterion but still removes the limit).
   `page[:size]` skips `(page - 1) * size` and shows `size` (default 10). All directories are always
   shown with no limit. At `/` only, `ls` lists cards recursively across the whole tree; elsewhere
   only direct cards. Table columns stay as they are.
3. Sorting happens **before** slicing, so `CoreService.list` / `ls` must read all cards of the scope
   into memory, sort, then take the requested slice.
4. `help`, completion, `docs/terminal.md`, in-app `test` and Karma specs follow.

## Capabilities

### New Capabilities
- `ls-sorting`: `rotten` metric, `-s` sorting criteria and directions, `-all`, `page[:size]`,
  root-only recursion, unlimited directories.

## Out of scope

- No `ReviewKind`, no `CardSPEC` field, no CSV version change, no schedule change.
- No new table columns; `needOf` and `dueOrder` stay as they are (used by `ask` and `queue`).
- No GUI, no new dependencies.
