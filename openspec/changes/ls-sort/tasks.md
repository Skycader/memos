# Tasks

Format and design: `proposal.md`, `design.md`, `specs/ls-sorting/spec.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

## 1. Pure sorting

- [ ] 1.1 `repeat/rotten.ts` (or `repeat/schedule.ts`): `rottenOf(card, now) = max(0, now - next) / max(intervalOf(card), MIN_INTERVAL)`, 0 while not due; do not change `needOf` or `dueOrder`
- [ ] 1.2 `terminal/services/ls-sort.ts`: criteria `rotten` (`r`), `interval` (`i`), `last-repeat` (`last`), `repeat-in` (`in`), `queue` (`q`); default directions `desc, desc, desc, asc`, `queue` fixed; `:asc`/`:desc` override; `id asc` tie-break; `queue` reuses `dueOrder` + `effectivePriority` with remaining cards after the due ones

## 2. `ls` options and listing

- [ ] 2.1 `navigation.ts` `lsOptions`: accept `-s <criterion[:asc|:desc]>` and `-all` in any order with `d|c|dc`, `full|-f|-full`, `page[:size]`; default `page = 1`, `size = 10`; reject bare `-s`, unknown criteria, `page < 1`, `size < 1`
- [ ] 2.2 `core.service.ts` / `navigation.ts`: `-all` removes the card limit and implies `-s queue` unless an explicit `-s` is given; directories always listed in full with no cap; `page[:size]` skips `(page - 1) * size` and shows `size`
- [ ] 2.3 root-only recursion: on `/` gather cards of the whole tree, in other directories only direct cards; directories remain direct children; do not touch `cardTable` columns
- [ ] 2.4 `navigation.ts` `usage`, `why`, `examples`, `notes`, `complete` and `docs/terminal.md`: document `-s`, criteria, aliases, directions, `-all`, `page[:size]`, root recursion, unlimited directories

## 3. Memory and checks

- [ ] 3.1 `.claude/CLAUDE.md` and `openspec/config.yaml`: record `rotten` definition and `ls -s` / `-all` rules
- [ ] 3.2 `repeat/rotten.spec.ts` / `terminal/services/ls-sort.spec.ts`: 6/24 = 25% vs 10/100 = 10%, not-due = 0, all criteria, directions, tie-break, `queue` with priorities
- [ ] 3.3 `terminal/commands/navigation.spec.ts` or `listing.spec.ts`: `lsOptions` forms and errors, no directory cap, root recursion, `ls -all 2:100` offset/size
- [ ] 3.4 in-app `test` and Karma green; `npx ng build`, `npx tsc -p tsconfig.app.json --noEmit`, `npx openspec validate ls-sort --strict`
