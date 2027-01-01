# Spec Delta

## Purpose

`/forgot` forces the player to type the right answer back, using the existing gray placeholder
of the input.

## ADDED Requirements

### Requirement: Forced retype after `/forgot`
After `/forgot` the fail SHALL be recorded exactly as before and the same card SHALL stay in the
prompt in a retype state. In that state the gray placeholder in the empty input SHALL show the
whole correct answer instead of the field name. The card SHALL close only when the typed text
matches the correct answer with the same forgiving check as `ask`; the retype SHALL NOT write
another review line and SHALL NOT change the schedule. A wrong retype SHALL keep the same card
and hint. Leaving with Esc or `/exit` SHALL still work. No glow or animation SHALL be added
(owner: no UI polish for now).

#### Scenario: Retype the answer
- **WHEN** the user types `/forgot` on a card with the answer `Ich bin gesund` and then types `ich bin gesund`
- **THEN** the card closes, one fail is in the log, and the schedule is the one `/forgot` wrote

#### Scenario: Wrong retype
- **WHEN** the user types a wrong text after `/forgot`
- **THEN** the same card stays, the placeholder still shows the answer, and nothing more is logged

#### Scenario: No glow
- **WHEN** a card is being answered
- **THEN** no new glow or animation appears; only the existing age-chip fill and the signed chips of `points-journal` are shown
