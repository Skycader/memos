# Proposal

## Why

`status` is a compact dashboard (due, today, integrity, adults). The owner wants a **full**
view of the state of the base — `status -f` / `status --full` (like `ls -f`) — that shows what
the base is made of, the way `stats -c` shows the repetition history as ASCII bars. The owner's
reference is the attached chart (`image.png`, 2027-01-02): a **vertical ASCII histogram** with a
y-axis of counts, bars, range labels under them and counts under the labels, and a header
`Total: 2185 | Mean interval: 623.5d`. Buckets are time ranges:
`<7d, 7-30d, 1-3m, 3-6m, 6-12m, 1-2y, 2-3y, 3-5y, >5y`.

## What Changes (owner decisions: C1–C5, revised 2027-01-02)

- `status [-f|--full] [path]`: bare `status` stays exactly as it is; with `-f` / `--full` the
  same dashboard is followed by a **full state** section for the same scope.
- The full section shows only: summary + histogram (C4 A). Summary: total cards, children
  (`rest <= 24h`), adults (`rest > 24h`), median rest, mean rest, peak bucket and its share.
  There are no suspended cards any more (`remove-suspended`): every card in the scope is counted.
- **Vertical ASCII histogram** (like the attached image):
  - buckets are time ranges of the rest (`next - prev`): `<7d`, `7-30d`, `1-3m`, `3-6m`,
    `6-12m`, `1-2y`, `2-3y`, `3-5y`, `>5y` (half-open ranges, `1m = 30d`, `1y = 365d`);
  - all 9 buckets are labelled, with the count of cards printed under each label;
  - a y-axis on the left with numeric tick labels (about 14 rows, top = the largest count);
  - vertical bars (`█`) on a baseline `+---...`, monochrome text, no color emoji;
  - empty scope: zeros / no bars, no `NaN`.
- Only this grouping (no "by steps" now; the owner's "как на картинке" replaced the earlier
  `1d..2048d` decision).
- `help` (`usage`, `why`, `examples`, `notes`), completion (`-f`, `--full`), `docs/MEMOS.md`,
  `openspec/config.yaml`, in-app `test` and Karma specs follow.

## Capabilities

### New Capabilities
- `status-full`: `status -f` / `status --full` full state of the base and the time-range
  vertical histogram.

## Out of scope

- No per-directory breakdown, no score/balance, no queue on the panel (C4 A).
- No second grouping mode (only the range histogram shown in the owner's image).
- No change to `stats -c` (the calendar of repeats), no new data fields, no CSV/Dexie change.
- No new colors or images: monochrome text symbols, same as the rest of `status`.
- Suspended cards are removed by `openspec/changes/remove-suspended/`, not here.
