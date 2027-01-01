# Design

## Context

- `repeat/schedule.ts`: `intervalOf(card) = max(0, next - prev)`, `succeed` (growth
  `coef`/default 2, 1.5 with a tip, capped by `maxInterval`), `same` (growth 1), `nullify`.
- `CoreService.record` writes the schedule and the review line in one transaction; `logReview`
  writes `{ card, at, kind, rest, tip }` into `db.review` (Dexie v4; `export-stats-log` bumps it
  to v6 for a portable `uid`). `stats`/`summarize` read the log; `status` shows the dynamic
  `totalPower` = sum of `intervalOf` over the cards.
- `edit <id> next:` / `prev:` calls `CoreService.reschedule` directly, no review line today.
- Chips for answers are built in `terminal/commands/repeat.ts`; `success` + `formatSpan(card.next
  - at)` today.

## Storage: extend the review journal (D1)

- `Review` gains `delta: number` (signed ms, `intervalAfter - intervalBefore`; 0 for events that
  do not change the schedule) and `ReviewKind` gains `manual` for a hand-made reschedule.
- Dexie v6 (shared with `export-stats-log`'s `uid`): `review: '++id, card, at, &uid'`; `delta`
  is not indexed, `manual` is just a kind value.
- Written in the same transaction as the schedule:
  - `right`/`same`/`fail`/`postpone` in `ask`, `record`/`logReview` compute and store the delta
    (`fail` = `-intervalBefore`, `postpone` = 0, wrong = 0);
  - `edit next:` / `edit prev:` (`CoreService.reschedule`) computes the delta and writes a
    `manual` line (at = now, rest = new interval, tip = false);
  - `null <card|dir>` already writes a `fail` line; its delta = `-intervalBefore` (0 after
    nullify) — no change of kind.
- Journal = review log; `clearlog` (all, `--last-month`, `--range`) clears deltas with it.
- CSV version 6 review row (with `export-stats-log`): `review,<uid>,<cardKey>,<at>,<kind>,<rest>,
  <tip>,<delta>`. Old versions 3–5 have no delta -> 0 on import. `KINDS` includes `manual`.

## Deltas (D3)

| Event | `intervalAfter - intervalBefore` | Stored delta |
|---|---|---|
| `right` in `ask` (growth 2 / tip 1.5 / `maxInterval`) | actual growth | positive |
| `/same` | new rest = `age * 1` vs old interval | new rest - old (example below: +10d) |
| `/nullify`, `/forgot`, fail in `ask -r`, `null <card|dir>` | `0 - old interval` | negative |
| manual `edit <id> next:` / `prev:` | actual change | signed, kind `manual` |
| `/postpone` | owner: does not change the interval for the score | 0 |
| `wrong` typed answer, right in `ask -r` | none | 0 |

Example (owner): a card with old rest 10 days, answered 20 days after `prev` -> `/same` writes
new rest 20 days (`next = now + 20d`; delta `+10d`, since delta = 20 - 10); `right` would write
new rest 40 days (delta `+30d`).

## `stats` shows the journal (D2, D4)

- No new command. `stats` (plain, not `-c`) periods table gains columns
  `income | expense | net` next to the existing ones:
  - `income` = sum of positive deltas in the period;
  - `expense` = absolute sum of negative deltas (shown with `-`);
  - `net` = income - expense, signed `+dd:hh:mm` / `-dd:hh:mm`.
- Below the table a `balance` line: the current total power of the base (the same number
  `status` shows), computed dynamically from the cards now; deleting a 1-year card lowers it by
  1 year automatically. Not period-bound.
- `manual` rows affect income/expense/net but are not attempts: they do not change
  `reviews`/`right`/`wrong`/`fail`/`accuracy`/`tips` (those count answers only).
- `stats -c` calendar stays as it is (repeats per day/hour); it does not show deltas in this
  change.

## Chips (D5)

- Right answer: green `success` chip + green `+03:13:44` (delta, signed).
- `/nullify` / `/forgot`: red `-30:00:00` (loss).
- No animation (owner: "пока что без анимаций").

## Open questions

- None of D1–D5. (The first `stats` layout with three extra columns may need a narrow-terminal
  check while coding; columns may be shortened, but the content stays.)

## Tests

- `deltaOf` / journal: 2d -> 4d = +2d; same old 10d/new 20d = +10d; 30d -> 0 = -30d; tip smaller gain;
  `maxInterval` cap; postpone 0; wrong 0; auditor right 0; manual edit signed.
- `stats`: income/expense/net per period, `manual` not counted as attempts, balance equals
  `status` total power, balance drops when a card is removed.
- Chips: `+03:13:44` green / `-30:00:00` red, no animation.
- in-app `test` + Karma green, `tsc --noEmit` clean.
