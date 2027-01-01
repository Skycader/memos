# Spec Delta

## Purpose

Opening the browser console shows a styled Memos banner and `memos.help([topic])` explains the
console API and the terminal commands from the existing registry.

## ADDED Requirements

### Requirement: Console startup banner
When the app starts and `window.memos` is exposed, the console SHALL show a styled panel once
per page load: a green `MEMOS` badge, dark background, monospace text, with `db`, `helpers` and
`memos.help()`. The banner SHALL NOT be printed again during the life of the page, and SHALL
stay silent on the server (SSR).

#### Scenario: App starts
- **WHEN** the app bootstraps in the browser
- **THEN** the console has one banner mentioning `window.memos`, `db`, `helpers` and `memos.help()`

### Requirement: `memos.help()`
`window.memos.help` SHALL be a function; `memos.help()` SHALL print a reference with the
terminal commands taken from the command registry (name and description), the console API
(`memos.db.directory/card/review`, `memos.help(...)`) and quick-start examples. Styling SHALL
use console CSS with a plain-text fallback; text SHALL stay copyable. No global `window.help`
SHALL be defined.

#### Scenario: Full help
- **WHEN** the user types `memos.help()`
- **THEN** the output lists every command of the registry and the console API with examples

### Requirement: `memos.help(topic)`
`memos.help(name)` for a command name or alias SHALL print that command's usage, description,
why and examples from the registry. Topics `'cards'`, `'reviews'`, `'directories'` SHALL explain
the table fields and ready chains (including that only indexed fields support `where`/`orderBy`),
and `'examples'` SHALL print recipes. An unknown topic SHALL print a friendly message
(`No help for "x". Try memos.help()`) and SHALL NOT throw.

#### Scenario: One command
- **WHEN** the user types `memos.help('ls')`
- **THEN** the output has the usage line and examples of `ls`

#### Scenario: Unknown topic
- **WHEN** the user types `memos.help('nope')`
- **THEN** a friendly no-help message is printed and no error is thrown
