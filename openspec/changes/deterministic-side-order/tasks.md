# Tasks

Format and design: `proposal.md`, `design.md`, `specs/side-rotation/spec.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

## 1. Deterministic side rotation

- [ ] 1.1 `repeat/schedule.ts`: remove `random` from `planRound`; build all ordered pairs of askable sides (non-empty, not in `qfields`) in lexicographic order and pick `pairs[(spec.round ?? 0) % pairs.length]`; `shown` is `qfields` if set, else `[from]`
- [ ] 1.2 `core/models/spec.model.ts`: add `round?: number` (default 0, plain integer in `spec`, never reset)
- [ ] 1.3 `repeat/meta.ts` `tally` + `CoreService.record`: `round + 1` on `right` / `same` only, unchanged on `wrong`, `postpone`, `nullify` and `null`; written in the same transaction as the schedule
- [ ] 1.4 `docs/terminal.md` and `help ask`: describe the cycle (`1→2, 2→1` for two sides; all ordered pairs for 3+) and that a wrong answer repeats the same pair

## 2. Remove `ask flip` completely

- [ ] 2.1 `terminal/commands/repeat.ts`: `ask [path]`, remove `Mode`, `FLIP_HELP`, `/show`, `/know`, `/forgot`, `flip` argument and completion; update `why`, `notes`, `help`
- [ ] 2.2 `database/services/db.ts`: remove `mode` from `Review`; `Repeat` always logs `right|same|wrong|fail|postpone`
- [ ] 2.3 `repeat/stats.ts` and `stats` command: remove `flipped` and the `flip` column; update `notes` and `docs/terminal.md`
- [ ] 2.4 `exchange/layers.ts`: `VERSION = '4'`, `review` rows have 6 cells (no `mode`); `readLayers` accepts v4 and ignores the seventh cell of v3; `READABLE` = 1,2,3,4; update `docs/exchange.md`
- [ ] 2.5 `openspec/changes/operational-terminal/tasks.md`: mark 6.3 (`ask flip`) revoked by the owner; `docs/roadmap.md` stage 3: remove flip from the done modes

## 3. Memory

- [ ] 3.1 `.claude/CLAUDE.md` and `openspec/config.yaml`: one repetition mode only (`ask`, typing), `ask flip` removed 2026-12-24, do not re-add; side order = stored ordered-pair rotation, never random

## 4. Checks

- [ ] 4.1 `repeat/schedule.spec.ts`: deterministic `planRound` for 2, 3 and 4 sides; `qfields` (question-only) interaction; empty sides
- [ ] 4.2 `test` (in-app suite + `debug.service.spec.ts`): sequence `1→2, 2→1, 1→2` across successes; 3-side all ordered pairs; wrong answer repeats same pair; `round` survives `null`, export and import; no `ask flip`, no `/show`, no `flip` column
- [ ] 4.3 Karma specs (`stats.spec.ts`, `layers.spec.ts`): no `flipped`, CSV v4 six-cell `review` rows, v3 still readable
