# Proposal

## Why

`status` is a compact dashboard (due, today, integrity, adults). The owner wants a **full**
view of the state of the base — `status -f` / `status --full` (like `ls -f`) — that shows what
the base is made of, the way `stats -c` shows the repetition history as ASCII bars. The
reference is the owner's chart `photo_2026-12-28_11-53-46 (2).jpg`: the cards distributed over
repetition generations (steps x2: `1д, 2д, 4д, ..., 2048д`), with the total, the peak step and
its share, so one sees at a glance where the backbone is (e.g. most cards at 512–1024 days), how
rare long intervals are, and how many weak cards ("children", rest <= 24 h) are in the base.
The owner also asks for average/median interval numbers on the same panel.

## What Changes (owner decisions: C1–C5)

- `status [-f|--full] [path]`: bare `status` stays exactly as it is; with `-f` / `--full` the
  same dashboard is followed by a **full state** section for the same scope.
- The full section shows only: summary + generation histogram (C4 A). Summary: total cards,
  children (`rest <= 24h`), adults (`rest > 24h`), median rest, mean rest, peak generation and
  its share. There are no suspended cards in Memos any more (`remove-suspended`): every card in
  the scope is counted.
- **Generation histogram** (C1): buckets by the nearest power of two of the rest in days:
  `rest < 1d` -> bucket `0`; otherwise `step = 2^round(log2(rest / DAY))` days, labels `1d, 2d,
  4d, 8d, 16d, …, 1024d, 2048d`; everything above the last shown step goes into the last
  bucket. Each bucket shows its count and share.
- **Horizontal ASCII bars** (C2): one line per generation, e.g.
  `1d   ████████ 35% (120)`, monochrome text symbols, no color emoji.
- Only "by steps" — the photo's "По срокам" grouping is postponed (C5).
- `help` (`usage`, `why`, `examples`, `notes`), completion (`-f`, `--full`), `docs/MEMOS.md`,
  `openspec/config.yaml`, in-app `test` and Karma specs follow.

## Capabilities

### New Capabilities
- `status-full`: `status -f` / `status --full` full state of the base and the interval
  generation histogram.

## Out of scope

- No per-directory breakdown, no score/balance, no queue on the panel (C4 A).
- No "by terms" grouping yet (C5).
- No change to `stats -c` (the calendar of repeats), no new data fields, no CSV/Dexie change.
- No new colors or images: monochrome text symbols, same as the rest of `status`.
- Suspended cards are removed by `openspec/changes/remove-suspended/`, not here.
