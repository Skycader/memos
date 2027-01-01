# Proposal

## Why

Every bar of the `status` dashboard has an unwritten rule: **the fuller it is, the better**.
The `Children` block breaks it: 90 / 100 cards as children fills 90% of the bar, yet a base
of 90% young (weak) cards is a bad state, not a good one. The owner wants the block read the
other way round: **Adults** (old, strong cards), so a fuller bar means a stronger base. The
`weakest` hint must then name the weakest **adult**, never a child.

## What Changes

- Replace `Children` with `Adults` in the `status` dashboard: count the cards whose rest
  (`next - prev`) is **greater than 24 h** (owner decision: more than a day, symbolic — the old
  10 h threshold is dropped). Line: `⬟ Adults   N / M cards (rest > 24h)` with the bar and
  share `N / M` (fuller = better).
- `weakest` after the Adults bar names the weakest **adult** only: shortest rest among adult
  cards (> 24 h; ties as today: more `fails`, older `born`, smaller `id`). A child is never
  named there; with no adults the hint is omitted.
- `Status.children` becomes `Status.adults`; `statusOf` / `weakestOf` and their specs follow.
- The folder icon + id of the weakest card stay visible next to `weakest` (owner wants the folder
  icon of the card's directory shown besides the id).
- `Due` keeps its text (`⌛︎ N / M cards`, the due count) but its bar and percent show the
  **Resting** share (cards not due: `(total - due) / total`), so fuller = better (owner:
  "write Due, but the visual bar shows Resting").
- Docs (`docs/MEMOS.md`, `openspec/config.yaml`), the in-app `test` and Karma specs follow.
- Already in the working tree (unrelated to the count): the second `❐` line reuses the Today
  prefix, so both `❐` sit in the same column in any terminal.

## Capabilities

### New Capabilities
- `status-adults`: the Adults block of `status`, its bar direction, the weakest-adult hint and
  the Due bar showing the resting share.

## Out of scope

- No new flag, no new data field, no CSV/Dexie change.
