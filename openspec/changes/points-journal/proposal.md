# Proposal

## Why

The owner wants the repetition to feel like a game with a visible score: repeating a card
grows its rest (2 days -> 4 days) and that growth is **earned** right here and now (+2 days);
starting a card over after `/forgot` is a **loss** (e.g. -30 days). "20 cards reviewed today"
says little; income, expense and net profit per day (the review journal) show the player's
daily contribution, and the answer chips show the signed gain at once (`+03:13:44` instead of
the new rest, and `-...` for a loss).

## What Changes (owner decisions: D1–D5)

- **No new table, no new command.** The review journal already registers a transaction per
  answer (`right`/`same`/`wrong`/`fail`/`postpone`); it now carries a signed `delta` of the
  card's rest and a new kind `manual` for a hand-made reschedule. The journal is cleared by
  `clearlog` like the rest of the log (D1).
- Delta = `intervalAfter - intervalBefore`, `interval = next - prev`:
  - `right` in `ask` (also with a tip / `maxInterval`): the actual growth;
  - `/same`: the actual change (`age * 1`, so a card due 10 days ago and answered 10 days
    later gets `+20 days`, where a right answer would get `+40`) (D3);
  - `/nullify`, `/forgot`, a fail in `ask -r`, `null <card|dir>`: `0 - intervalBefore` (loss);
  - manual `edit <id> next:` / `prev:`: the actual change, written as kind `manual` (D3:
    "in ask mode, and manual change too");
  - `/postpone`: **does not change the interval** for the score (0, not an income) (D3);
  - a wrong typed answer and a right answer in `ask -r`: 0.
- **`stats` shows the journal** — no separate command (D2). The periods table gets
  `income | expense | net` columns (today / 7 days / all), and a `balance` line shows the
  current total power of the base, computed **dynamically** from the cards in the database; a
  removed card (e.g. a 1-year interval) automatically lowers the balance by 1 year (D4).
- Chips: a success shows `+03:13:44` in green, a loss `-03:13:44` in red; **no animations**
  for now (D5).
- `help`, Tab completion, `docs/MEMOS.md`, `docs/exchange.md` (CSV version 6: `uid`, `delta`,
  kind `manual`), `openspec/config.yaml`, in-app `test` and Karma specs follow.

## Capabilities

### New Capabilities
- `points-journal`: the signed delta on journal lines, `stats` income/expense/net/balance and
  signed chips.

## Out of scope

- No `invoice` / `ledger` command — `stats` is the only display (D2).
- No rank/levels yet (D4: postponed).
- No animations on chips (D5).
- No change to the plain `age * coef` schedule: the journal only reads the change.
