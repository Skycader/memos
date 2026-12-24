# Design

## Rotation over ordered pairs

`planRound(card, random?)` in `repeat/schedule.ts` becomes pure and deterministic (no `random`
parameter):

1. `askable` = indices of non-empty sides that are **not** in `spec.qfields` (the `touch ?`
   question-only sides), in their natural order.
2. `pairs` = all ordered pairs `(from, to)` of `askable` with `from !== to`, in lexicographic
   order (`from` ascending, then `to` ascending):
   - 2 sides `[1, 2]`: `(1,2)`, `(2,1)` — length 2;
   - 3 sides `[1, 2, 3]`: `(1,2)`, `(1,3)`, `(2,1)`, `(2,3)`, `(3,1)`, `(3,2)` — length 6;
   - n sides: `n * (n - 1)` pairs.
3. `round = card.spec.round ?? 0`; choose `pairs[round % pairs.length]`. If `pairs` is empty the
   card cannot be asked (already refused when creating/editing it).
4. `shown`: if `spec.qfields` is non-empty, show those sides as today (they are never typed);
   otherwise show `[from]`, so `1→2` displays side 1 and asks for side 2.

### When `spec.round` advances

| Event in `ask` | `spec.round` | Reason |
|---|---|---|
| right answer / `/same` | `+1` (same transaction as schedule, `laps`, `maxReached`) | the round succeeded, move to the next pair |
| wrong answer | unchanged | repeat the **same** pair until answered |
| `/postpone` | unchanged | no answer was given |
| `/nullify` | unchanged | schedule only |
| `null <card>` / `nullify <dir>` | unchanged | owner decision: counter lives in `spec`, `null` does not reset it |
| `edit` / `import` / `export` | value preserved | it is one integer in `spec`, carried in the CSV `spec` JSON |

`CoreService.record` passes the updated `round` into `tally`/`spec` together with the schedule and
counters, so all of them are written atomically. `round` is a plain integer, not an event log.

## Removal of `ask flip`

- `commands/repeat.ts`: `usage: 'ask [path]'`, no `Mode`, no `FLIP_HELP`, no `/show`, `/know`,
  `/forgot`, no `flip` argument; `help ask` and `help stats` updated.
- `database/services/db.ts`: remove `mode` from `Review` (`ReviewKind` stays
  `right|same|wrong|fail|postpone`).
- `repeat/stats.ts`: remove `flipped` from `Period`, `stats` table columns become
  `period right wrong fail accuracy postponed tip`.
- `exchange/layers.ts`: bump `VERSION` to `4`; `review` row becomes
  `review,<cardKey>,<at>,<kind>,<rest>,<tip>` (6 cells). `READABLE` = `1,2,3,4`; when reading v3,
  ignore its seventh (`mode`) cell. v1/v2 unchanged (no keys, no history). Compatibility is cheap
  here because only one cell is dropped.
- `debug.service.ts` (`test`), `debug.service.spec.ts`, `stats.spec.ts`, `layers.spec.ts`,
  `schedule.spec.ts`: remove flip checks, add rotation and v4 checks.

## Memory (so it is not reintroduced)

Add the standing rules to `.claude/CLAUDE.md` and `openspec/config.yaml`: one repetition mode
(`ask`, typing); `ask flip` was removed by the owner on 2026-12-24, do not re-add it; side order is
the stored ordered-pair rotation above, never random.

## Why not the alternatives

- **Derive position from `laps`**: rejected by the owner — the counter is its own field in `spec`,
  independent of successful-review statistics.
- **Reset the counter on `null`**: rejected by the owner — `null` resets the schedule only.
- **Keep `ask flip` hidden from help**: rejected by the owner — remove it completely.
