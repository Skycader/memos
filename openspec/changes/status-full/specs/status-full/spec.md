# Spec Delta

## Purpose

`status -f` / `status --full` shows the full state of the base: how cards are distributed over
repetition generations, with the backbone interval, its share and the number of weak cards.

## ADDED Requirements

### Requirement: `status -f` / `--full`
`status` SHALL accept the boolean flag `-f` (alias `--full`) before the optional path. Without
the flag the compact dashboard SHALL stay unchanged. With the flag, after the dashboard, the
command SHALL print a full-state section for the same scope with summary numbers (total cards,
children with rest 24 h or less, adults with rest greater than 24 h, median and mean rest, peak
generation and its share) and a generation histogram. Unknown flags or two paths SHALL be
refused with `Usage: status [-f|--full] [path]`.

#### Scenario: Full dashboard
- **WHEN** the user runs `status -f`
- **THEN** the output starts with the usual `status` dashboard and continues with the summary and the generation histogram

#### Scenario: `--full` is `-f`
- **WHEN** the user runs `status --full`
- **THEN** the output is the same as `status -f`

#### Scenario: Bare status unchanged
- **WHEN** the user runs `status` without a flag
- **THEN** the output is the compact dashboard only, without the full-state section

### Requirement: Generation histogram
The histogram SHALL count all cards of the scope by their rest (`next - prev`): rest under one
day in bucket `0`; otherwise the nearest power of two in days (`2^round(log2)` days, labelled
`1d`, `2d`, `4d`, `8d`, ..., `1024d`, `2048d`), with everything above the last shown step in the
last bucket. It SHALL be drawn as horizontal ASCII/text bars, one line per generation, with the
count and the share; monochrome text symbols, no color emoji; the labels SHALL align in a
monospace font; an empty scope SHALL print no `NaN`.

#### Scenario: Backbone at two powers
- **WHEN** most cards rest about 1024 days and a few rest 2–4 days
- **THEN** the `1024d` bar dominates the histogram and the peak line names `1024d` with its share

#### Scenario: Weak cards visible
- **WHEN** 90 of 100 cards rest 24 hours or less
- **THEN** the summary reports 90 children (rest <= 24h) and the `0` bucket reflects the cards without a day of rest

### Requirement: Only "by steps" grouping
`status -f` SHALL use the "by steps" (generation x2) grouping only; a "by terms" grouping is
not part of this change.

#### Scenario: No terms mode
- **WHEN** the user asks for help of `status`
- **THEN** only `-f` / `--full` and the path are described, with no terms flag
