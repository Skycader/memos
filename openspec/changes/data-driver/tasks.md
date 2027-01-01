# Tasks

Format and design: `proposal.md`, `design.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

Owner decision (F): agents twist the data however they want; NoSQL/Dexie chain-of-functions,
not SQL; expose Dexie in the global scope; minimum custom code.

## 1. Global surface

- [x] 1.1 expose `window.memos` after app bootstrap (guard `typeof window !== 'undefined'` for SSR): `db` (the existing Dexie instance: `directory`, `card`, `review`), `Dexie`, and `helpers` (thin re-exports of existing pure functions: `intervalOf`, `needOf`, `rottenOf`, `generationOf`, `formatSpan`, ...)
- [x] 1.2 no custom query engine / SQL / DSL; no new terminal command; no dependency
- [x] 1.3 document the global and copy-paste examples (waves by generation, top overdue, filter by tag/priority) in `docs/` (`docs/terminal.md` or `docs/architecture.md`), and `openspec/config.yaml`

## 2. Tests

- [x] 2.1 Karma: `window.memos.db.card`/`directory`/`review` are Dexie tables; `where('owner').equals(...)`, `filter`, `sortBy`, `limit`, `count` work; `memos.helpers.intervalOf` matches the core helper
- [x] 2.2 `debug.service.ts` in-app `test`: `window.memos` is set and a sample Dexie chain returns the expected rows
- [x] 2.3 Karma green, `npx tsc -p tsconfig.app.json --noEmit` clean
