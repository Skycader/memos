# Design

## Context

`ask` walks due cards (`next <= now`) via `dueOrder` / `cardsUnder`, writes every outcome through
`CoreService.record`, and keeps plain integer counters in `CardSPEC` (`laps`, `fails`, `maxReached`,
`round`). `tally` in `repeat/meta.ts` maps a result to counter changes; `record` writes spec, schedule
and one `review` line in the same transaction. CSV v4 carries `spec` in layer 1 and `review` rows in
layer 2, so a new `spec` field needs no format change.

## Decision: `spec.review` is the audit mark and the ranking tie-breaker

```ts
/** How many times the card was repeated early, before its due date (ask r). Not set: 0 */
review?: number;
```

No `lastAudit` timestamp and no cooldown: the counter answers both "was this audited?" and "how many
times?". It lives in `spec` so export/import and `null` keep it; only the three events below change
it. `ls full` adds a `rew` column next to `laps`/`fails`/`best`.

| Event | `review` | Schedule |
|---|---|---|
| `ask r` correct answer | `+1` | unchanged (`prev`/`next` as they were) |
| `ask r` wrong answer | unchanged | unchanged, `wrong` logged, same pair shown again |
| `ask r` `/nullify` | `0` | `nullify(at)`: due at once, `fails + 1`, leech at 8 |
| Official `ask` `right` / `same` | `0` | `succeed` / `same` as before |
| Official `ask` wrong, `/postpone`, `null`, `exit` | unchanged | as before |

`record(id, 'audit', { prev: card.prev, next: card.next }, how)` is the minimal path: `tally` handles
`'audit'` as `review + 1`, `round + 1` (successful answer advances the side cycle), and leaves `laps`,
`fails`, `maxReached` untouched. `record` computes `rest = next - prev`, i.e. the confirmed existing
rest, and logs `kind: 'right'`; no `ReviewKind` or CSV change. `/nullify` in `ask r` uses
`record(id, 'fail', nullify(at), ...)`, which calls `tally(..., 'fail')` → `review: 0`, `fails + 1`,
`markLeech`.

**Why not `succeed()` on audit success:** `grow()` computes `now - prev`. For a card with `prev` 10
days ago and `next` in 290 days, `succeed()` would set `next = now + 20 days`, shortening the rest
by 270 days instead of confirming it. Passing the unchanged `{ prev, next }` to `record` avoids that.

## Candidate selection and `max`

Candidates: cards under the resolved path (same directory/subtree logic as `ask`), `card.next > now`
(strictly not due), `!card.spec.suspended`.

- `ask r` / `ask random [path]`: uniform random choice among candidates. Randomness applies **only to
  which card is picked**, never to which side is asked (`planRound` stays deterministic).
- `ask r max [path]`: sort by `(card.next - card.prev) DESC`, then `(card.spec.review ?? 0) ASC`,
  then `card.id ASC`, take the first. The longest interval is the right edge of the queue; the
  smallest `review` prefers cards not yet audited. Because a successful answer increments `review`,
  the same card drops behind equally long, less-audited cards on the next `ask r max`.
- Optional positive integer `N` (`ask r <N>`, `ask r max <N>`) draws up to N cards per invocation;
  default 1. Once a card is answered right, it stays in the candidate pool (its `next` is unchanged),
  so within one invocation N draws avoid repeating already drawn card ids.
- Empty candidates: print `Nothing to audit now`, not an error.

## Command shape

`ask r [max] [N] [path]` (alias `ask random`), parsed with the same path/argument helpers as `ask`.
`ask` itself is untouched. Mode inside an audited card reuses `askOne` with a flag `audit: true`:
`/tip`, `/postpone`, `/nullify`, `/same`, `/help`, `/exit` work as in `ask`; on a correct typed answer
the handler calls `record(id, 'audit', { prev, next })` instead of `record(id, 'right', succeed(...))`,
and prints the unchanged remaining rest. `/postpone` and `/nullify` work unchanged (the latter resets
`review` through `tally`). `ask r` does not loop over the due queue when the audited card finishes.

## Tests

- `repeat/meta.spec.ts` or `repeat/schedule.spec.ts`: `tally` for `'audit'` (`review + 1`, `round + 1`,
  no `laps`, no `maxReached`), `'right'`/`'same'` reset `review` to 0 and delete the field when 0,
  `'fail'` resets `review` to 0 and increments `fails`, leech at 8.
- Candidate/ranking specs: only `next > now` and non-suspended; `max` sorts by interval desc, then
  `review` asc, then `id`; N draws do not repeat within one call.
- In-app `test` suite and Karma: `ask r` right answer does not change `prev`/`next` and increments
  `review` + `round`; `ask r` `/nullify` is a standard fail; official `right` in `ask` clears
  `review`; `round` rotation and CSV v4 export/import keep `review`.
