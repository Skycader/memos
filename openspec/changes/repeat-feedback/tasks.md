# Tasks

Format and design: `proposal.md`, `design.md`, `specs/repeat-feedback/spec.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

Owner decisions: `Plans/questions.md`, section E (closed: placeholder shows the answer and
forces retyping; no glow/animation; signed chips live in `points-journal`).

## 1. Forced retype after `/forgot`

- [ ] 1.1 `ask` loop: after `/forgot` (fail already recorded) stay on the card in retype state; the right answer via `matches` closes the card without logging a second review or touching the schedule; wrong input keeps the card
- [ ] 1.2 the gray placeholder (existing `hint` in `terminal.component.ts`) shows the whole right answer in the retype state, not `want`/field name
- [ ] 1.3 `/help` and `notes` of `ask` describe the forced retype

## 2. Tests and docs

- [ ] 2.1 Karma specs: placeholder after `/forgot` shows the answer; retype right/wrong; no second log row; schedule exactly one `/forgot` fail
- [ ] 2.2 `debug.service.ts` in-app `test`: `/forgot` forces retyping and logs one fail only
- [ ] 2.3 `docs/MEMOS.md` (`ask` section, `/forgot` description); `openspec/config.yaml` if needed
- [ ] 2.4 Karma green, `npx tsc -p tsconfig.app.json --noEmit` clean
