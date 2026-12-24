# Tasks

Source text: `Plans/operational-plan.md`. `[x]` is done and checked, `[ ]` is not done. Every group lands its
checks in `test` (`modules/debug/services/debug.service.ts`), which Karma runs too
(`debug.service.spec.ts`): verify with
`set CHROME_BIN=C:\Program Files\Google\Chrome\Application\chrome.exe&& npx ng test --watch=false --browsers=ChromeHeadless`
and `npx tsc -p tsconfig.app.json --noEmit`.

## 1. Queue: `queue` / `que`

- [x] 1.1 `repeat/queue.ts` (pure): `dueOrder` (due cards, the most needed first, equal need by id), `questionOf` (never random), `parseQueue`, `queueTable`; `ask` uses the same `dueOrder`
- [x] 1.2 `queue [full|f|N] [path]`: `due`, `total`, `next in dd:hh:mm` when empty; a table `id question need wait` ending with `showing N of M due`; read only, an empty queue is not an error
- [x] 1.3 Name decided: main `queue`, alias `que`; the question is the question-only sides, else the first filled side
- [x] 1.4 Checks: `queue.spec.ts` (order, ties, limit, `of M`, parsing); `test` compares the order with `ask`

## 2. Start over: `nullify` / `null`

- [x] 2.1 `null <card id>`: `prev = next = now`, no confirmation (decided by the owner)
- [x] 2.2 `null <dir>`: every card under it, one transaction (`UpdateService.cardsSchedule`, `CoreService.rescheduleMany`), only after the word `confirm`; anything else changes nothing
- [x] 2.3 The target is resolved as in `edit` (a title in the current directory wins, `whatIs`); it is in `help`
- [x] 2.4 Checks in `test`: one card, directory without the word, directory with `confirm` (others untouched), unknown name, `help null`
- [x] 2.5 `null` keeps `laps`, `fails`, `maxReached` and the review log

## 3. Priority

- [x] 3.1 `priority?` on `Directory` and `Card` (a whole number, bigger = earlier, default 0); Dexie `version(3)`, older versions untouched
- [x] 3.2 Inheritance `card ?? directory ?? the one above ?? 0` (`directoryPriorities`, `effectivePriority`); a loop in the tree gives 0, never hangs
- [x] 3.3 Order of `ask` and `queue`: priority, then need, then id; `queue full` shows a `prio` column when any is set
- [x] 3.4 `edit <dir|card> priority:N`, `priority:` or `priority:default` removes it; refused for a word or a repeat; `ls` shows it
- [x] 3.5 Export and import: CSV version 2 has a `priority` cell for `dir` and `card`; version 1 files still import
- [x] 3.6 Checks: `queue.spec.ts` (inheritance, override, negative, 0, loop), `edits.spec.ts`, `test` (German 30 before History 20 although History is more overdue, nested inherit, own card 5, export/import, schema v3)

## 4. Meta fields of a card

- [x] 4.1 Stored in `spec` (not in a separate `meta` object: no new schema, the CSV carries it): `maxInterval`, `coef`, `tip`, `tags`, `laps`, `fails`, `maxReached`
- [x] 4.2 `edit <card> max:1d coef:1.5 tip:`text` tags:#a,#b` (and `+a`, `-a`, nothing clears; `max:`, `coef:default`, `tip:` remove); everything is checked before the write
- [x] 4.3 Order of a right answer: the growth (`coef`, else 2), then the cut to `maxInterval`; also for `/same`
- [x] 4.4 `/tip` shows the tip of the card (else the hidden answer); with a tip the growth is 0.75 of itself, never below 1 (decided: `coef * 0.75`)
- [x] 4.5 Counters in numbers, no log: `laps` +1 on a right answer, `maxReached` only grows, `fails` +1 only on `/nullify`; a wrong answer changes none; written with the schedule in one transaction (`CoreService.record`)
- [x] 4.6 `find #food #street`: the cards with all the tags; any other word makes it a plain text
- [x] 4.7 Checks: `meta.spec.ts`, `inspect.spec.ts`, `test` (coef 1.5, cut by max, tip, fail, `null` keeps the counters, wrong answer, tags, refusals)
- [x] 4.8 Decided: `fails` counts `/nullify` only; the leech limit counts `fails` (see 6.4)

