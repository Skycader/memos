# Export and import (CSV)

`export` saves the **whole current database** (or only its journal) as one CSV file, `import` loads such a file back,
`clearlog` clears the review log. The file is a workbook of two **books**: book 1 is the deck (`dir`, `card`), book 2 is the
journal (`reviews`, `review`).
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
| `memos` | 1 | format row, always first | version (`6`), database name, time of export |
| `dir` | 1 | a directory | `key` (`d1`..), `path`, `icon`, `priority`, `born`, then the names of the fields |
| `card` | 1 | a card | `key` (`c1`..), `dirKey`, `next`, `prev`, `priority`, `spec` (JSON), then the sides |
| `reviews` | 2 | the marker of the history, one cell | nothing; only written when there are lines |
| `review` | 2 | one line of the review log | `uid`, `cardKey`, `at`, `kind`, `rest`, `tip`, `delta` |

```
memos,6,memos,2026-12-24T18:10:00.000Z
dir,d1,French,🇫🇷,30,1766576000000,Original,Translation
card,c1,d1,1792011723142,1792011723142,,"{""status"":[[],[]]}",Un chat,A cat
dir,d2,French/Verbs,📁,,,Q,A
reviews
review,1766576400123,c1,1766576400123,right,7200000,0,3600000
review,1766583600456,c1,1766583600456,wrong,0,1,0
```

A journal alone (`export --log-only`) has **no deck**: the `memos` row, `reviews` and `review` rows, and the card key of a line is
the **id of the card in the database** (there are no `card` rows to give local keys):

