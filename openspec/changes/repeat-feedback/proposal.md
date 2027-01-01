# Proposal

## Why

While studying, the owner asked for one feedback improvement of `ask`: after `/forgot` the
right answer is shown only as text and the player does not have to remember it. The owner wants
the system to **force typing the correct answer**: the gray hint inside the empty input shows
the correct answer (instead of the field name, e.g. `Original`) — the same placeholder
mechanism that already exists — and the card does not close until the answer is typed right.

The green glow of the answer chip is **cancelled** (E2: "отменяем свечение, это всё UI — пока
не будем над красотой париться"). The signed chip (`+01:15:22`) belongs to `points-journal`.

## What Changes

- `/forgot`: after the fail is recorded as today, the card stays in the prompt in a "retype the
  answer" state. The gray placeholder shows the whole right answer (`Ich bin gesund`), not the
  field name. Typing it right (`matches`, the same forgiving check as `ask`) closes the card
  and moves on; anything wrong keeps the same card and hint. The retype is a drill: it writes no
  second review line and does not change the schedule (the `/forgot` fail already did).
- No green glow, no animation: the answer chip shows the signed delta per `points-journal`
  (green `+01:15:22`, red `-...`), nothing else changes visually.
- `help` (`/forgot` description), docs (`docs/MEMOS.md`), in-app `test` and Karma specs follow.

## Capabilities

### New Capabilities
- `repeat-feedback`: forced retype of the right answer after `/forgot` via the gray
  placeholder.

## Out of scope

- No glow/animation, no UI polish (E2 cancelled it).
- The signed score chips (`+01:15:22` / `-...`) live in `openspec/changes/points-journal`.
- No change to the schedule, review log rows, CSV or Dexie.
- No new sounds or vibration.
