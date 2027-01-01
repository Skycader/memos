# Spec Delta

## Purpose

The player earns the growth of a card's rest on a right repeat and loses the rest on a fail;
the review journal carries the signed delta, `stats` shows income, expense, net and the dynamic
balance, and the chips show the signed result.

## ADDED Requirements

### Requirement: Signed delta in the review journal
Every review journal line SHALL carry a signed `delta = intervalAfter - intervalBefore` where
`interval = next - prev`. A right answer in `ask` SHALL have the actual growth (smaller with a
tip or a `maxInterval` cap); `/same` SHALL use the schedule it writes (old rest 10 days,
answered 20 days after `prev`: new rest 20 days -> delta `+10 days`; a right answer would write
new rest 40 days -> delta `+30 days`); `/nullify`, `/forgot`, a fail in `ask -r`
and `null <card|dir>` SHALL have `0 - intervalBefore` (a loss); a manual `edit next:` /
`prev:` SHALL be a `manual` line with the actual signed change; `/postpone`, a wrong answer and
a right answer in `ask -r` SHALL have delta 0. No separate table is created: the journal is the
review log and `clearlog` clears it.

#### Scenario: Earning the growth
- **WHEN** a card rests 2 days and is answered right with growth x2 becoming 4 days
- **THEN** the journal line has delta `+2 days`

#### Scenario: Losing the rest
- **WHEN** a card rests 30 days and the user types `/forgot`
- **THEN** the journal line has delta `-30 days` and the card is due at once

#### Scenario: Manual reschedule
- **WHEN** the user runs `edit <id> next:+10d` and the interval grows by 10 days
- **THEN** a `manual` journal line with delta `+10 days` is written

### Requirement: `stats` shows the journal
The plain `stats` command SHALL show, for its periods (today, 7 days, all), the income (sum of
positive deltas), the expense (absolute sum of negative deltas) and the net (income - expense)
in signed `dd:hh:mm` form, and a balance line with the current total power of the base computed
dynamically from the cards in the database (removing a card lowers it by its interval). `manual`
lines SHALL NOT count as attempts (`reviews`, `right`, `wrong`, `fail`, `accuracy`, `tips`).
No new command (no `invoice`/`ledger`) SHALL be added for the journal.

#### Scenario: A day with both a gain and a loss
- **WHEN** today a card earns +3:00:00 and another loses -1:00:00
- **THEN** `stats` shows income +03:00:00, expense -01:00:00 and net +02:00:00 for today

#### Scenario: Balance follows the cards
- **WHEN** a card with a 1-year interval is removed
- **THEN** the balance line drops by 1 year

#### Scenario: Empty journal
- **WHEN** `stats` runs with no journal lines
- **THEN** income/expense/net are zero, not an error and no `NaN`

### Requirement: Signed answer chips
A right answer in `ask` SHALL show its delta in the green success chip (`+03:13:44`); a fail
(`/nullify`, `/forgot`) SHALL show the loss in red (`-30:00:00`). No animation SHALL be used for
these chips for now.

#### Scenario: Chip after a right answer
- **WHEN** a right answer raises a 2-day rest to 4 days
- **THEN** the green success chip shows `+02:00:00`

#### Scenario: Chip after /forgot
- **WHEN** the user types `/forgot` on a card with a 30-day rest
- **THEN** the red loss chip shows `-30:00:00`
