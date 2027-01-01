# Design

## Context

`suspended` lives in `CardSPEC.suspended` (`core/models/spec.model.ts`) and is touched by:
`repeat/meta.ts` (`parseSuspended`, `applyMeta`, `markLeech` sets `suspended: true`),
`repeat/stats.ts`? (no), `repeat/queue.ts` `dueOrder` filter, `repeat/audit.ts` candidates,
`repeat/status.ts` (`active = cards.filter(!suspended)`), `terminal/services/edits.ts` and
`terminal/commands/edit.ts`, `terminal/commands/repeat.ts` (ask/queue/status notes and the
"put aside after many fails" chip), `terminal/services/card-view.ts` (`aside` row),
`terminal/services/listing.ts` (`aside` column), `terminal/services/ls-sort.ts`/sort specs,
debug self-tests and several Karma specs, docs (`docs/MEMOS.md`, `docs/terminal.md`,
`docs/domain.md`, `openspec/config.yaml`).

## Decision

- Remove the field from the type and from every read/write. There is no `active` filter:
  every card of the scope counts in `status` (Due, Integrity, Adults, full histogram),
  `queue`, `ask`, `ask -r`, `audit`, `ls`.
- **Leech:** after `LEECH_FAILS` (8) fails the card still gets the `leech` tag, but is NOT put
  aside and NOT due-forced by suspension; it keeps its normal schedule (fail already nullifies
  and makes it due at once) and stays in the queue. Help/notes updated.
  *(Open micro-decision: is a leech only a tag now, or should `leech` also do something else?
  Proposed: tag only — the owner can lower priority or postpone.)*
- **`edit`:** `suspended:` is no longer a known meta field; it falls into the unknown-field
  error like any other bad key. `suspended:no` goes away.
- **Old data / CSV:** `spec.suspended` may still exist in old Dexie rows or old `.csv` files;
  it is ignored everywhere (treated as absent). Export/import carries `spec` as JSON; on the
  next write of a card the old key is dropped (`applyMeta` no longer preserves it); import does
  not choke on it (unknown `spec` keys are tolerated as today). No Dexie version bump.
- **Queue / due:** a card that was suspended before becomes a normal card: if `next <= now` it
  is due; its `prev`/`next`/counters are untouched.
- **Tests / docs:** remove the `suspended` specs and checks, replace with checks that suspended
  is gone: `edit <id> suspended:yes` is an error, `ls full` has no `aside` column, a leech
  stays in the queue and in `queue`/`ask`, a card with an old `spec.suspended: true` in the
  database is treated as normal and counted.

## Tests

- Karma: `meta.spec` (parse `suspended` removed; `markLeech` only adds the tag; `applyMeta`
  does not know `suspended`), `queue.spec`/`audit.spec`/`status.spec` (no suspended fixtures or
  filters), `listing.spec`/`card-view.spec` (no `aside`), `ls-sort.spec`, in-app `debug`
  checks.
- `npx tsc -p tsconfig.app.json --noEmit`; Karma green.
