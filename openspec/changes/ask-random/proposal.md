# Proposal

## Why

The fixed `age * coef` schedule (default `x2`) cannot notice forgetting before the due date: if a
card was recalled after 150 days, its next rest is 300 days; if it is forgotten after 10 days, that
is only discovered 290 days later. `ask` only covers due cards (`next <= now`), so the right part of
the queue is a blind spot. The owner wants a separate auditor / roulette command that pulls any card
from outside the due queue.

The owner decided that the mark for "the auditor already picked this card" is a plain integer meta
field `spec.review`: how many times the card was repeated early, before its real check date. It does
not move `prev` or `next`, and it is reset to zero by a standard fail or by a successful official
repeat. No timestamps, cooldown windows, second curves or smart schedulers.

## What Changes

1. **New command `ask random` (alias `ask r`)**: selects only cards with `next > now` that are not
   `suspended`, under the current path (same scope resolution as `ask`). A wrong answer only logs
   `wrong`; a correct answer confirms the card without rescheduling; `/nullify` (or answering wrong
   and starting over) is a standard fail.
2. **New meta field `spec.review?: number`** (default 0, plain integer): `+1` on a successful early
   answer in `ask r`, reset to `0` on a standard fail (`/nullify`, `null <card>`/`<dir>`, `fail` in
   `ask`) and on a successful official repeat (`right` / `same` in `ask`). Visible in `ls full`,
   carried by export/import like `laps` and `fails`.
3. **`ask r max`**: ranks candidates by the longest interval (`next - prev`), then the smallest
   `review`, then `id`. A successful audit increments `review`, so the next `ask r max` naturally
   moves on to another card. Optional count `ask r <N>` / `ask r max <N>` draws N cards per call.
4. **No new ReviewKind, no CSV version bump**: audit success is logged as `right` with the confirmed
   `rest = next - prev`; failed audits are logged as `fail`; wrong answers as `wrong`. Side selection
   still uses the deterministic `spec.round` cycle, never random.
5. Docs, `help`, in-app `test` and Karma specs follow.

## Capabilities

### New Capabilities
- `random-audit`: early auditor command `ask r`, its `max` ranking, and the `spec.review` counter.

### Modified Capabilities
- none in this change: the `side-rotation` spec does not exist as a baseline yet, so the rule that
  an early successful audit advances `spec.round` without incrementing `laps` is part of the new
  `random-audit` capability (see `specs/random-audit/spec.md`).

## Out of scope

- SM-2 / FSRS / grading curves: postponed indefinitely (owner decision 2026-12-24).
- Timestamps, `lastAudit`, cooldown windows, weighted randomness or a second schedule.
- New `ReviewKind` or CSV version: the existing review log and CSV v4 are unchanged.
- No GUI, no new dependencies.
