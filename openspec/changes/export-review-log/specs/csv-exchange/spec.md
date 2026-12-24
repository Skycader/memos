# Spec Delta

## Purpose

`export` and `import` carry the whole learning state, including the timestamped review history, as
two layers in one .csv file, with an option to leave the history out.

## ADDED Requirements

### Requirement: CSV version 3 with two layers
The system SHALL write version `3` CSV files with two layers in one file: layer 1 holds the
`memos` format row, `dir` rows and `card` rows (each `dir`/`card` row carrying a unique file-local
key in its second cell, and each `card` row naming its directory's key); layer 2 starts with a
single-cell `reviews` marker row followed by `review,<cardKey>,<at>,<kind>,<rest>,<tip>,<mode>`
rows. `at` SHALL be the exact Unix epoch milliseconds of `Review.at`, `kind` one of
`right|same|wrong|fail|postpone`, `rest` integer ms, `tip` `1` or `0`, `mode` `type` or `flip`.
Review rows SHALL be ordered by `at` ascending, stable by insertion order.

#### Scenario: Export with history
- **WHEN** the user runs `export` after answering cards in `ask`
- **THEN** the downloaded .csv has a `reviews` marker followed by one `review` row per line of the `review` table, each linked to its card by a file-local key, and the terminal reports the number of review lines written

#### Scenario: No history yet
- **WHEN** the user runs `export` on a database with an empty `review` table
- **THEN** the file has version `3`, layer 1 keys, and no `reviews` marker (no phantom rows)

### Requirement: Export without history
The system SHALL accept `export --no-log`, which writes layer 1 only: no `reviews` marker and no
`review` rows. Bare `export` SHALL include both layers. Unknown arguments SHALL be refused with
`Usage: export [--no-log]`, and Tab SHALL complete `--no-log`.

#### Scenario: Flag without log
- **WHEN** the user runs `export --no-log`
- **THEN** the downloaded .csv contains only `memos`, `dir` and `card` rows, and no `review` rows

### Requirement: Import of both layers with id remapping
The system SHALL read both layers in one transaction, assign new ids to imported directories and
cards as today, and remap each `review` row's `cardKey` to the id of the card created or already
matched in layer 1, preserving `at`, `kind`, `rest`, `tip` and `mode` verbatim. Files of version 1
and 2 (no keys, no `reviews` layer) SHALL still import with zero review lines.

#### Scenario: Round trip of statistics
- **WHEN** a database with review history is exported and imported into an empty database
- **THEN** `stats` prints the same numbers for `today`, `7 days` and `all` as before the export

#### Scenario: Unknown key or bad row
- **WHEN** a `review` row names a `cardKey` that does not exist in layer 1, or has an invalid `kind`, `at`, `rest`, `tip`, `mode`, or a non-`review` row follows the `reviews` marker
- **THEN** the terminal prints an error and the whole import changes nothing

#### Scenario: Re-import of the same file
- **WHEN** a file is imported a second time and its cards are skipped as duplicates
- **THEN** those cards' review lines are skipped too and reported, so `stats` is not doubled
