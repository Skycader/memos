# Proposal

## Why

Owner decision (F, 2027-01-01): the point of this task is that **AI/neuro agents can twist the
data however they want** — make a sorting, filtering or search that the terminal commands do
not offer yet. SQL is not needed: a NoSQL chain-of-functions style (like Mongo, or Dexie itself)
is enough. Dexie probably already can do all of it; it just has to be reachable from the global
scope (`window`). The less custom code, the better — reuse Dexie and the existing pure helpers
instead of writing a query engine.

## What Changes

- Expose the existing data in the browser global scope for scripts / DevTools console (and
  therefore for agents):
  - the Dexie database instance (`window.memos.db` or a similar stable global) with its tables
    `directory`, `card`, `review`; every Dexie chain works as-is:
    `db.card.where('owner').equals(id).filter(...).toArray()`, `.reverse()`, `.sortBy()`,
    `.limit()`, `.offset()`, `.count()`, transactions, `db.card.put(...)`, etc.;
  - the existing pure helpers that are not Dexie methods, re-exported without new logic
    (`interval`, `need`, `rotten`, `generation`, `path`/`cardsUnder`-style helpers, if cheap) —
    only as a thin object, no new query language.
  - `window.Dexie` or `memos.Dexie` if useful; the Dexie import stays local (bundled, no CDN).
- No SQL engine, no parser, no terminal command in this task (console global first; a command
  can be added later if wanted).
- Read + write through Dexie is allowed (the owner: "ворочить данными как угодно"); no extra
  safety layer is invented — the database is the same one the app uses.
- Document the global and a few copy-paste examples (waves by generation, top overdue, filter
  by tag/priority); add a check that the global exists and a Dexie chain works.

## Capabilities

### New Capabilities
- `data-driver`: global access to the Dexie database and the existing helpers for custom
  scripts/agents.

## Out of scope

- SQL (parser/engine/dependency): not wanted.
- Custom query DSL / Mongo emulation: Dexie's own chains are the driver.
- New terminal commands / UI.
- Changing the data model or the scheduling rules.
