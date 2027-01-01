# Tasks

Format and design: `proposal.md`, `design.md`, `specs/status-adults/spec.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

Open decisions for the owner: `Plans/questions.md`, section A.

## 1. Core (`repeat/status.ts`, `repeat/status.spec.ts`)

- [ ] 1.1 `Status.adults` replaces `Status.children`: card with `intervalOf(card) > ADULT_INTERVAL_MS` (24 h; exact 24 h is not an adult); rest 0 / new cards are not adults (no suspended state after `remove-suspended`)
- [ ] 1.2 `weakest` for the block is the weakest adult only: shortest rest among adults, ties more `fails`, older `born`, smaller `id`; no adults -> `undefined`
- [ ] 1.3 render: `⬟ Adults   N / M cards (rest > 24h)`, bar and share `N / M` (fuller = better), `weakest` only for adults; keep the folder icon + id of the weakest card
- [ ] 1.4 `status.spec.ts`: adults count, exact 24 h is not an adult, no adults, empty scope, weakest ignores children (rest <= 24h), weakest order ties, icon + id output
- [ ] 1.5 Due bar: line keeps `due / total cards`; bar and percent show the Resting share `(total - due) / total` (6 / 328 due -> 98%); `status.spec.ts` covers it

## 2. Command, UI, docs, checks

- [ ] 2.1 `status` command passes the directory icon of each card so `weakest` shows the folder icon
- [ ] 2.2 `debug.service.ts` in-app `test` regexes follow the Adults block
- [ ] 2.3 `docs/MEMOS.md` (`status` section, command map, examples) and `openspec/config.yaml` describe Adults (`rest > 24h`), weakest adult, folder icon
- [ ] 2.4 Karma (`npx ng test --watch=false --browsers=ChromeHeadless`) green, `npx tsc -p tsconfig.app.json --noEmit` clean
