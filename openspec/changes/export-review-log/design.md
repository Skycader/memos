# Design

## Two layers in one .csv

A .csv has no sheets, so "two layers" means **two sections of rows distinguished by their first
cell**, in one plain-text file (same RFC 4180 quoting and `\n` endings as today):

```
memos,3,memos,2026-12-24T18:10:00.000Z
dir,d1,French,🇫🇷,30,Original,Translation
card,c1,d1,1792011723142,1792011723142,,"{""status"":[[],[]]}",Un chat,A cat
card,c2,d1,1792011723142,1792011723142,,"{""status"":[[],[]]}",Le livre,The book
reviews
review,c1,1766576400123,right,7200000,0,type
review,c1,1766583600456,wrong,0,1,flip
```

- **Layer 1 (deck)** — `dir` and `card` rows, in today's depth-first title-sorted order. Each row
  gains a **file-local key** as its second cell: `d1`, `d2`, … for directories, `c1`, `c2`, … for
  cards. Keys are opaque tokens unique inside the file, never database ids. A `card` row names its
  directory's key in cell 3 (`dirKey`), so the tree is still explicit.
  - `dir,<key>,<path>,<icon>,<priority>,<field>...`
  - `card,<key>,<dirKey>,<next>,<prev>,<priority>,<spec>,<side>...`
- **Layer 2 (history)** — starts with the one-cell marker row `reviews`; every row after it is:
  - `review,<cardKey>,<at>,<kind>,<rest>,<tip>,<mode>`
  - `at`: exact Unix epoch ms from `Date.now()` (the same integer as `Review.at`), no rounding;
  - `kind`: `right|same|wrong|fail|postpone`;
  - `rest`: integer ms (`0` for `wrong`, `fail`, `postpone`);
  - `tip`: `1` or `0`;
  - `mode`: `type` or `flip`.
  - Rows are sorted by `at` ascending, stable in insertion (`++id`) order for a deterministic file.
- Absence of the `reviews` marker means "no history in this file" (`--no-log` export, or an old file).

## Commands

- `export` — both layers by default; the summary also says how many `review` lines were written.
- `export --no-log` — layer 1 only, no `reviews` marker; `usage: 'export [--no-log]'`, Tab completes
  `--no-log`, any other argument is refused.

## Import and id remapping

`import` always gives directories and cards new ids (existing behaviour). While reading layer 1 it
builds `key → id` (and `key → undefined` for a card skipped as a duplicate of one already present).
Then layer 2 is read in the **same transaction**: each `review` row looks up its `cardKey`, and gets
`card: mappedId`, keeping `at`, `kind`, `rest`, `tip`, `mode` verbatim.

- Unknown `cardKey`, unknown `kind`, non-integer `at`/`rest`, or a row after `reviews` that is not a
  `review` row → invalid file, whole import rolls back (all-or-nothing rule).
- `cardKey` of a skipped duplicate card → its review lines are skipped too and counted in the report,
  so re-importing the same file never doubles `stats`.
- CSV v1/v2 (no keys, no second layer) stay readable with zero imported review lines; version 3 is
  the only version written.

## Why not the alternatives

- **Store the log inside `card.spec`**: contradicts the owner's rule that card counters are plain
  numbers while the log is a separate table, and duplicates `at` per event inside every card.
- **A separate JSON backup now**: still the parked full-backup format (with settings) from roadmap
  stage 4; the owner asked for the history in the `.csv` export itself.
- **Reference cards by path/sides instead of keys**: ambiguous when two cards in a directory share
  text; file-local keys are stable and cheap.

## Code touchpoints

- `src/app/modules/exchange/exchange.service.ts`: `VERSION = 3`, `exportCsv({ log = true })` (read
  `db.review` in the transaction, return `reviews` count), `importCsv` (parse keys + `reviews` layer,
  remap ids, write `db.review` in the same transaction), `describe` report.
- `src/app/modules/terminal/commands/data.ts`: `export [--no-log]`, completion, output with log count.
- `docs/exchange.md`, `help export` / `help import`, `debug.service.ts` (`test`), Karma specs.
