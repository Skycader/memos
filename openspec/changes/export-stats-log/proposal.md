# Proposal

## Why

`export` writes the deck and the review history (`--no-log` writes the deck only). The owner
needs the other half too: export **only the journal** (the review log — the data `stats` and
`status` read) without the deck, and clear the review log when it grows old. Clearing the log
is a log operation only: it must **not** touch the card meta counters (`laps`, `fails`,
`maxReached`, `spec.review`, `spec.round`, `born` and the rest of `spec`) — those are plain
numbers living on the card, not part of the log.

The owner's workflow: `export --log-only` saves the history, `clearlog --last-month` removes
everything older than the last month; old `.csv` files can later be merged by an external
script into one journal and imported back.

## What Changes

- `export` keeps three modes:
  - `export` — everything (deck + journal);
  - `export --no-log` — deck only;
  - `export --log-only` — the `.csv` has **no deck** (book 1 is empty), only the journal
    layer (`reviews` marker + `review` rows).
  The CSV is two "books": book 1 = deck (`dir`, `card`), book 2 = log/journal (`reviews`,
    `review`).
- Every review line gets a **portable unique id** (based on the Unix timestamp of the event,
  disambiguated if two events share a millisecond), written into the CSV. `import` imports the
  journal from a `--log-only` file into the existing database and **skips lines whose id is
  already there**, so merging and re-importing `.csv` files never duplicates history. Lines
  whose card is no longer in the database are skipped and reported.
- Time windows (`--range:<days>` / `--range:<days>:<days>`, and `--last-month` = the last 30
  days):
  - `export --log-only --range:30` exports the journal of today back 30 days;
  - `export --log-only --range:30:60` goes 60 days back and exports the month between -60 and
    -30 days; the same `--range:` works with bare `export` (deck + windowed journal);
  - `clearlog --last-month` clears everything **older than the last 30 days**;
  - `clearlog --range:<...>` clears the same window the export selects.
- `clearlog` clears the whole journal; all its modes ask for confirmation and report how many
  lines were removed; card specs, schedules, directories and counters stay untouched.
- CSV version becomes **6** (the `uid` cell in `review` rows); older files (1–5) stay readable.
- `help`, Tab completion, `docs/MEMOS.md`, `docs/exchange.md`, `openspec/config.yaml`, in-app
  `test` and Karma specs follow.

## Capabilities

### New Capabilities
- `stats-export-log`: `export --log-only`, journal import with unique review ids, and clearing
  the journal (all or all but the last month).

## Out of scope

- No automatic pruning / retention of the log (only the explicit command).
- No merging of several `.csv` files inside the app: a separate future script outside the app
  will merge them into one journal file.
- No change to card counters, the schedule, `ask -r`, or the review table meaning.
