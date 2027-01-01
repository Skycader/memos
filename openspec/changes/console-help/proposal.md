# Proposal

## Why

Opening DevTools console on Memos now shows only the app's logs; a person or an agent does not
see at a glance that `window.memos` exists, what is inside it, or which terminal commands are
available. The owner wants the console to meet the user with a small stylish "remote control":
a startup banner in the Memos colors and `memos.help()` that prints the command reference
(reusing the terminal command registry) plus console/Dexie examples.

## What Changes

- **Startup banner**: when the app starts (after `window.memos` is exposed), print one styled
  panel to the console — a green `MEMOS` badge, dark `#1e1e1e` background, `#d4d4d4` text,
  monospace, a thin frame; it shows `db`, `helpers`, `memos.help()` and a hint to copy commands.
  Printed once per page load, not on every command.
- **`memos.help()`**: prints a detailed reference in the console:
  - terminal commands (same list as `help` in the terminal, from the `COMMANDS` registry:
    name/alias, description; no duplicated hand-written list);
  - console API (`memos.db.directory/card/review`, `memos.help(...)`, tables fields);
  - quick-start examples for Dexie chains.
- **`memos.help(topic)`**:
  - a command name or alias (`memos.help('ls')`, `memos.help('status')`): that command's card —
    usage, description, why, examples (from the registry);
  - `'cards'`, `'reviews'`, `'directories'`: fields of the table + ready chains;
  - `'examples'`: recipes (waves by generation, top overdue, tag/priority filters, offset/limit
    pages, writing a card);
  - unknown topic: a friendly `No help for "x" — try memos.help()` line, no exception.
- Style: strict "terminal" monochrome with one green accent (Memos dark theme colors), CSS via
  `%c` in DevTools; all text is copyable; `console.groupCollapsed` for sections is allowed;
  plain fallback text when styling is not supported.
- `memos.help()` stays a function of `window.memos` (no `window.help`, to avoid clashing with
  the Firefox built-in `help`; the banner tells the user to type `memos.help()`).
- Docs (`docs/MEMOS.md` console section, `docs/architecture.md`, `openspec/config.yaml`), Karma
  and in-app `test` checks; help output is produced by a pure function so it can be tested
  without the browser console.

## Capabilities

### New Capabilities
- `console-help`: startup console banner and `memos.help([topic])` over the existing command
  registry and data-doc.

## Out of scope

- No SQL, no new query engine, no new terminal command (the terminal `help` stays as it is).
- No dependency; no changes to data/Dexie/CSV.
- No `window.help` alias (Firefox has a built-in `help`).
