# Spec Delta

## Purpose

Give the terminal an auditor command that checks cards outside the due queue, compensating the blind
spot of the fixed `x2` schedule, with a plain integer `review` counter as the only mark.

## ADDED Requirements

### Requirement: Early auditor command
The system SHALL provide `ask random` with alias `ask r`, accepting optional `max`, an optional
positive integer count `N` (default 1) and an optional path, in the form `ask r [max] [N] [path]`.
It SHALL consider only cards under the path with `next > now` and without `spec.suspended`. Due
cards SHALL remain the domain of `ask`. When no card qualifies, the command SHALL report an empty
result without throwing an error.

#### Scenario: Right edge only
- **WHEN** cards 1–5 are due now and cards 6–10 have `next > now`
- **THEN** `ask r` picks only among 6–10, and `ask` still picks only among 1–5

#### Scenario: Suspended card skipped
- **WHEN** the only card with `next > now` has `spec.suspended`
- **THEN** `ask r` reports nothing to audit

### Requirement: `spec.review` early repeat counter
`CardSPEC` SHALL hold an optional plain integer `review` (default 0) counting successful early
answers in `ask r`, with no timestamps or event log. It SHALL be displayed in `ls full` and carried
by export and import. A successful answer in `ask r` SHALL increment `review` by 1 and leave
`prev` and `next` unchanged; the side cycle `spec.round` SHALL advance as for any successful answer,
while `laps` SHALL NOT advance. A wrong answer in `ask r` SHALL only log `wrong`, leaving `review`
and the schedule unchanged.

#### Scenario: Confirming a far-future card
- **WHEN** a card has `prev` 10 days ago and `next` in 290 days, and the user answers it correctly in `ask r`
- **THEN** `prev` and `next` keep their values, `review` grows by 1, `round` grows by 1, and one `right` review line is written with `rest = next - prev`

#### Scenario: Successful early audit advances the side cycle
- **WHEN** a two-sided card with `spec.round = 0` is answered right in `ask r`
- **THEN** `spec.round` becomes 1, so the next attempt asks the other direction, and `laps` is unchanged

#### Scenario: Wrong answer in the auditor
- **WHEN** the user types a wrong answer in `ask r`
- **THEN** the same card and the same deterministic pair of sides are shown again, `review` is unchanged, and a `wrong` line is written to the review log

### Requirement: Reset of `review`
The system SHALL reset `spec.review` to 0 (and omit the field when 0) on a standard fail —
`fail` in `ask r` (`/nullify`), `/nullify` in `ask`, or `null <card>` / `null <dir>` — and on a
successful official repeat (`right` or `same` in `ask`). A fail in `ask r` SHALL behave as a standard
fail in every respect: `nullify(at)`, `fails + 1`, leech after `LEECH_FAILS` fails, card due at once.
A wrong answer, `/postpone`, `/tip` and `null` as a no-op SHALL leave `review` unchanged.

#### Scenario: Auditor catches a forgotten card
- **WHEN** the user runs `/nullify` on a card in `ask r` and the card reaches 8 fails
- **THEN** its `review` is 0, `fails` grows by 1, it is due at once, and it gets the `leech` tag and `suspended`

#### Scenario: Official repeat clears the mark
- **WHEN** a card with `review = 2` is answered right in the official `ask`
- **THEN** `review` is removed/zero and the ordinary `succeed` schedule applies

### Requirement: `ask r max` ranking
`ask r max` SHALL order qualifying candidates by interval `(next - prev)` descending, then
`review` ascending, then `id` ascending, and take the first `N`. A successful audit increments
`review`, so a subsequent `ask r max` prefers another equally long, less-audited card. Randomness
SHALL only choose which card to audit in base `ask r`; side selection SHALL remain deterministic
(`planRound`, `spec.round`). CSV format and `ReviewKind` SHALL NOT change.

#### Scenario: Longest interval, fewest audits
- **WHEN** card A has interval 300 days and `review = 2`, card B has interval 300 days and `review = 0`, card C has interval 30 days and `review = 0`
- **THEN** `ask r max` picks B first, then A, then C as `review` changes
