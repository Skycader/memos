# Tasks

Format and design: `proposal.md`, `design.md`, `specs/random-audit/spec.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

## 1. Meta field `spec.review`

- [ ] 1.1 `core/models/spec.model.ts`: add `review?: number` (early successful repeats before `next`, plain integer, default 0, survives `null` and export/import)
- [ ] 1.2 `repeat/meta.ts`: extend `Result` with `'audit'`; `tally` — `'audit'` increments `review` and `round` only (no `laps`/`fails`/`maxReached`); `'right'` and `'fail'` reset `review` to 0 (delete the field when 0)
- [ ] 1.3 `core/services/core.service.ts`: `record(id, 'audit', { prev, next }, how)` writes spec, unchanged schedule and one `right` review line in the same transaction; `rest = next - prev`
- [ ] 1.4 `terminal/commands/navigation.ts` (`ls full`) and `inspect.ts` (`find -f`): show the `rew` column next to `laps`/`fails`/`best`; update `help ls` and `docs/terminal.md`

## 2. `ask random` / `ask r` command

- [ ] 2.1 `repeat/audit.ts` (pure): candidate filter (`next > now`, `!suspended`, under path), uniform random pick for base `ask r`, `max` ranking by `(next - prev) DESC → review ASC → id ASC`, N draws without repeating card ids inside one call
- [ ] 2.2 `terminal/commands/repeat.ts` or `terminal/commands/audit.ts`: `ask r` / `ask random [max] [N] [path]` registered in `commands/index.ts`; `why`, `notes`, `examples`, `help`; empty candidates print `Nothing to audit now`, not an error
- [ ] 2.3 Reuse `askOne` with `audit: true`: right answer calls `record(id, 'audit', { prev, next })`, `/nullify` is a standard fail (`review = 0`, `fails + 1`, leech), `/postpone`, `/same`, `/tip`, `/help`, `/exit` unchanged; side order stays `planRound` (`spec.round`)
- [ ] 2.4 `docs/terminal.md` and `help ask`: document `ask r`, `ask r max`, N, the `review` field and its reset rules

## 3. Memory and checks

- [ ] 3.1 `.claude/CLAUDE.md` and `openspec/config.yaml`: record `ask r` auditor and `spec.review` rules (no second schedule, no timestamps, randomness only in card choice)
- [ ] 3.2 `repeat/meta.spec.ts` / `repeat/schedule.spec.ts`: `tally` for `audit`, `right`, `same`, `fail`, `round` interaction and leech
- [ ] 3.3 `repeat/audit.spec.ts`: candidate filter, `max` ranking, N draws, empty candidates
- [ ] 3.4 in-app `test` (`debug.service.ts`) and Karma: `ask r` success preserves `prev`/`next` and bumps `review` + `round`, fail resets `review`, official `right` resets `review`, CSV v4 keeps `review`
