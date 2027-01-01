# Spec Delta

## Purpose

`status -f` / `status --full` shows the full state of the base: how cards are distributed over
intervals, with a vertical ASCII histogram, its mean interval and the number of weak cards.

## ADDED Requirements

### Requirement: `status -f` / `--full`
`status` SHALL accept the boolean flag `-f` (alias `--full`) before or after the optional path.
Without the flag the compact dashboard SHALL stay unchanged. With the flag, after the dashboard,
the command SHALL print a full-state section for the same scope with summary numbers (total
cards, children with rest 24 h or less, adults with rest greater than 24 h, median and mean
rest, peak bucket and its share) and a histogram. Unknown flags or two paths SHALL be refused
with `Usage: status [-f|--full] [path]`.

#### Scenario: Full dashboard
- **WHEN** the user runs `status -f`
- **THEN** the output starts with the usual `status` dashboard and continues with the summary and the histogram

#### Scenario: `--full` is `-f`
- **WHEN** the user runs `status --full`
- **THEN** the output is the same as `status -f`

#### Scenario: Bare status unchanged
- **WHEN** the user runs `status` without a flag
- **THEN** the output is the compact dashboard only, without the full-state section

### Requirement: Time-range histogram
The histogram SHALL count all cards of the scope by their rest (`next - prev`) into nine
half-open range buckets (`1m = 30d`, `1y = 365d`): `<7d`, `7-30d`, `1-3m`, `3-6m`, `6-12m`,
`1-2y`, `2-3y`, `3-5y`, `>5y` (the last `>= 1825d`). It SHALL be drawn as a **vertical ASCII
histogram** like the owner's `image.png`: a y-axis on the left with numeric ticks (about 14
rows, the top equal to the largest bucket count), vertical `█` bars on a `+---` baseline, a row
of labels under the bars and a row of counts under the labels; all nine buckets SHALL be
labelled and counted. Monochrome text only, no color emoji; an empty scope SHALL print zeros and
no `NaN`.

#### Scenario: Buckets by time range
- **WHEN** the cards have rests 0, 3 days, 7 days, 29 days, 30 days, 365 days and 2000 days
- **THEN** they are counted in `<7d`, `7-30d`, `1-3m`, `1-2y` and `>5y` according to the half-open ranges

#### Scenario: Vertical chart like the owner's image
- **WHEN** the largest bucket has 657 cards
- **THEN** the top y-axis tick is 657, the bars rise from the baseline, and the labels and counts are printed under each bar column

#### Scenario: Empty scope
- **WHEN** there are no cards in the scope
- **THEN** the histogram has no bars, all counts are 0 and there is no `NaN`

### Requirement: Summary of the full section
The full section SHALL show total cards, children (`rest <= 24h`), adults (`rest > 24h`), median
rest, mean rest (in days, e.g. `623.5d`), and the peak bucket with its share.

#### Scenario: Weak cards visible
- **WHEN** 90 of 100 cards rest 24 hours or less
- **THEN** the summary reports 90 children (rest <= 24h) and the histogram's `<7d` bucket holds them
