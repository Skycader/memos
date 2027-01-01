# Spec Delta

## Purpose

`export` can write the journal alone (no deck), `import` brings journal lines back without
duplicates thanks to a portable unique id, and `clearlog` removes old lines without touching the
card meta counters.

## ADDED Requirements

### Requirement: Three export modes
`export` SHALL have three modes: bare `export` writes the deck and the journal; `export --no-log`
writes the deck only (no `reviews` marker, no `review` rows); `export --log-only` writes the
journal only: the `memos` header and the `reviews` layer (`reviews` marker + `review` rows) with
**no** `dir` or `card` rows (the deck book is empty). `--no-log` and `--log-only` are mutually
exclusive; unknown flags SHALL be refused with the usage. An empty journal SHALL produce no
`reviews` marker.

#### Scenario: Journal only
- **WHEN** the user runs `export --log-only` after answering cards
- **THEN** the downloaded .csv has the `memos` row, the `reviews` marker and the `review` rows, and no `dir` or `card` rows

#### Scenario: No log
- **WHEN** the user runs `export --no-log`
- **THEN** the downloaded .csv has the deck rows and no `reviews` marker or `review` rows

#### Scenario: Both flags
- **WHEN** the user runs `export --no-log --log-only`
- **THEN** the command refuses with the usage and writes nothing

### Requirement: Time windows: `--range` and `--last-month`
`export` and `clearlog` SHALL accept `--range:<days>` and `--range:<days>:<days>` (whole
non-negative integers, the second strictly greater than the first; bad values are a usage
error). `--range:D` selects review rows with `at >= now - D days` (now back D days);
`--range:A:B` selects rows with `now - B days <= at < now - A days`. `--last-month` means the
last 30 days from now. In `export` the window limits the journal layer only and is refused
together with `--no-log`. In `clearlog`, `--last-month` deletes rows older than the last 30 days
(keeps the recent month), while `--range` deletes the rows inside its window; `--last-month`
and `--range` are mutually exclusive.

#### Scenario: Last 30 days export
- **WHEN** the user runs `export --log-only --range:30`
- **THEN** the file has the review rows with `at >= now - 30 days` and no older ones

#### Scenario: A month between -60 and -30 days
- **WHEN** the user runs `export --log-only --range:30:60`
- **THEN** the file has the review rows with `now - 60 days <= at < now - 30 days`

#### Scenario: Clear one old range
- **WHEN** the user runs `clearlog --range:30:60` and confirms
- **THEN** only the review rows of that window are deleted; the last 30 days and older rows stay

#### Scenario: Bad range
- **WHEN** the user runs `export --log-only --range:60:30` or `--range:0` or `--range`
- **THEN** the command refuses with the usage and writes nothing

### Requirement: Portable unique id of a review line
Every review line SHALL carry a portable unique id (`uid`) based on the Unix timestamp of the
event (`at`, disambiguated with a suffix if two lines share a millisecond). The CSV (version
6) SHALL write the `uid` as the first cell after `review` (the row also carries the `delta` cell
from `points-journal`; kinds include `manual`). Files of versions 1–5 SHALL still be readable
(no `uid`/`delta`).

#### Scenario: Re-export and merge
- **WHEN** two exports of the same database contain the same review line
- **THEN** both carry the same `uid`

### Requirement: Import of journal-only files with deduplication
`import` SHALL accept a file with no `dir`/`card` rows (an `export --log-only` file), attach
each `review` line to the existing card named by `cardKey` (the card's database id), and skip
(with a count) every line whose `uid` already exists in the database or whose card is not in
the database. Importing the same file twice or a merged file with repeated lines SHALL NOT
duplicate the journal. A malformed file SHALL refuse the whole import.

#### Scenario: Round trip of the journal
- **WHEN** a database exports `--log-only`, clears the log and imports the file back
- **THEN** the journal and `stats` are restored and every line keeps one copy

#### Scenario: Import twice
- **WHEN** the same log-only file is imported twice
- **THEN** the second import adds no lines and reports the skipped duplicates

### Requirement: Clear the journal
The terminal SHALL provide `clearlog` that deletes all rows of the review log after the
confirmation word; `clearlog --last-month` SHALL delete only rows older than the last 30 days
(keeps `at >= now - 30 days`); `clearlog --range:<...>` SHALL delete the rows inside that
window. All modes SHALL report how many lines were deleted, SHALL NOT change any card,
directory, schedule or spec counter (`laps`, `fails`, `maxReached`, `spec.review`, `spec.round`,
`born`, `tags`, `suspended`), and SHALL change nothing when cancelled or when there is nothing
to delete.

#### Scenario: Clear everything
- **WHEN** the user runs `clearlog` and types the confirm word
- **THEN** `db.review` is empty, the output says how many lines were removed, `stats` shows zeros, and every card and directory is unchanged

#### Scenario: Keep the last month
- **WHEN** the log has old lines (older than 30 days) and recent lines and the user runs `clearlog --last-month` and confirms
- **THEN** the old lines are deleted, the recent lines stay, and the card counters are unchanged

#### Scenario: Cancel
- **WHEN** the user answers anything but the confirm word
- **THEN** the log is unchanged
