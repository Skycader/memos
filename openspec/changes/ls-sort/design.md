# Design

## Context

`lsOptions` in `terminal/commands/navigation.ts` parses `d|c|dc`, `full|-f|-full` and a page number in
any order. `CoreService.list(owner, kinds, page)` sorts directories by title, then slices both dirs
and cards by `PAGE_SIZE = 20`; `GetService.cardsByOwner` returns direct cards of `owner` in database
order with `offset().limit()`. No card sorting exists. `needOf` in `repeat/schedule.ts` is
`(now - next) / (coef * max(interval, MIN_INTERVAL))`, which is `rotten / coef` with a 5-minute floor;
`dueOrder` in `repeat/queue.ts` sorts `effectivePriority desc → needOf desc → id asc`.

## Rotten, not integrity

The owner renamed the intended base criterion from "integrity" to **rotten**: the share of a card's
own interval that has been spent past `next`.

```ts
export function rottenOf(card: Schedule, now: number): number {
  const overdue = now - card.next;
  if (overdue <= 0) return 0;
  return overdue / Math.max(intervalOf(card), MIN_INTERVAL);
}
```

- 6 h overdue with a 24 h interval → `6 / 24 = 0.25` (25%).
- 10 h overdue with a 100 h interval → `10 / 100 = 0.10` (10%).
- Not due → `0`, so `rotten desc` puts due cards first and the most decayed among them at the top.

A separate function is deliberate: `needOf` divides by `coef` (default 2) and floors the denominator
at `MIN_INTERVAL`. Using `needOf` for `rotten` would halve every percentage on default cards and change
it on cards with a custom `coef`. `ls -s queue` still delegates to `dueOrder`, so it matches `ask`
exactly.

## Criteria, directions, aliases

`parseLs` accepts `[-s <criterion[:asc|:desc]>]`, `-all`, `page[:size]` alongside the existing
`d|c|dc` and `full|-f|-full` in any order. `-s` with no value or an unknown criterion/size throws
`Usage: ls ...`.

| Criterion | Aliases | Key | Default direction |
|---|---|---|---|
| `rotten` | `r` | `rottenOf(card, now)` | `desc` |
| `interval` | `i` | `intervalOf(card) = next - prev` | `desc` |
| `last-repeat` | `last` | `ageOf(card, now) = now - prev` | `desc` |
| `repeat-in` | `in` | `card.next - now` | `asc` |
| `queue` | `q` | `dueOrder`: `effectivePriority desc → needOf desc → id asc`, then remaining cards | fixed |

`:asc` and `:desc` override the default direction for the four numeric criteria; ties break by
`id asc`. For `queue`, direction is not configurable. Only `suspended` cards are never hidden by
sorting (filtering is unchanged).

## `-all`, pages, scope, directories

- Without `-all` and without `page[:size]`: first **10** cards.
- `-all`: no card limit, and implies `-s queue`. An explicit `-s <criterion>` together with `-all`
  keeps the explicit criterion while still removing the limit.
- `page[:size]`: skip `(page - 1) * size` cards after sorting, show up to `size` (default `size = 10`).
  `ls -all 2` skips 10; `ls -all 2:100` skips 100 and shows 100 starting from the 101st. Fewer
  available cards simply show all remaining. A `size` below 1 or a `page` below 1 is an error.
- Directories are **always all**, with no cap (owner recommendation: at most 10 directories per
  directory; not enforced).
- Root-only recursion: when `ctx.terminal.getPath()` is `/`, gather cards of every directory in the
  tree (`cardsUnder('/')` or equivalent); in any other directory gather only direct cards of that
  owner. Directories in the table remain direct children.
- Table columns and their alignment/widths are unchanged.

## Implementation notes

Because sorting must precede slicing, `ls` reads the full candidate card set for the current scope
into memory, sorts with the pure comparator, then applies `skip`/`take`. `CoreService.list` may gain
an overload or `ls` may call `cardsUnder` + `dirByOwner` directly through the core (never Dexie from
the command). `lsOptions` and the new sort helpers stay pure and unit-tested.

## Tests

- `rottenOf` / `ls-sort` specs: 25% vs 10% example, not-due → 0, each criterion's key and default
  direction, `:asc`/`:desc` override, `id` tie-break, `queue` equality with `dueOrder` including
  priorities.
- `lsOptions` specs: `-s rotten`, `-s i:asc`, `-s last-repeat`, `-s repeat-in`, `-s queue`, `-all`,
  `-all 2`, `-all 2:100`, combinations with `d|c|full`, rejection of bare `-s` and bad sizes.
- `cardTable` / in-app `test` / Karma: directory dump has no cap; root `/` lists cards from
  subdirectories while a nested directory does not; `ls -all 2:100` skips 100, shows 100 (or fewer).
