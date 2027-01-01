# Design

## Context

- `database/services/db.ts` exports a singleton Dexie instance (`db`) with tables `directory`,
  `card`, `review` (Dexie v6 planned: `review: '++id, card, at, &uid'`; `card` indexed by
  `owner`, `next`, ...). Angular services import it; nothing exposes it on `window` today.
- The app is Angular 17 + Dexie 4, bundled (no CDN); the browser DevTools console is available
  to a person and to an agent. In dev mode Angular internals (e.g. `ng.getComponent(...)`) can
  be reached, but that is fragile and not a documented surface.
- The existing pure helpers live in modules (`repeat/schedule.ts`: `intervalOf`, `needOf`,
  `rottenOf`, `generationOf`, `formatSpan`; `core`/`database` services for `cardsUnder`, ...).

## Minimal global surface (F2: minimum custom code)

Expose one documented object, e.g. `window.memos`:

```ts
window.memos = {
  db,        // the same Dexie instance the app uses: db.directory, db.card, db.review
  Dexie,     // if a script wants Dexie utilities
  helpers: { // thin re-exports, no new logic
    intervalOf, ageOf, needOf, rottenOf, deltaOf, formatSpan, signedSpan, parseSpan,
    generationsOf, daysText, bucketOf, generationOf, ...,
  },
};
```

- Setting it: in `AppComponent`/bootstrap or a small provider after the DB is ready (and in the
  server/SSR guard: `typeof window !== 'undefined'`).
- Everything is Dexie's own API, e.g. `await memos.db.card.where('owner').equals('...').toArray()`,
  `await memos.db.card.filter(c => c.next <= Date.now()).toArray()`, `.sortBy('next')`,
  `.reverse()`, `.offset(n)`, `.limit(n)`. Indexed fields: `card.id`, `card.owner`; `review.card`,
  `review.at`, `review.uid`; directories by `id`, `owner`, `title`, `[owner+title]`. `next`,
  `prev`, `priority`, `spec` are NOT indexed: `where('next')`/`orderBy('next')` throw
  `SchemaError` — use `filter`/`sortBy` for them. `db.card.put(card)` works for writes.
- No new DSL, no SQL parser, no wrapping of queries: if Dexie can do it, a script calls Dexie.
- Writing is possible through Dexie (owner: agents can twist the data however they want); the
  same rules as core services are not enforced by a wrapper — a script that writes must keep
  the card shape (`spec`, `next`, `prev`) itself and is responsible for it.
- A terminal command is **not** part of this change (F1: the global scope is the entry;
  `window.memos` is reachable through DevTools / any injected script).

## Examples to document

```js
// waves by generation, like the owner's WebSQL example
const cards = await memos.db.card.toArray();
const now = Date.now();
// ...
console.table(...);
```

Also: top overdue, filter by tag/priority, group by generation with `memos.helpers.generationOf`.

## Tests

- Karma: `window.memos` exists after app bootstrap, `memos.db.card`/`directory`/`review` are
  Dexie tables, a chain (`where('owner').equals(...)`, `filter`, `sortBy`, `limit`, `count`)
  returns rows; `memos.helpers.intervalOf` equals the core function; an in-app `test` check
  that the global is set.
- `npx tsc -p tsconfig.app.json --noEmit`; Karma green.

## Open points

- Exact name (`window.memos` proposed vs `window.db`) — `window.memos` is namespaced and safe.
- Whether to expose the Angular core service as `memos.core` (possible later, not needed for
  Dexie chains; keep the surface minimal now).
- No SQL, no new command, no dependency.
