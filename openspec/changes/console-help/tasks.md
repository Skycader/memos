# Tasks

Format and design: `proposal.md`, `design.md`, `specs/console-help/spec.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

Owner decisions: console banner at startup + `memos.help([topic])`; strict terminal monochrome
with a green `MEMOS` badge; no `window.help`; commands come from the existing terminal registry.

## 1. Help content (pure)

- [ ] 1.1 `core/console-help.ts`: `bannerText()` panel (MEMOS badge, `window.memos`, `db`, `helpers`, `memos.help()`); `helpText(topic?)` with sections Terminal commands (all from `COMMANDS`), Console API, Quick start
- [ ] 1.2 topics: command name or alias (`ls`, `status`, ...) -> usage, description, why, examples, notes from the registry; `'cards'`, `'reviews'`, `'directories'` -> fields + chains (indexed vs filter/sortBy); `'examples'` -> recipes; unknown -> friendly `No help for "x". Try memos.help()`, no throw
- [ ] 1.3 `printBanner()` / `printHelp(topic?)`: DevTools styling via `%c` (bg `#1e1e1e`, fg `#d4d4d4`, green `#57ab5a`, dim, monospace; green MEMOS badge, thin frame), text copyable, plain fallback without CSS; collapsed groups allowed

## 2. Wiring

- [ ] 2.1 `console-api.ts`: `window.memos.help = (topic?: string) => printHelp(topic)`; call `printBanner()` once per page load after `window.memos` is set (SSR guard stays)
- [ ] 2.2 no `window.help`; no new command in the terminal registry; no new dependencies

## 3. Tests and docs

- [ ] 3.1 Karma `console-help.spec.ts`: banner text parts; `helpText()` lists every `COMMANDS` name; `helpText('ls')`, alias, `'status'`; fields topics; `examples`; unknown topic; styled `printHelp` uses `%c` and does not throw (spy `console.log`); banner printed once
- [ ] 3.2 in-app `test` (`debug.service.ts`): `window.memos.help` exists, `helpText('ls')` has usage, calling help no error; update `debug.service.spec.ts` names if needed
- [ ] 3.3 docs: `docs/MEMOS.md` console section (banner + `memos.help` topics, examples), `docs/architecture.md`, `openspec/config.yaml`
- [ ] 3.4 `npx tsc -p tsconfig.app.json --noEmit`; Karma green
