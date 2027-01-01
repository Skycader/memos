# Design

## Context

- `core/console-api.ts` (`exposeMemos()`) sets `window.memos = { db, Dexie, helpers }` from
  `AppComponent` at startup; see `openspec/changes/data-driver/`.
- The terminal command registry (`terminal/commands/index.ts`, `COMMANDS`) holds every command
  with `name`, `aliases`, `usage`, `description`, `why`, `examples`, `notes`.
- DevTools console supports CSS styling of `console.log` via `%c` format specifiers and
  `console.groupCollapsed` / `console.table`. Colors of the Memos dark theme:
  bg `#1e1e1e`, fg `#d4d4d4`, green `#57ab5a`, dim `#7a7a7a`, border `#3a3a3a`.

## Files

- `core/console-help.ts` (new, pure where possible):
  - `bannerSegments()` / `bannerText()` — the startup panel;
  - `helpText(topic?)` — plain text lines (sections, commands, fields, examples) for tests and
    for the no-CSS fallback;
  - `printBanner()` / `printHelp(topic?)` — style the lines with `%c` and write them to the
    console (banner once per page load; a module flag guards against double printing).
- `core/console-api.ts`: `memos.help = (topic?: string) => printHelp(topic)`; call
  `printBanner()` after the object is set (guarded by `typeof window`/`typeof console`).
- Command data for `helpText`: import the registry (`COMMANDS`/`findCommand`) — read only, no
  new copy of the command list. `memos.help('ls')` renders the same fields the terminal `help ls`
  shows (usage, description, why, examples, notes if present).
- Field/table docs for `'cards'`, `'reviews'`, `'directories'` are short static text next to
  the types (Card: id, owner, contents, next, prev, priority, spec; Directory: id, owner,
  icon, title, fields, priority, born; Review: id, card, at, kind, rest, tip, uid, delta;
  indexed vs `filter`/`sortBy` note).
- Examples (`memos.help('examples')`): the recipes already documented in `docs/MEMOS.md`
  console section, kept short.

## Banner content (owner: strict monochrome + green badge)

```
┌─ MEMOS ───────────────────────────────────────────┐
│  window.memos  ·  Dexie in the global scope       │
│                                                   │
│  db        .directory  .card  .review             │
│  helpers   intervalOf  needOf  rottenOf  ...      │
│  help      memos.help()  → commands, fields,      │
│                           recipes                 │
└───────────────────────────────────────────────────┘
```

- Printed in dark theme colors with a green `MEMOS` badge; CSS is applied with `%c` segments
  so text stays selectable/copyable. In environments without console CSS the same text is
  logged plain.
- Printed once per page load from `exposeMemos()` (after `window.memos` is set), never again
  for the life of the page.

## `memos.help()` output (plain-text outline)

```
MEMOS · console reference
────────────────────────────────────────────────────────
Terminal commands            (same as `help` in the terminal)
  ls         list directories and cards
  touch      create a card
  ask        repetition mode
  stats      repetition statistics + income / expense / net
  status     dashboard of the deck (-f / --full: full state)
  export     export CSV (--no-log, --log-only, --range:...)
  clearlog   clear the review log
  ...        all commands from COMMANDS

Console API
  memos.db.directory / .card / .review   Dexie tables
  memos.help('ls')                       help for one terminal command
  memos.help('cards' | 'reviews' | 'directories')  fields + chains
  memos.help('examples')                 ready recipes

Quick start
  const cards = await memos.db.card.toArray()
  const due = await memos.db.card.filter(c => c.next <= Date.now()).sortBy('next')
  memos.helpers.rottenOf(card, Date.now())
```

- Styled with green section headers, bold command names, dim hints; sections can be collapsed
  groups when printed in a browser console.
- `memos.help('ls')` (or alias `que` etc.): command card from the registry, including usage,
  description, why, examples; `memos.help('cards')` etc.: fields and chains; unknown topic:
  `No help for "x". Try memos.help()` (no throw).
- No global `window.help` (Firefox built-in) — banner says `memos.help()`.

## Tests

- Karma `console-help.spec.ts`: banner text includes `MEMOS`, `window.memos`, `db`, `helpers`,
  `memos.help()`; `helpText()` lists every command from `COMMANDS`; `helpText('ls')` contains
  usage/description/examples; `helpText('status')`; fields topics (`cards`, `reviews`,
  `directories`), `examples`; unknown topic message; styled print with spy on `console.log`
  uses `%c` and doesn't throw; banner printed once per page load.
- in-app `test` (debug.service): `window.memos.help` exists, `helpText('ls')` mentions usage,
  banner/help callable without errors.
- docs (`docs/MEMOS.md` console section, `docs/architecture.md`, `openspec/config.yaml`).
- `npx tsc -p tsconfig.app.json --noEmit`; Karma green.
