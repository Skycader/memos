# Design

## Context

`repeat/status.ts` is pure: `statusOf(cards, reviews, now)` builds a `Status`,
`renderStatus(path, status, now)` draws the lines. Today:

- `CHILD_INTERVAL_MS = 10 * HOUR`; `children` = active cards with `intervalOf(card) < CHILD_INTERVAL_MS`
  (a new card has rest 0, so it is a child; exactly 10 h is not a child);
- `weakestOf(cards)` = shortest rest, ties: more `fails`, then older `born` (cards without `born`
  after those with it), then smaller `id`;
- the block is `⬟ Children   N / M cards (rest < 10h)` and the bar is `N / M` (0..100%);
  `weakest: <id> <rest> (<fails> fails)` is appended whenever the scope has active cards.

The other bars: `Due` (line shows `due / total`, bar was `due / total` too: fuller = worse),
`Integrity` (fuller = better).

## Adults instead of children

- **Owner decision: an adult is a card with `rest > 24 h`** (more than a day, symbolic).
  A card with rest exactly 24 h is **not** an adult; a card with rest 0 (new or reset) is not
  either. The old 10 h threshold (`CHILD_INTERVAL_MS`) is dropped.
- `Status.children` becomes `Status.adults`; `statusOf` counts cards with
  `intervalOf(card) > ADULT_INTERVAL_MS` where `ADULT_INTERVAL_MS = 24 * HOUR`.
  The weak/children side, when a count is still needed (e.g. by `status-full`), is the
  complement: `rest <= 24h`.
- Block line: `⬟ Adults   N / M cards (rest > 24h)`; the bar and the percent are `N / M` with
  `M = status.total` (no suspended state exists any more: `remove-suspended`, every card of the
  scope counts in `M` and in `N` when adult).
- `weakest` is computed among the **adults** only: `weakestOf(cards.filter(isAdult))`. With no
  adults it is `undefined` and nothing is printed after the bar.
- Example from the owner: 10 adults of 100 cards → `▰▱▱▱▱▱▱▱▱▱ 10%` (a fuller bar means more
  strong cards, so the rule "fuller = better" holds).
- The `weakest` hint keeps the folder icon of the card's directory and the card id:
  `weakest: <icon> <id> <rest> (<n> fails)`. If the icon is not available (no directory or no
  icon) only the id is shown. `weakestOf` / `StatusCard` gain `icon?: string` (filled by the
  `status` command from the directory of the card).

## Due bar shows the resting share (owner decision)

- The `Due` line keeps its text: `⌛︎ Due  6 / 328 cards` — the due count over the total.
- The bar and its percent after it show the **Resting** share (cards not due):
  `bar((total - due) / total)` and `share(total - due, total)`. 6 due of 328 is `bar(322/328)`
  = `▰▰▰▰▰▰▰▰▰▱ 98%` (the owner's example writes 99%, the rounding is ours). The word `Resting`
  is the meaning of the bar; it is not printed.
- `Integrity` stays as it is (owner: "тут ничего не меняем").

## Tests

- `status.spec.ts`: adults count (rest > 24h; exact 24h is NOT an adult; rest 0 is not),
  empty / no adults → `0 / M`, empty bar, no `weakest`;
- weakest ignores children (a card with rest <= 24h is not named even if its rest is shorter
  than every adult's); ties keep the old order;
- the rendered block shows the icon + id of the weakest adult when the icon is known.
- in-app `test` (`debug.service.ts`): the status checks match the Adults block.
