# Tasks

Format and design: `proposal.md`, `design.md`, `specs/points-journal/spec.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

Owner decisions: `Plans/questions.md`, section D (closed: extend the review journal with
`delta`, no new command — `stats` shows it, balance is the dynamic total power, chips signed,
no animations).

## 1. Delta in the review journal

- [x] 1.1 `Review.delta: number` (`intervalAfter - intervalBefore`); `ReviewKind` gains `manual`; `KINDS` in `exchange/layers.ts` includes it
- [x] 1.2 Dexie v6 (shared with `export-stats-log`'s `uid`): `review: '++id, card, at, &uid'`; `delta` not indexed; old rows get delta 0
- [x] 1.3 `CoreService.record`/`logReview`: compute and store the delta (`right`/`same` actual growth, `fail` = `-intervalBefore`, `postpone` = 0); `CoreService.reschedule` (`edit next:`/`prev:`) writes a `manual` line with the signed delta
- [x] 1.4 CSV version 6 review row `review,<uid>,<cardKey>,<at>,<kind>,<rest>,<tip>,<delta>`; old versions 3–5 read delta 0; `manual` valid on import
- [x] 1.5 Karma: delta cases (2d -> 4d, same old 10d/new 20d -> +10d, 30d -> 0, tip, `maxInterval`, postpone/wrong/auditor 0, manual signed)

## 2. `stats` shows the journal

- [x] 2.1 pure period aggregation by local day: income (sum of +), expense (sum of -), net = income - expense; `manual` not counted as an attempt
- [x] 2.2 `stats` plain periods table gets `income | expense | net` columns; a `balance` line shows the dynamic total power of the base (deleting a card lowers it)
- [x] 2.3 `docs/MEMOS.md` `stats` section, `usage`/`notes`; no new command; `stats -c` unchanged
- [x] 2.4 tests: income/expense/net per period, balance = `status` total power, balance after removing a card, empty journal zeros/no NaN

## 3. Chips

- [x] 3.1 right answer chip shows the signed delta in green (`+03:13:44`); fail (`/nullify`, `/forgot`) shows the loss in red (`-30:00:00`)
- [x] 3.2 no animation on the chips (owner: "пока что без анимаций")
- [x] 3.3 in-app `test` and Karma for the chip text/colors; `docs/MEMOS.md` ask section follows

## 4. Docs and checks

- [x] 4.1 `docs/exchange.md` (kind `manual`, `delta` cell), `openspec/config.yaml`
- [x] 4.2 in-app `test`: journal deltas, stats income/expense/net/balance, chips
- [x] 4.3 Karma green, `npx tsc -p tsconfig.app.json --noEmit` clean
