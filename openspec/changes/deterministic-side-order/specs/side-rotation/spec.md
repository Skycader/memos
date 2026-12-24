# Spec Delta

## Purpose

Repetition asks sides in a deterministic, stored order instead of at random, and there is exactly
one repetition mode: typing the answer.

## ADDED Requirements

### Requirement: Deterministic rotation over ordered pairs
The system SHALL select the shown and asked sides of a card by an ordered cycle over all ordered
pairs `(from, to)` of its askable sides (`i != j`, `from` ascending then `to` ascending), indexed by
an integer `spec.round` (default 0) stored on the card: `pairs[round % pairs.length]`. Askable sides
are non-empty sides not marked question only (`spec.qfields`). Question-only sides SHALL always be
shown and never asked; when there are none, the shown side SHALL be `from`.

#### Scenario: Two sides
- **WHEN** a two-sided card is answered correctly on successive rounds
- **THEN** the pairs are `1→2`, `2→1`, `1→2`, `2→1` … (the asked side alternates 2, 1, 2, 1)

#### Scenario: Three sides
- **WHEN** a three-sided card is answered correctly on successive rounds
- **THEN** the pairs are `1→2`, `1→3`, `2→1`, `2→3`, `3→1`, `3→2`, then repeat

#### Scenario: Question-only side
- **WHEN** a card has side 1 marked `?` and sides 2 and 3 askable
- **THEN** side 1 is always shown and the asked side alternates between 2 and 3

### Requirement: When the rotation advances
The system SHALL increment `spec.round` by 1 only on a successful answer (`right` or `same`), in
the same transaction as the schedule and the card counters. A wrong answer, `/postpone`, `/nullify`
and `null` SHALL leave `spec.round` unchanged. `spec.round` SHALL survive export and import.

#### Scenario: Wrong answer
- **WHEN** the user types a wrong answer for a card
- **THEN** the next attempt shows the same pair, and `spec.round` is unchanged

#### Scenario: Start over
- **WHEN** the user runs `null <card>` or `/nullify` in `ask`
- **THEN** the schedule restarts but `spec.round` keeps its value

## REMOVED Requirements

### Requirement: Flip mode
**Reason:** the owner decided `ask flip` was an unwanted command (2026-12-24) and removed it
completely. **Migration:** `ask` takes only `[path]`; `/show`, `/know`, `/forgot` no longer exist;
`Review.mode` and the `flip` column of `stats` are gone; CSV version 4 writes six-cell `review`
rows without the `mode` cell and still reads version 3 by ignoring it.
