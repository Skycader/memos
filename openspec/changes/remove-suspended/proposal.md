# Proposal

## Why

Owner decision (C6, 2027-01-01): **suspended is nonsense — cut it out completely.** A card
cannot be switched off: the owner wants only to lower its priority or postpone it. The existing
`suspended` feature (a card put aside, out of `ask`/`queue`/`status`, set by `leech` after 8
fails or by `edit <id> suspended:yes`) is removed from Memos altogether.

## What Changes

- Remove the `suspended` state and every path that reads or writes it:
  - `CardSPEC.suspended` and the model/meta parsing (`parseSuspended`, `applyMeta` suspended
    branch), `edit <id> suspended:...` (unknown field error), `ls full` / `card-view` `aside`
    row, `leech` putting the card aside (the `leech` tag stays; the card stays in the queue and
    keeps its schedule);
  - filters in `ask`, `ask -r`, `queue`, `status`, `audit`, listing/sort: every card is a
    normal card, due by `next <= now`;
  - `status`/`queue` texts about "put aside (suspended)", `ask` help/notes about leech being
    put aside, docs (`docs/MEMOS.md`, `docs/terminal.md`, `docs/domain.md`,
    `openspec/config.yaml`, `Plans/operational-plan.md` historical note only), in-app `test`
    and Karma specs.
- Old data: `spec.suspended` in an existing card or an old CSV is ignored (not exported again,
  card counts as normal) — no Dexie version change is needed (`spec` is a JSON field).
- A leech (8 fails) keeps the `leech` tag only and stays in the rotation; the owner can lower
  its `priority` or postpone it (`next:` / `/postpone`) if wanted.
- The earlier `status-adults` / `status-full` specs drop the "not suspended" wording: all cards
  in the scope are counted.

## Capabilities

### New Capabilities
- (none — a removal/cleanup task; see `tasks.md`)

## Out of scope

- No replacement "disabled" state, no new card flag.
- No change to priority, schedule, review log, CSV version (the `spec` JSON just never writes
  `suspended` again).
- `remove-suspended` is the prerequisite cleanup for the `status-adults` / `status-full` card
  counts.