```
memos,6,memos,2026-12-24T18:10:00.000Z
reviews
review,1766576400123,bsJi,1766576400123,right,7200000,0,3600000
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
- A `review` line is a line of the review log, the table `stats` reads: `uid` is its **portable unique id** (the Unix
  milliseconds of the event, `<ms>-2`, `<ms>-3` when two lines share a millisecond; no spaces), `at` is the **exact** Unix time
  in milliseconds, `kind` is `right`, `same`, `wrong`, `fail`, `postpone` or `manual` (a hand-made change of the schedule: `edit next:`,
  `null`), `rest` is whole
  milliseconds (`0` for `wrong`, `fail`, `postpone`), `tip` is `1` or `0`, `delta` is the **signed change of the rest** in
  milliseconds, `intervalAfter - intervalBefore` with `interval = next - prev`: positive is earned (a right answer), negative is
  lost (`/nullify`, `/forgot`, `null`), `0` for a wrong answer, `/postpone` and a right answer of `ask -r`. There is no mode: there is one way to repeat.
  Lines are sorted by `at`, equal times by the order they were written in. No lines, no `reviews` row.
- `spec` carries the place of the card in the cycle of sides (`round`, see [terminal.md](terminal.md)).
- `spec.born` is the **birth of the card**: Unix time in milliseconds, set once by `touch` and read only (no
  command changes it). It travels in the `spec` JSON, so it needed no column of its own. A file
  or a card without it is fine: import never invents a `born`, and a skipped duplicate keeps its own.
- `born` of a directory is its **birth**: Unix time in milliseconds, set once by `mkdir` and read only (no
  command changes it, not `edit`, not `mv`). It is **empty** when the directory has none. This cell is the
  reason for version 5 (version 6 is the `uid` and the `delta` of a `review` row). Import never invents it, and a directory that is already there (merged into) keeps
  its own `born`, icon and priority.
- **Older files:** version 1 (no `priority` cells) and version 2 (no keys, no history) are still read,
  without history; version 3 is read too, its seventh `review` cell (`mode`) is ignored; version 4 is read
  too, its `dir` rows have no `born` cell (the directory has no `born` then); version 5 is read too, its `review` rows have
  neither `uid` nor `delta` (they get a `uid` of their own on import and `delta` 0). Only version 6 is written.
  A file of a newer version is refused.

## `export [--no-log|--log-only] [--range:<days>[:<days>]]`

| Command | Book 1 (deck) | Book 2 (journal) |
| --- | --- | --- |
| `export` | whole | whole |
| `export --no-log` | whole | none (no `reviews` row) |
| `export --log-only` | **none** (no `dir`, no `card`) | whole |

`export --no-log` writes the deck only, for example to share a deck without your own history. The counters in `spec` (`laps`,
`fails`, `maxReached`) are part of the deck and stay. The output says how many review lines were written. `--no-log` and
`--log-only` exclude each other. Tab completes `--no-log`, `--log-only` and `--range:`; anything else gives
`Usage: export [--no-log|--log-only] [--range:<days>[:<days>]]`.

**The window `--range:`** limits the journal (book 2) by the time `at` of a line, counted back from now, in whole days:

| Flag | Lines taken |
| --- | --- |
| `--range:30` | `at >= now - 30 days` (the last 30 days) |
| `--range:30:60` | `now - 60 days <= at < now - 30 days` (the month between 60 and 30 days ago) |
| `--range:0:30` | the same as `--range:30` |

The second number must be above the first; `--range`, `--range:`, `--range:0`, `--range:60:30`, `--range:1:2:3` are usage errors.
The window is open on the newer side (`at < now - A days`), so `--range:0:30` and `--range:30:60` never share a line. It works with
bare `export` (whole deck and the journal of the window) and with `--log-only`; with `--no-log` it is a usage error. A month here
is always 30 days, not a calendar month. An empty journal (or window) writes no `reviews` row.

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
- A `review` line with a card key that is not in the file, a bad `kind`, `at`, `rest`, `tip` or `delta`, an empty `uid`, or
  anything but `review` rows after `reviews`, refuses the whole file: nothing is written.
- **A journal file (`export --log-only`, no deck) is recognised by itself** (version 6, no `dir` and no `card` rows). Its lines go to the
  **existing cards named by id**; no directory and no card is created. A line whose `uid` is already in the database is skipped and
  counted as a duplicate, so importing the same file twice, or a file that several exports were merged into, never doubles the
  journal (a repeated `uid` inside one file is a duplicate too). A line of a card that is not in the database is skipped and counted.
  A malformed file refuses everything. `import --dry-run` counts the same and writes nothing.
- Merging many `.csv` files into one journal is done by a separate script outside the application (not part of it).
- Old files (1 to 5) have no `uid`: each of their lines gets one on import (the time of the line, with `-2`, `-3` when it is taken) and
  `delta` 0.
- **All or nothing:** one transaction. The whole file is also checked before anything is written; a
  file that is not a Memos CSV, has a bad path or an unknown kind of row is refused.
- Warnings (skipped cards in the root or without a directory, cards whose number of sides differs from
  their directory, broken progress that was reset) are printed after the summary.

## `clearlog [--last-month|--range:<days>[:<days>]]`

Clears the review log; asks for the word `clear` (anything else, an empty line or Esc cancels and changes nothing).

| Command | Deletes |
| --- | --- |
| `clearlog` | every line |
| `clearlog --last-month` | the lines **older** than 30 days (`at < now - 30 days`); the last 30 days stay |
| `clearlog --range:30:60` | the lines **inside** the window, as `export --range:` selects them |

`--last-month` and `--range` exclude each other. The question says how many lines it deletes; afterwards `Cleared N review lines`.
Nothing to delete is said, not an error. **Only the log is removed**: cards, directories, schedules and the counters of a card (`laps`,
`fails`, `maxReached`, `spec.review`, `spec.round`, `born`, `tags`) stay. `stats` and `status` then count only what is left. The
workflow: `export --log-only`, then `clearlog --last-month`; the file can be imported back.

## What it is not

- Not a full backup: the review log is in the file now, but the **settings** (theme, font, line space)
  are not. A full backup with them is a separate JSON format, see [roadmap.md](roadmap.md).
- No compatibility with Anki or other programs is planned.

## Tested

`test` covers the CSV parser and writer, the round trip of a tree with awkward names (commas, quotes,
line breaks, empty sides, emoji) and progress, the dry run, importing twice, bad files, the file name
and the absence of a BOM. For the history: `stats` before the export equals `stats` after the import (new
card ids), `--no-log`, a bad `review` row refusing the whole file with nothing written, and importing
the same file again. For the journal: `export --log-only` (no deck), `--range` and its boundaries, the import of a journal with
the skipped duplicates and missing cards, a malformed journal refused, `clearlog` (its confirmation, the windows, the counters of
the cards untouched) and the round trip export, clear, import. The reading and writing of the layers is also covered by plain Karma specs
(`layers.spec.ts`). The two things that need a human are the real download and the real file
picker of the browser: `test` can not click them. They were checked by intercepting the download
(name, bytes) and by replacing the picker.
