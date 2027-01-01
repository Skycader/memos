# Design

## Context

- `exchange/layers.ts` writes CSV version 5: `memos` header, `dir` rows, `card` rows (each with a
  file-local key `d1`, `c1`, ...), then `reviews` marker and `review,<cardKey>,<at>,<kind>,<rest>,<tip>`
  rows. `export --no-log` leaves the whole layer 2 out. `import` reads both layers and remaps
  `cardKey` to new ids.
- `db.review` (Dexie v4) stores one row per answer/postpone: `{ card: string; at: number; kind:
  ReviewKind; rest: number; tip: boolean }`, indexed by `card` and `at`. `stats`, `status` and the
  calendar read it; card specs hold the durable numbers `laps`, `fails`, `maxReached`,
  `spec.review`, `spec.round`, `born`.
- The owner thinks of the CSV as a workbook with two **books**: book 1 = deck (layer 1), book 2
  = journal (layer 2).

## Three export modes

| Command | Book 1 (deck) | Book 2 (journal) |
|---|---|---|
| `export` | full | full |
| `export --no-log` | full | empty (no `reviews` marker) |
| `export --log-only` (owner decision) | **empty** (no `dir`/`card` rows, only the `memos` header) | full (`reviews` + `review` rows) |

`--no-log` and `--log-only` are mutually exclusive; any other argument gives
`Usage: export [--no-log|--log-only] [--range:<days>[:<days>]]`. Tab completes them.

## Time window: `--range:<days>[:<days>]` and `--last-month`

One pure helper parses and resolves a window from `now`:

| Form | Window (by `at` = review time) | Meaning |
|---|---|---|
| `--range:D` | `at >= now - D * DAY` (up to now) | today back D days (e.g. `--range:30` = last month) |
| `--range:A:B` | `now - B * DAY <= at < now - A * DAY` | from B days ago to A days ago (`--range:30:60` = the month from -60 to -30 days) |

- `D`, `A`, `B` are whole non-negative integers; `B > A`; anything else is a usage error
  (`--range:0:30` is allowed and equals the last 30 days).
- Windows are half-open on the older boundary (`at >= now - B*DAY`), so adjacent chunks
  (`--range:30:60` and `--range:0:30`) never share a review line.
- `--last-month` means the last 30 days from now (`now - 30 * DAY`), the same constant `MONTH =
  30 * DAY`; it is not a calendar month.
- `export`: `--range` limits the journal layer (book 2) to the window; valid with bare `export`
  (deck + windowed journal) and `export --log-only`; with `--no-log` it is a usage error
  (nothing to limit). No `--range` = whole journal.
- `clearlog`: `--last-month` clears rows **older** than the window (`at < now - 30 * DAY`), i.e.
  keeps the last 30 days; `--range:<...>` clears the rows **inside** the same window the export
  selects; no flag clears all. `--last-month` and `--range` are mutually exclusive.

## Portable unique id of a review line (CSV version 6)

- `Review` gains `uid: string` — a portable unique id of the transaction. Proposed format: the
  Unix milliseconds of the event as a decimal string (`at`); if a row with that uid already
  exists in the database, append `-2`, `-3`, ... so it stays unique (`1766576400123`,
  `1766576400123-2`). The exact suffix is an implementation detail as long as it is stable and
  unique.
- Dexie **version 6**: `review: '++id, card, at, &uid'` (unique index). The migration fills
  `uid` for every existing row from its `at` (and auto-increment id if needed for duplicates).
  `CoreService.logReview` / `record` sets `uid` when writing a new line.
- CSV **version 6**: the `review` row gets a `uid` cell and (from `points-journal`) a `delta`
  cell: `review,<uid>,<cardKey>,<at>,<kind>,<rest>,<tip>,<delta>`; the kind set includes
  `manual` (a hand-made reschedule) from `points-journal`.
  Reading: versions 1–5 are still read; their `review` rows have no `uid` and get a generated
  one on import (`<at>-<new card id>-<n>`, unique), and no `delta` (0), so re-importing the same
  old file is still stopped by the duplicate-card rule as before.
- `cardKey` in the journal:
  - full export / `--no-log`: file-local card key (`c1`, ...) as today;
  - `--log-only`: the card's **database id** (there are no `card` rows to define local keys).

## Import of a `--log-only` file

- The deck layer is empty, so `import` does not create directories or cards; it reads the
  journal layer and attaches each line to the existing card by `cardKey` (= card id).
- **Deduplication by `uid`:** a review line whose `uid` is already in `db.review` is skipped
  and counted. So importing the same file twice, or a merged file that repeats lines from two
  exports, never duplicates history.
- A line whose `uid` is new but whose card id is not in the database (card removed, or the file
  came from another database) is skipped and counted in the warning (written nothing for it).
- Everything happens in one transaction; a malformed file still refuses the whole import.
- `--log-only` files are valid input to `import` (owner decision; earlier idea to refuse them
  is dropped). Merging many `.csv` files into one journal is done by a separate future script
  outside the app.

## Clear the journal: `clearlog`

Usage: `clearlog [--last-month|--range:<days>[:<days>]]`.

- `clearlog` — deletes **all** rows of `db.review` in one transaction.
- `clearlog --last-month` — deletes every row older than the last 30 days: keeps rows with
  `at >= now - 30 * DAY`, removes the rest.
- `clearlog --range:30` — deletes rows inside the last 30 days (`at >= now - 30 * DAY`).
- `clearlog --range:30:60` — deletes rows inside `[now - 60 * DAY, now - 30 * DAY)`.
- `--last-month` and `--range` are mutually exclusive.
- All modes ask for confirmation with the existing `ctx.confirm` mechanism, word `clear`
  (owner accepted the recommendation; same style as `null <dir>` asks `confirm`). Wrong word /
  empty / Esc cancels, nothing changes.
- Output: `Cleared N review lines` (singular/plural); with `--last-month`: the same count of
  removed lines (the kept ones stay). Empty journal (or nothing older than a month): report it,
  not an error.
- **Never touches** `db.card` (`spec.laps`, `spec.fails`, `spec.maxReached`, `spec.review`,
  `spec.round`, `spec.born`, `suspended`, `tags`, ...) or `db.directory` or settings.
- After the clear: `stats` counts only what is left (zeros after full clear), `status` Today
  reflects only what is left, `ask -r --max` still ranks by `spec.review` (a card counter).

## Tests

- `layers` / exchange Karma specs: version 6 `review` row with `uid`; `--log-only` file has
  `memos` header + `reviews` + `review` rows, no `dir`/`card`; `--no-log` has no `reviews`
  layer; bare export both; `--no-log --log-only` usage error.
- Import: log-only file attaches lines to existing cards; duplicate `uid` skipped; unknown card
  id skipped and counted; old version 5 file still imports; malformed log-only file refuses.
- `clearlog`: confirm word clears all; `--last-month` keeps `at >= now - 30 days` and removes
  older; `--range:30` removes the last 30 days; `--range:30:60` removes only `[now-60d, now-30d)`
  and joins `--range:0:30` without overlap; cancel keeps everything; empty / nothing to delete
  is not an error; card `spec` (laps, fails, maxReached, review, round, born) and directories
  unchanged.
- Range parsing: `--range:30`, `--range:0:30`, `--range:30:60`, bad values (`--range`,
  `--range:0`, `--range:60:30`, `--range:1:2:3`) are usage errors.
- In-app `test`: export mode shapes, log-only round trip (export -> clear -> import restores
  `stats`), dedupe on double import, `--last-month` and `--range` boundaries.