## 5. Tables for `ls` and `find` (asked by the owner)

- [x] 5.1 `terminal/services/table.ts` (cell width of emoji, `fit`, `renderTable`, no vertical bars) and `listing.ts`
- [x] 5.2 `ls [d|c] [full] [page]`: blocks `* Directories` and `* Cards`, a column per side, `next` (`due` or `in dd:hh:mm`), `prio` when set; the next-page hint keeps the filter
- [x] 5.3 `ls full` / `f`: `rest prio max coef laps fails best tags tip aside`; `-` is not set; `find [-f]` prints the same per directory
- [x] 5.4 Checks: `table.spec.ts`, `listing.spec.ts`, `test` (`ls full`, two tables, pages)

## 6. Review log, leeches, modes

- [x] 6.1 `review` table (Dexie `version(4)`, `++id, card, at`): `kind`, `at`, `rest`, `tip` (no `mode`: removed with flip); written in the same transaction as the schedule; removed with its card (`rm`, `rmdir`)
- [x] 6.2 `stats [path]`: `today`, `7 days`, `all`: right, wrong, fail, accuracy, postponed, tip (no flip column); counts cards, leeches, put aside (`repeat/stats.ts`, pure)
- [x] 6.3 `ask flip [path]`: `/show`, `/know`, `/forgot`; `/know` needs `/show`; typed text is not an answer; logged as `flip` — **REVOKED by owner (2026-12-24):** removed completely in `openspec/changes/deterministic-side-order`; do not re-add
- [x] 6.4 Leech: the 8th fail (`LEECH_FAILS`) tags the card `leech` and puts it aside (`spec.suspended`); `ask` and `queue` skip it; `edit <id> suspended:no|yes`; a card with the tag is not put aside again
- [x] 6.5 Checks: `stats.spec.ts`, `queue.spec.ts`, `listing.spec.ts`, `test` (log lines, stats, leech, take back, removal of lines)
- [ ] 6.6 Modes: type with N attempts (1-3), then fail
- [ ] 6.7 Modes: choose 1 of N variants (needs distractors)
- [ ] 6.8 Modes: a number with confirmation
- [ ] 6.9 Directions: `original -> translation` and back as separate schedules of one card (changes the schedule model; discuss the model first)
- [ ] 6.10 Modes: listening (needs audio fields, roadmap stage 6)
- [ ] 6.12 Daily limits of new cards and reviews
- [ ] 6.13 The leech action as a setting (limit per directory, only tag without putting aside)

## 7. Open points and cleanup

- [x] 7.1 Open decisions of the plan are closed: the name (`queue`, alias `que`), the question (question-only sides, else the first), `null <card>` without confirmation, the leech counts `fails`
- [x] 7.2 The `test` command runs under Karma (`debug.service.spec.ts`), so a new check cannot silently be left out
- [ ] 7.3 Remove what exists only for old data (CSV version 1; "`priority` absent = inherit" stays, it is the model) now that compatibility is not a goal (owner, 2026-12-24); decide what to remove
- [ ] 7.4 A very wide `ls full`: a narrow window wraps the lines (columns are cut at 28 cells, `tip` at 24); decide on a per-column choice or a vertical card view

## Postponed indefinitely (owner decision, 2026-12-24)

- **SM-2 / FSRS / grading curves / "smart" schedulers**: NOT wanted and NOT planned in the near term.
  The schedule stays plain `age * coef` (default `x2`) plus `coef`, `maxInterval`, `tip`. The `review`
  log is for `stats` and history export, not for training a scheduler. Do not implement or re-propose
  it without an explicit new decision from the owner (also recorded in `.claude/CLAUDE.md` and
  `openspec/config.yaml`).
- **Export of the review log** (second layer of CSV + `export --no-log`): moved out to
  `openspec/changes/export-review-log`.

