# Architecture

Memos is a spaced-repetition app in the spirit of Anki, with a terminal as the interface.
Directories are decks, cards are files.

## Layers

```
terminal (view)  ->  ShellService  ->  commands  ->  CoreService  ->  DatabaseService  ->  Dexie (IndexedDB)
                                          \-> TerminalService (session: where the user is)
```

Each layer talks only to the one below it.

| Layer | Folder | Knows about | Does not know about |
| --- | --- | --- | --- |
| View | `modules/terminal/terminal` | lines, input, history | commands, the database |
| Shell | `modules/terminal/services/shell.service.ts` | the registry, tokenizing | how output looks |
| Commands | `modules/terminal/commands` | the core, the session | the database |
| Core | `modules/core` | directories, cards, rules | the terminal |
| Database | `modules/database` | tables, indexes | anything above |

The core is the part that has to stay right. The terminal is one client of it; a GUI or
a Node CLI could be another without touching the core.

## Data model

Two Dexie tables (`database/services/db.ts`):

- `directory`: `id, owner, icon, title, fields[]` (and the optional `priority` and `born`). The root is the owner id `/`
  and is not stored. `born` (unix ms of the creation) is set by `CoreService.mkdir` only and is read only; it is
  not indexed, so it needed no Dexie version.
- `card`: `id, owner, contents[], next, prev, spec`. `owner` is a directory id. `spec` is not indexed;
  its optional fields (`coef`, `laps`, `round`, `review`, `born`...) need no schema version. `spec.born`
  (unix ms of the creation) is set by `CoreService.touch` only and is read only.

Rules that the code keeps (and `test` checks):

- Ids are random 4 characters, retried until free (`CoreService.freeId`).
- A title is unique within its directory and can not contain `/`, be empty, `.` or `..`:
  `cd` and paths rely on it. The index `[owner+title]` is not unique on purpose, the rule
  is checked in `CoreService.mkdir`, so a database that already has duplicates still opens.
- Cards live only in directories, never in the root.
- Removing a directory removes everything below it in **one transaction**
  (`RemoveService.dirById`): there is no state "directory gone, cards left".
- Nothing hangs without a parent. If it happens anyway (old data, a bug), `doctor` finds it
  and `doctor fix` moves it to `/lost+found` instead of deleting.

## Schema changes

Dexie versions live in `AppDB` (`db.ts`). Never edit an old `version(n)`, add a new one.
Indexes over arrays (`fields`, `contents`) were dropped in v2: they were never searched by.
v3 adds the optional `priority` to `Directory` and `Card` (not indexed, so the stores are the same
and no upgrade function is needed: a record without it means "inherit"). Old versions are never edited.
v4 adds the `review` table (`++id, card, at`): the review log, see [terminal.md](terminal.md).
v6 makes it `++id, card, at, &uid` (a unique portable id per line) and gives the lines a signed `delta`; see [exchange.md](exchange.md).

## The console driver (`window.memos`)

For scripts, the DevTools console and agents the app puts one object on `window` at its start (`AppComponent` calls
`exposeMemos()` from `core/console-api.ts`; nothing happens on a server, where there is no `window`):

```ts
window.memos = { db, Dexie, helpers, help };
```

- `db` is **the same** Dexie instance the app uses (`db.directory`, `db.card`, `db.review`): every native chain works, for reading
  and for writing. There is no SQL, no query language and no engine on top; Dexie is the driver. Only the indexes of the schema are
  usable in `where` / `orderBy` (`card`: `id`, `owner`; `review`: `card`, `at`, `uid`); anything else (`next`, `prev`, `priority`,
  `spec`) is read with `filter` / `sortBy`, which work in memory.
- `Dexie` is the class (`Dexie.liveQuery`, ...), `helpers` are thin re-exports of the pure functions of `repeat/` (`intervalOf`, `needOf`,
  `rottenOf`, `generationOf`, `formatSpan`, ...), with no logic of their own.
- `help(topic?)` prints the reference into the console (`core/console-help.ts`): the terminal commands are read from the `COMMANDS` registry (no second list),
  plus the console API, the fields of the tables and recipes; `memos.help('ls')` is the card of one command, `'cards'` / `'reviews'` / `'directories'` /
  `'examples'` are topics, an unknown topic is a friendly line. The text is made by the pure `bannerText()` / `helpText(topic)` (tested without a console);
  `printBanner()` (once per page load, after the object is set) and `printHelp()` only colour it with `%c` (dark `#1e1e1e`, text `#d4d4d4`, green `#57ab5a`,
  dim `#7a7a7a`, monospace), with plain text when there is no CSS. There is no `window.help`: Firefox has its own.
- A write through it skips `CoreService`: no unique-title check, no review line. The script keeps the card shape (`spec`, `next`, `prev`).
- Examples (waves by generation, the most rotten cards, a filter by tag or priority) are in [MEMOS.md](MEMOS.md#console-api).

## Settings

The color theme (`memos.theme`), the text font (`memos.font`), the emoji font (`memos.emoji`) and the line space (`memos.line`) are the only settings.
They are kept in `localStorage`, not in the database, so `drop` does not reset them.
Both work the same way: a `data-theme` / `data-font` attribute on `<html>` switches CSS
variables in `styles.scss`. See `core/services/theme.service.ts` and `font.service.ts`.
The font files live in `src/assets/fonts` (with a note about their license) and are fetched
only when a font that needs them is chosen.
