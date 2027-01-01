# Tasks

Format and design: `proposal.md`, `design.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

Owner decision (C6): suspended is cut out completely — a card cannot be switched off, only
priority lowered or postponed.

## 1. Model and core

- [x] 1.1 `CardSPEC.suspended` removed from `spec.model.ts`; `repeat/meta.ts`: remove `suspended` from `MetaEdit`/`applyMeta`/parsing, `markLeech` only adds the `leech` tag (no `suspended: true`)
- [x] 1.2 remove suspended filters from `repeat/queue.ts`, `repeat/audit.ts`, `repeat/status.ts` (every card in scope is counted); `repeat/status.ts` uses all cards
- [x] 1.3 `terminal/services/edits.ts` / `commands/edit.ts`: `suspended:` is no longer a known meta field (unknown-field error); remove its examples/notes
- [x] 1.4 `commands/repeat.ts`: remove "put aside (suspended)" chips/messages/notes; leech message says tag only; `queue`/`status`/`ask` descriptions updated

## 2. Listing and UI

- [x] 2.1 `terminal/services/listing.ts`: drop the `aside` column from `ls full`; `card-view.ts`: drop the `aside` row; widths/table specs updated
- [x] 2.2 `terminal/services/ls-sort.ts` / `Sortable`: drop `spec.suspended` typing if unused

## 3. Old data, docs, tests

- [x] 3.1 old `spec.suspended` in Dexie / CSV is ignored (card normal); no Dexie version bump; export no longer writes it for cards next written
- [x] 3.2 docs: `docs/MEMOS.md`, `docs/terminal.md`, `docs/domain.md`, `openspec/config.yaml` — remove suspended/aside; `status-adults`/`status-full` already say all cards count
- [x] 3.3 Karma specs updated/removed: `stats.spec.ts` (meta), `queue`, `audit`, `status`, `listing`, `card-view`, `ls-sort`; add checks that `edit <id> suspended:yes` is an error and a leech stays in queue
- [x] 3.4 in-app `debug.service.ts` checks updated: no suspended leech, `edit suspended:` error, old `spec.suspended` treated as normal
- [x] 3.5 Karma green, `npx tsc -p tsconfig.app.json --noEmit` clean
