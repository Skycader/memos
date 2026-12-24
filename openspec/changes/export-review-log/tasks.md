# Tasks

Format and design: `proposal.md`, `design.md`, `specs/csv-exchange/spec.md`.
`[x]` done and checked, `[ ]` not done. Keep the in-app `test` and Karma green.

## 1. CSV version 3, layer 1 keys

- [x] 1.1 Bump `VERSION` to `3` in `exchange.service.ts`; keep `READABLE` = 1, 2, 3
- [x] 1.2 `exportCsv`: add file-local keys `dN` / `cN` as cell 2 of `dir` / `card` rows; `card` cell 3 is `dirKey`
- [x] 1.3 `importCsv`: read v3 keys into `key → id` (and `key → undefined` for skipped duplicate cards); v1/v2 rows get no keys and import as today

## 2. Layer 2 (review log)

- [x] 2.1 `exportCsv`: include `db.review` in the read transaction; append `reviews` marker and `review,<cardKey>,<at>,<kind>,<rest>,<tip>,<mode>` rows sorted by `at` then `id`, `cardKey` from the exported card's key
- [x] 2.2 `ExportResult`: add `reviews: number` (lines written); `importCsv` report: imported and skipped review lines
- [x] 2.3 `importCsv`: after layer 1, read `reviews` marker + `review` rows; remap `cardKey` → new id and add rows with verbatim `at`, `kind`, `rest`, `tip`, `mode` in the same transaction
- [x] 2.4 Validation: unknown `cardKey`, bad `kind`, non-integer `at`/`rest`, bad row after `reviews` → refuse whole import; lines of skipped duplicate cards are skipped and counted

## 3. `export --no-log`

- [x] 3.1 `export [--no-log]`: default exports both layers; `--no-log` omits the `reviews` marker and all `review` rows; Tab completes `--no-log`; unknown flags give `Usage: export [--no-log]`
- [x] 3.2 `help export` / `help import` and `docs/exchange.md` describe v3, the two layers, `--no-log` and history on import; `docs/roadmap.md` stage 2 and `docs/exchange.md` "What it is not" no longer say the log is absent from CSV (settings still are)

## 4. Checks

- [x] 4.1 `test` (in-app suite + `debug.service.spec.ts`): round trip with reviews (`stats` before export equals `stats` after import: `at`, `kind`, `rest`, `tip`, `mode` preserved after id remap)
- [x] 4.2 `test`: `export --no-log` writes no `reviews` marker and importing it yields zero reviews; `stats` after import stays empty while card counters remain
- [x] 4.3 `test`: bad review row rolls back everything; re-import of the same file skips duplicate cards and their review lines
- [x] 4.4 Karma specs for the v3 CSV writer/reader, quoting and validation
