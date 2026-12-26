# Export and import (CSV)

`export` saves the **whole current database** as one CSV file, `import` loads such a file back.
It is an exchange and a copy format: plain text that a spreadsheet opens and a person can edit.
Code: `modules/exchange` (`csv.ts`, `exchange.service.ts`, `file.service.ts`), the commands are
in `modules/terminal/commands/data.ts`.

## The file

- UTF-8, **no BOM**; the delimiter is a comma; RFC 4180 quoting (a cell with a comma, a quote
  or a line break is wrapped in `"`, a quote inside is doubled). Records end with `\n`; `\n`,
  `\r\n` and `\r` are all read.
- Named `<database>-<date>.csv`, for example `memos-2026-10-14.csv` (the date is the local day).
- Rows have different meanings, the first cell says which. The file has **two layers**: the deck first,
  then the history.

| First cell | Layer | Row | Cells after it |
| --- | --- | --- | --- |
| `memos` | 1 | format row, always first | version (`5`), database name, time of export |
| `dir` | 1 | a directory | `key` (`d1`..), `path`, `icon`, `priority`, `born`, then the names of the fields |
| `card` | 1 | a card | `key` (`c1`..), `dirKey`, `next`, `prev`, `priority`, `spec` (JSON), then the sides |
| `reviews` | 2 | the marker of the history, one cell | nothing; only written when there are lines |
| `review` | 2 | one line of the review log | `cardKey`, `at`, `kind`, `rest`, `tip` |

```
memos,5,memos,2026-12-24T18:10:00.000Z
dir,d1,French,🇫🇷,30,1766576000000,Original,Translation
card,c1,d1,1792011723142,1792011723142,,"{""status"":[[],[]]}",Un chat,A cat
dir,d2,French/Verbs,📁,,,Q,A
reviews
review,c1,1766576400123,right,7200000,0
review,c1,1766583600456,wrong,0,1
```

- `path` is the names from the root joined with `/` (`French/Verbs`). A title can not contain `/`,
  so a path is never ambiguous. Rows are in depth-first order sorted by title: the same data gives
  the same file.
- `key` is a name that is **local to the file** (`d1`, `d2`, `c1`, ...), never an id of the database.
  A `card` names its directory by `dirKey` (the directory row comes first), a `review` names its card
  by `cardKey`. Keys are unique inside the file.
- `next`, `prev` and `spec` are the **learning progress** of the card (when to repeat, and the state
  of every side, with `coef`, `max`, `tip`, `tags` and the counters `laps`, `fails`, `maxReached`). It is
  always exported. The sides come last because their number differs from directory to directory, so rows
  of different width are normal.
- Empty directories are kept (they have their own `dir` row).
- `priority` is a whole number or **empty when it is not set** (the thing then goes by its directory above).
- A `review` line is a line of the review log, the table `stats` reads: `at` is the **exact** Unix time
  in milliseconds, `kind` is `right`, `same`, `wrong`, `fail` or `postpone`, `rest` is whole
  milliseconds (`0` for `wrong`, `fail`, `postpone`), `tip` is `1` or `0`. There is no mode: there is one way to repeat.
  Lines are sorted by `at`, equal times by the order they were written in. No lines, no `reviews` row.
- `spec` carries the place of the card in the cycle of sides (`round`, see [terminal.md](terminal.md)).
- `spec.born` is the **birth of the card**: Unix time in milliseconds, set once by `touch` and read only (no
  command changes it). It travels in the `spec` JSON, so it needed no column of its own. A file
  or a card without it is fine: import never invents a `born`, and a skipped duplicate keeps its own.
- `born` of a directory is its **birth**: Unix time in milliseconds, set once by `mkdir` and read only (no
  command changes it, not `edit`, not `mv`). It is **empty** when the directory has none. This cell is the
  reason for version 5. Import never invents it, and a directory that is already there (merged into) keeps
  its own `born`, icon and priority.
- **Older files:** version 1 (no `priority` cells) and version 2 (no keys, no history) are still read,
  without history; version 3 is read too, its seventh `review` cell (`mode`) is ignored; version 4 is read
  too, its `dir` rows have no `born` cell (the directory has no `born` then). Only version 5 is written.
  A file of a newer version is refused.

## `export [--no-log]`

`export` writes both layers. `export --no-log` writes the deck only: no `reviews` row and no `review`
rows, for example to share a deck without your own history. The counters in `spec` (`laps`, `fails`,
`maxReached`) are part of the deck and stay. The output says how many review lines were written.
Tab completes `--no-log`; any other argument gives `Usage: export [--no-log]`.

Runs in the browser, so the file is **downloaded** (look in your downloads); a web page can not write
to a path. Not exported, with a warning in the output: cards lying in the root (they are against the
rules) and anything that hangs without a parent (run `doctor`).

## `import`

Opens the **file picker**, a page can not read a path either. `import --dry-run` does everything and
rolls back, so it only reports what would happen.

- Every directory and card gets a **new id**; ids from the file are not used.
- A directory that already exists (same path) is **merged into**: its icon and fields stay as they are.
- A card with the same sides as one already in that directory is **skipped**. So importing the same
  file twice changes nothing the second time.
- Directories the file does not describe but needs as parents are created plainly.
- **The history comes along** (layer 2), in the same transaction: each `review` line goes to the new id of
  its card, with `at`, `kind`, `rest` and `tip` copied as they are. So `stats` after the import
  says what it said before the export. The lines of a card that is **skipped** as already there are skipped
  too and counted in the report, so importing the same file twice never doubles `stats`.
- A `review` line with a card key that is not in the file, a bad `kind`, `at`, `rest` or `tip`, or
  anything but `review` rows after `reviews`, refuses the whole file: nothing is written.
- **All or nothing:** one transaction. The whole file is also checked before anything is written; a
  file that is not a Memos CSV, has a bad path or an unknown kind of row is refused.
- Warnings (skipped cards in the root or without a directory, cards whose number of sides differs from
  their directory, broken progress that was reset) are printed after the summary.

## What it is not

- Not a full backup: the review log is in the file now, but the **settings** (theme, font, line space)
  are not. A full backup with them is a separate JSON format, see [roadmap.md](roadmap.md).
- No compatibility with Anki or other programs is planned.

## Tested

`test` covers the CSV parser and writer, the round trip of a tree with awkward names (commas, quotes,
line breaks, empty sides, emoji) and progress, the dry run, importing twice, bad files, the file name
and the absence of a BOM. For the history: `stats` before the export equals `stats` after the import (new
card ids), `--no-log`, a bad `review` row refusing the whole file with nothing written, and importing
the same file again. The reading and writing of the layers is also covered by plain Karma specs
(`layers.spec.ts`). The two things that need a human are the real download and the real file
picker of the browser: `test` can not click them. They were checked by intercepting the download
(name, bytes) and by replacing the picker.
