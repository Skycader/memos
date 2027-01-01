# Spec Delta

## Purpose

The status dashboard reads fuller bars as better: replace the Children block with Adults and
name the weakest adult, with the folder icon of its directory.

## ADDED Requirements

### Requirement: Adults block
`status` SHALL show an `Adults` block instead of `Children`: adults SHALL be cards whose
rest (`next - prev`) is **greater than 24 h** (`ADULT_INTERVAL_MS`; owner decision: more than a
day, symbolic). A card with rest exactly 24 h SHALL NOT be an adult. The line SHALL show
`N / total cards (rest > 24h)` and a bar with the share `N / total`, so that a fuller bar means
a stronger base.

#### Scenario: Mostly weak base
- **WHEN** 90 of 100 cards have rest 24 h or less and 10 have rest greater than 24 h
- **THEN** `status` shows `Adults   10 / 100 cards (rest > 24h)` and a bar at 10%

#### Scenario: Exactly 24 h
- **WHEN** a card has rest exactly 24 h
- **THEN** it is NOT counted as an adult

#### Scenario: New or reset card
- **WHEN** a card has rest 0
- **THEN** it is not an adult

### Requirement: Weakest adult
The `weakest` hint after the Adults bar SHALL name the weakest adult (shortest rest among
active adult cards; ties by more `fails`, older `born`, smaller `id`) and SHALL NOT name a
child (rest <= 24 h). When there are no adults it SHALL be omitted. The hint SHALL show the
folder icon of the card's directory, the card id, its rest and its number of fails (the icon
only when present).

#### Scenario: Weakest card is a child
- **WHEN** the shortest-rest card has rest 2 h (not an adult) and an adult has rest 25 h
- **THEN** `weakest` names the adult with rest 25 h, not the 2 h card

#### Scenario: No adults
- **WHEN** every active card rests 24 h or less
- **THEN** the block is `0 / M cards (rest > 24h)`, the bar is empty and there is no `weakest`

### Requirement: Due bar shows the resting share
The `Due` line SHALL keep its text `N / M cards` (the due count over the total), while its bar
and the percent after it SHALL show the Resting share — the cards that are not due,
`(M - N) / M` — so that a fuller bar means a healthier base. The word `Resting` is the meaning
of the bar and is not printed in the line.

#### Scenario: Few due
- **WHEN** 6 of 328 cards are due
- **THEN** the line shows `Due  6 / 328 cards` and the bar shows the resting share (about 98%)

#### Scenario: All due
- **WHEN** all cards are due
- **THEN** the line shows `Due  M / M cards` and the bar is empty (0% resting)
