# Tasks

Format and design: `proposal.md`, `design.md`, `specs/stats-export-log/spec.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

Owner decisions: `Plans/questions.md`, section B (closed: `--log-only`, two books, journal
import with dedupe by unique id, `clearlog` / `--last-month` / `--range`, windows = trailing
30 days from now).

## 1. Unique id of a review line (CSV v6)

- [ ] 1.1 `Review.uid: string`: Unix ms of the event, suffix `-2`, `-3` if that uid already exists; `CoreService.logReview` / `record` sets it for new lines
- [ ] 1.2 Dexie version 6: `review: '++id, card, at, &uid'`; migration fills `uid` for existing rows from `at` (id suffix for duplicates)
- [ ] 1.3 `exchange/layers.ts`: CSV version 6, `review,<uid>,<cardKey>,<at>,<kind>,<rest>,<tip>,<delta>` (`delta` from `points-journal`, kind `manual` allowed); read versions 1–5 (no `uid`/`delta` -> generated uid, delta 0)
- [ ] 1.4 Karma specs for the uid generation, the migration and the v6 row shape

## 2. `export --log-only` and `--range`

- [ ] 2.1 `exchange.service.ts`: `--log-only` writes `memos` header + `reviews` + `review` rows only, no `dir`/`card` rows; `cardKey` is the card's database id; empty log -> no `reviews` marker
- [ ] 2.2 pure range parser/resolver: `--range:D` = `at >= now - D*DAY`; `--range:A:B` = `now - B*DAY <= at < now - A*DAY`; whole non-negative ints, `B > A`; bad values usage error; `MONTH = 30 * DAY` for `--last-month`
- [ ] 2.3 `export` command: flags `--no-log`, `--log-only`, `--range:<days>[:<days>]` (`--range` with `--no-log` is a usage error); window limits the journal layer only; update `usage`, `why`, `examples`, `notes`, Tab completion
- [ ] 2.4 report says how many review lines were written, like bare `export`

## 3. Import of the journal (`--log-only` files)

- [ ] 3.1 `import` accepts a file with no `dir`/`card` rows: reads `review` lines, attaches by `cardKey` = existing card id, one transaction
- [ ] 3.2 dedupe by `uid`: skip lines whose `uid` already exists in `db.review`, count them; skip and count lines whose card id is missing; malformed file still refuses everything
- [ ] 3.3 version 1–5 files keep importing as before (generated uids for old review rows)

## 4. `clearlog`

- [ ] 4.1 `CoreService` / database service: `clearReviewLog(window?)` -> one transaction (all rows, rows below `keepFrom` for `--last-month`, or rows of a `[from, to)` range for `--range`), returns count; nothing else touched
- [ ] 4.2 command `clearlog [--last-month|--range:<days>[:<days>]]`: confirm word `clear`; no flag clears all; `--last-month` keeps `at >= now - 30 days`; `--range` clears inside its window; flags mutually exclusive; output `Cleared N review lines`; empty / nothing to delete is not an error; `usage`, `why`, `examples`, `notes`
- [ ] 4.3 after clear: `stats` reflects the rest, `status` Today reviewed updates, `card.spec` (laps, fails, maxReached, review, round, born) and directories unchanged

## 5. Docs and checks

- [ ] 5.1 `docs/MEMOS.md` (command map, `export`/`import`, `clearlog` section), `docs/exchange.md` (v6, `uid`, empty book 1), `openspec/config.yaml`
- [ ] 5.2 `debug.service.ts` in-app `test`: export mode shapes, `--range` export selected lines only, log-only export -> clearlog -> import restores `stats`, double import dedupe, `--last-month` and `--range` boundaries, cancel keeps log, card specs survive
- [ ] 5.3 Karma green, `npx tsc -p tsconfig.app.json --noEmit` clean
