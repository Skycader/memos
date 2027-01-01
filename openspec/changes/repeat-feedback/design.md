# Design

## Context

- `ask` is a command with its own loop (`terminal/commands/repeat.ts`): it builds a `CardView`
  per card (`want: name(round.answer)` = the field to type, e.g. `Original`), the shell prompts
  the user (`shell.service.ts`), the terminal component draws the card and the input.
- The gray placeholder in the input (`terminal.component.ts` `hint`): for a card, empty input
  shows `{ rest: this.shell.card.want, kind: 'abort' }` — currently the field name.
- `/forgot` and `/nullify` both record a `fail` (`nullify(at)`), print
  `Started over: the card is due at once`, and `/forgot` prints `Answer: <text>`.
- The owner's decision (E3): use the **existing placeholder mechanism** — after `/forgot` the
  placeholder shows the whole right answer instead of the field name; the user must type it.
- The glow/animation idea is cancelled (E2): no visual work beyond the existing chips.

## Forced retype after `/forgot` (E3)

1. The user types `/forgot` in the card.
2. The fail is recorded exactly as today (one `fail` line, `nullify(at)`, `fails + 1`, leech
   logic); the answer text can still be printed (`Answer: ...`, see open question).
3. The same card stays in the prompt; the gray placeholder in the empty input shows the whole
   right answer (`card.contents[round.answer]`), not the field name.
4. The user must type the answer; on Enter:
   - `matches(input, answer)` is true: the card closes (leaves as today after a fail) and the
     next due card comes (or the mode ends); no second review line, no schedule change;
   - otherwise the card stays with the same hint, nothing is logged (maybe the input clears).
5. Esc/`/exit` still leaves the mode (the fail already recorded stays).

Implementation sketch: the ask loop sets a retype flag and the `CardView` hint (e.g. `want`
temporarily = the answer, or a new `hint?: string` field) so the terminal's existing `hint`
getter renders the answer in gray; the loop keeps the card until `matches`.

## Open questions

- None blocking. Two small defaults (as recommended): keep the printed `Answer: ...` line, and
  on a wrong retype stay silently on the same card with the same hint.
- No glow animation (E2 cancelled).

## Tests

- Karma/flow: `/forgot` sets the placeholder to the right answer; retyping the right answer
  closes the card and logs no second line; a wrong retype stays on the card; the schedule and
  `fails` are exactly those of a single `/forgot` fail.
- Component/hint spec: the empty input after `/forgot` shows the answer, not the field name.
- in-app `test` for the forced retype flow (using the shell capture answers).
