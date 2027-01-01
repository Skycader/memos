# Terminal

## Why it is built this way

It used to be one `<textarea>` whose text held everything: output, prompt and the line being
typed. A command was fished out of that text (the second line from the end), asynchronous
output was patched in through a placeholder character, and any stray edit could break it.

Now the state is kept apart and the text is only drawn:

| State | Where | What |
| --- | --- | --- |
| `lines` | `TerminalComponent` | everything printed so far |
| `input` | `TerminalComponent` | the line being typed |
| `history` | `TerminalComponent` | previous lines, for ↑ and ↓ |
| the path | `TerminalService` | where the user is (a list of directories) |

## How a line is run

1. The view takes `input` on Enter and puts it in a queue (typing ahead while a command runs
   is fine, the lines run one by one).
2. `ShellService.run(line, output)` splits the line into words with `tokenize`
   (`services/tokenizer.ts`), looks the first word up in the registry and calls
   `command.run(args, ctx)`.
3. The command prints with `ctx.out` / `ctx.err`. Throwing an error is the same as `ctx.err`.
   `Shell` never throws.
4. The view draws what came to `output`. An error is one dark red chip with a white `!` sign (`src/assets/svg/warning.svg`, taken from perk-tree and redrawn: white by default,
   painted with `color`, the mark made of paths so it is centred in its square, copied into the template) and the reason inside it (`.chip-error`, no word
   "Error"; the chip wraps long reasons). `mkdir` and `touch` answer with the chips `📁 directory added` / `🗃 card added`
   and `🏷 <id>` (`CoreService.mkdir` and `touch` give the id back).

Because commands write to an `Output` instead of to the screen, the same code runs in tests
(`ShellService.capture`) and can run in any other view.

## Words and quotes

A word with spaces goes between **backticks**: ``touch `Un chat` `A cat` `` gives two sides,
``cd `My French` `` goes into a directory with a space in its name. Inside backticks, ``\` `` is a
backtick and `\\` is a backslash.

A double quote `"` is an ordinary character, so a side can hold quotes: `touch say "hi"` gives the
sides `say` and `"hi"`. `touch l'ami friend` keeps the apostrophe: a single quote opens a word only at
its start and closes only before whitespace. A backslash outside backticks makes the next character
literal (`a\ b`). The exact rules are in the comment of `tokenize` (the grouping character is the
constant `QUOTE`), and the cases are checked by `test`.

## Paths

`TerminalService.resolve(from, path)` understands `name`, `..`, `.`, `/` and combinations
(`French/Verbs`, `/French`, `../Spanish`). Any name in a path can also be the **id** of a
directory (`cd 4a3x`, as `ls` shows it, like `rm` takes the id of a card; `rmdir`, `mv` and `edit` take a title too); when a title and an id are
the same text, the title wins. **The first name of a relative path is looked up in the whole tree when it is not in the current
directory**: if exactly one directory has that title (or, failing a title, that id) the path starts there, so `cd German` from the
root goes to `/Languages/German`; with two the error lists their paths (`Several directories are named "X": ...`). An absolute path
and the names after the first are never searched for. A bare `cd` goes to the root `/`: unlike in Linux there is no home
directory here. Nothing is cached: every step asks the database,
so the session does not see stale data. After a directory is removed,
`revalidate()` steps the session out of directories that no longer exist.

## Adding a command

1. Write an object of type `TerminalCommand` (`commands/command.ts`) in the file of its
   group (`navigation`, `edit`, `system`, `diagnostics`), or a new one:

   ```ts
   export const hello: TerminalCommand = {
     name: 'hello',
     group: 'system',
     usage: 'hello <name>',
     description: 'say hello',                      // one short line for plain `help`
     why: 'Greets someone, to show how a command is written.',  // for `help hello`
     examples: ['hello  # Hello, world!', 'hello Anna  # Hello, Anna!'],
     run(args, ctx) {
       ctx.out(`Hello, ${args[0] ?? 'world'}!`);
     },
   };
   ```

2. Add it to `COMMANDS` in `commands/index.ts` (the order there is the order inside a group).
3. That is all: `help`, `help hello`, Tab completion of the name and the registry checks in
   `test` pick it up. `test` refuses a command without `why` or `examples`.
   Add `complete(partial, ctx)` if its arguments can be completed (see `cd`).
4. Put what the command must keep true into `test` (`debug.service.ts`), see [testing.md](testing.md).

Rules of thumb: commands call the core, not the database; they throw for errors instead of
printing `(!)` themselves; they are `async` when they touch the database.

A command that takes one of a fixed set of values (`font`, `theme`) follows one pattern:
called bare it shows the current value **and** the available ones, a wrong value says
`Usage: ... <a|b>`, and `complete` returns the values so Tab finishes them.

`font [<name>] [--text:<name>] [--emoji:<name>]` sets two fonts: the text (`default`, `JetBrainsMono`) and the emoji
(`NotoColorEmoji`, the bundled file and the default, or `system`). A bare name or `--text:` changes the text only; the emoji
change only with `--emoji:` (the value is after a colon; `--text=Name` is an error that says so). Both are checked before anything is written. They are the CSS variables `--font-text` and
`--font-emoji` (`data-font`, `data-emoji` on `<html>`), remembered as `memos.font` and `memos.emoji`.

`font line <1-3|default>` sets the space between the lines (the CSS `line-height`, 1.25 by default;
`1,5` works as `1.5`). It is kept in `localStorage` (`memos.line`) and applied through the variable
`--line`, like the font.

## Help

`help` is generated from the registry, nothing is written twice.

- Plain `help` prints the groups (their titles are in `commands/system.ts`) and **one line per
  command**. No examples there, so the list stays short:

  ```
   * Data manipulation

      · touch - create a card (type help touch for more)
  ```

  A title is ` * Title` (one space, a star), the commands under it are `    · name - text`
  (four spaces, a dot), so nothing sticks to the left edge. The constants are at the top of
  `commands/system.ts`.
- `help <command>` prints the usage, the one-line description, then **Why** (what the command is
  for), **Examples** (`# text` after two spaces explains a line) and **Notes** (rules and
  warnings), in the same look.
- `help` is also where the **Planned** list lives (`PLANNED`): move a line out of it when the
  feature works.
- A help ends with **one** empty line before the next prompt. That needs two line breaks at the
  end of the text: the browser does not draw a single trailing one (`withBlankLineAfter`).

## Repetition mode (`ask`)

`ask [path]` shows the cards that are due (`next` is in the past) under the path, the most
overdue first, one at a time. It works like a confirmation: while it runs, every line typed is an
answer or a `/command` of the mode, not a command of the shell, and it is kept out of the history.
`ShellService.card` holds the card on the screen; a command shows one with `ctx.prompt(card)`.

**The path in the prompt.** `╭─axl@memos / (🌎 Languages) / (🇩🇪 German)`: a chip per directory with its icon and title, `/` between them
(the brackets only mark the chips here: they are round pills in a faint gray, `.chip-dir`). The parts come from `services/prompt.ts`
(`pathParts`, pure) and are made anew on every look. The chip text is selectable (`user-select: text`), and the spaces are real text, so a
copy gives `axl@memos / 🌎 Languages / 🇩🇪 German`. A line that was run keeps the path of its moment (`Line.path`); the old
`promptTop`/`promptHost` strings are gone. A directory with no icon is a chip with the title only. `pwd` is plain text, with no icons.

```
╭─axl@memos / (🧪 Demo) / (🇫🇷 French)
[ Original ] [ 🇫🇷 French ]
la maison
[ 22% ] [ 00:13:22 ] [ /help ]
╰─$ <the empty input hints the field to type>
```

- The chips of the last row: **need** (how late the card is, relative to the expected wait; see
  [domain.md](domain.md)), **age** (`dd:hh:mm` since the card was made), the commands.
- The age chip fills with green from the left while you type: the length of the start your text
  shares with the right answer over the length of the answer (`Un` of `Un chat` is 2/7). A wrong
  letter drops the bar back; an answered card keeps the bar it had.
- `exit` or `done` (with or without a `/`) and Esc leave. Tab completes `/commands`.
- Commands: `/postpone [time]` (10m by default, moves only `next`), `/nullify`, `/forgot` (the same fail, the right answer
  is printed whole: `Answer: ...`, and the card stays: the gray hint of the empty input becomes that whole answer and it has to be typed back
  with the same forgiving `matches`; a wrong line keeps the card and the hint; the retype writes no second log line and does not touch the
  schedule; `/same`, `/postpone` and `/nullify` are refused meanwhile; Esc and `/exit` leave, the fail stays), `/same` (a right answer with the growth of 1), `/tip`, `/help`. A wrong answer only says the percent that matches.
- Rules and arithmetic are pure functions in `repeat/schedule.ts`, checked by Karma.

### Listing (`ls`)

`ls [d|c|dc] [full|-f] [-r] [-all] [-s <criterion[:asc|:desc]>] [page[:size]]` prints **tables** (`terminal/services/table.ts`, `listing.ts`): a block `* Directories` and a block
`* Cards`, a table is left out when it has nothing in it. Columns are aligned by the width a monospace font gives them
(an emoji takes two cells), a long cell is cut with `…`; there are no vertical bars, the box characters of a font leave gaps.

```
 * Directories

id    name       sides                    prio
────  ──────────  ─────────────────────  ────
kT9p  🇫🇷 French  Original, Translation  30

 * Cards

id    Original  Translation  next
────  ────────  ───────────  ──────────
aB3x  Un chat   A cat        due
```

- Cards: `id`, a column per side named after the sides of the directory (a question only side starts with `?`), `next`
  (`due`, or `in dd:hh:mm`). `prio` appears when a card on the page has a priority.
- **`ls full`** (or `ls f`, `-f`) adds what a card carries besides its sides:

  | Column | Meaning |
  |---|---|
  | `rest` | Planned rest `next - prev` (time between the last and next review). |
  | `prio` | Priority (z-index-like): bigger = earlier in the queue; `-` = not set. |
  | `max` | Rest cap (`maxInterval`); after a right answer the rest will not grow past it; `-` = not set. |
  | `coef` | Own rest growth multiplier instead of the default `2`; `-` = not set. |
  | `laps` | Number of right answers. |
  | `fails` | Number of fails (wrong answer / `/nullify` / `/forgot`); on the 8th fail the card gets the tag `leech` (it stays in the queue). |
  | `rev` | Number of early auditor checks via `ask -r` (the card's `spec.review` counter). |
  | `best` | Longest rest the card ever reached (`maxReached`); never decreases. |
  | `tags` | Card tags. |
  | `tip` | Hint shown by `/tip` in `ask`. |

  `-` means "not set". It combines with the rest: `ls c full 2`. The hint of the next page keeps the filter, `full`, `--all`, `--sort:`, `--tags:` and the size.
- **The directories are always all of them**, with no limit. **The cards are cut**: a page is 10 cards by default; `ls --page:2`
  is cards 11 to 20, `ls --page:2:100` skips 100 and shows 100 (`--page:page:size`). A page that does not exist is an error.
  **The syntax of options:** an option with a value has it after a colon, split at the **first** `:` (so `--page:3:5` is page 3,
  size 5 and `--sort:queue:desc` is the criterion `queue`, the direction `desc`); a flag without a value has no colon (`-r`, `-f`,
  `--all`, `--recursive`, `--full`). The old `ls 3:5`, `ls -s rotten` and `--page=3` are errors that say what to write. Code: `core/models/options.ts`.
- **`--tags:food,people`** keeps the cards that have **all** the tags of the list (a comma, no spaces, no `#`); the pages count
  the cards that stay.
- **Scope.** `ls` lists only the cards that lie **directly** in the directory. The root `/` has no cards (they are not allowed
  there), so `ls` in `/` prints directories only. **`ls -r`** (`-recursive`) lists the cards of the **whole tree** under the
  directory (`listScope(..., recursive)`); the sides of such a table are `Side 1`, `Side 2` ..., the directories below may name
  them differently. The directories in the table are the direct children either way.
- **`--sort:<criterion[:asc|:desc]>`** (or `-s:`) sorts the cards **before** they are cut, so a page is a piece of the sorted list.
  A bare `--sort` is an error. Equal cards go by id.

  | Criterion | Short | Order by | Default |
  | --- | --- | --- | --- |
  | `rotten` | `r` | how much of its own rest a card has spent late: `max(0, now - next) / max(next - prev, 5 min)`; 0 while not due | biggest first |
  | `interval` | `i` | the planned rest, `next - prev` | biggest first |
  | `last-repeat` | `last` | the time since the last repeat, `now - prev` | biggest first |
  | `repeat-in` | `in` | the time to the next repeat, `next - now` (negative: already late) | smallest first |
  | `queue` | `q` | the order of `ask` (priority, need, id) for the cards that are due, then the others by `next` | fixed |

  `:asc` and `:desc` set the direction of the first four (`ls --sort:i:asc` is the shortest rest first); the order of the queue
  has none. `rotten` is **not** the need of `ask`: it is not divided by `coef` (6 h late with a rest of 24 h is 25%, 10 h late
  with a rest of 100 h is 10%), so it is a measure of decay, not of the order of study. Code: `repeat/rotten.ts`,
  `terminal/services/ls-sort.ts`.
- **`--all`** (`-all` too) takes the limit of cards off and sorts as `queue`, unless `--sort:` says another order (`ls --all --sort:r`).
  With a page it is the piece after it: `ls --all --page:2` skips 10, `ls --all --page:2:100` skips 100 and shows 100.
- `find [-f] [--tags:a,b] [<text>]` prints the found cards the same way, one table per directory under its path; `-f` is the full table.

### The queue (`queue`, alias `que`)

`queue [full|N] [path]` only reads: how many cards are due under the path (the current directory by
default), the total, and when the next card comes if none is due. `que full` (or `f`) lists the first
10 due cards, `que 20` the first 20, as a table `id · question · need · wait` ending with
`showing N of M due`. The set and the order are the ones of `ask` (`repeat/queue.ts`: `dueOrder`,
the most needed first, equal need by id); the question is the side `ask` shows, never a random one.

### Priority of directories and cards

A **priority** says what is asked first, like a z-index: a whole number, **the bigger the earlier**,
negative numbers are fine, nothing set means `0`. Set it with `edit`:

```
edit German priority:30      # a directory, by title or id
edit History priority:20
edit Lzad priority:50        # one card: its own priority wins over the directory's
edit German priority:        # nothing (or `default`): inherit again
```

The priority of a card is: its own, else that of its directory, else that of the directory above it,
and so on up to `0`. So every due card of German (30) is asked before every due card of History (20),
and inside one priority the order is the old one: the most needed first, equal need by id. `ask` and
`queue` share the order (`repeat/queue.ts`: `directoryPriorities`, `dueOrder`). `queue full` adds a
`prio` column once some listed card has a priority other than 0; `ls` prints `priority: N` after
what has one set. Stored as the optional `priority` of `Directory` and `Card` (Dexie version 3, no
index, no upgrade needed: a missing value is "inherit"); it goes through `export` and `import`
([exchange.md](exchange.md)).

### Review log, leeches and the order of the sides

**Review log.** Everything that happens to a card in `ask` is a line of the `review` table (Dexie version 6; indexed by
`card`, `at` and the unique `uid`): `kind` (`right`, `same`, `wrong`, `fail` for /nullify, `postpone`, `manual` for a hand-made
change of the schedule), `at`, the `rest` the card got (0 when it got none), `tip` (a tip was used before it), `uid` (the
portable id: the unix ms of `at`, `-2`, `-3` on a tie) and `delta` (the signed change of the rest, `intervalAfter - intervalBefore`:
`+2 days` for a rest of 2 days that became 4, `-30 days` for `/nullify` or `/forgot` of a card that rested 30, 0 for a wrong answer,
`/postpone` and a right answer of `ask -r`; `edit <id> next:` / `prev:` and `null` write a `manual` line with the change).
`stats` sums the deltas (income, expense, net) and shows the `balance`; a `manual` line is not an attempt. The line is written in the **same
transaction** as the schedule and the counters of the card (`CoreService.record`), a wrong answer and a postponing are
lines of their own (`logReview`). Removing a card or a directory removes the lines of its cards. The log only grows:
there is no command to edit it; `null` and `edit next:`/`prev:` only add a `manual` line, and `clearlog` (see [exchange.md](exchange.md)) removes lines (all, older than 30 days, or a window) without touching the counters. `laps`, `fails` and `maxReached` on the card are its short summary.

**`stats [path]`** reads the log of the cards under the path and prints a table for `today` (since midnight), `7 days` and
`all`: right, wrong, fail, accuracy, postponed, and how many answers were given after a tip (columns `period right wrong fail accuracy postponed tip`). An attempt is
an answer (right, wrong or a start over); `accuracy = right / attempts`, and postponing is not an attempt. The last line
counts the cards and the leeches. Code: `repeat/stats.ts` (pure).
**`show <card id>`** prints one card as a block (`services/card-view.ts`, pure): every side whole, never cut, with its name and role
(`[answer]`, `[question only]`), then `next`, `rest` and the fields. A table cuts a long side with `…`; the width of a side in the `ls`
and `find` tables now follows the width of the screen (`ShellService.columns`, measured by the view in characters before a command
runs, `CommandContext.columns`): the sides share what the other columns leave, never narrower than 12; without a width (a test) 28.

**`status [path]`** is a compact dashboard of the deck under the path (`repeat/status.ts`, pure: `statusOf` counts, `renderStatus`
makes the lines, the command only reads and prints). Icons `⏰︎` (next), `☰` (today), `⌛︎` (due), `⬢` (integrity), `⬟` (adults), `❐` (cards), all monochrome (`⌛︎` has the text selector `U+FE0E`); bars of 10 characters (`▰` / `▱`).
**Reviewed** here is `right + same + fail`: `wrong` is not shown and not counted (it is not a state of a card), `postpone` is counted apart.
Due is `next <= now`; every card of the scope counts. Integrity is `(totalPower - atRiskPower) / totalPower`, the power of a
card is `intervalOf` (next - prev), 100% when there is no power; while something is at risk the percent is at most 99. The line under Today counts the cards left today: due now plus the cards that become due before 23:59:59.999 of the local day (`endOfDay`). **Adults** are the cards with a rest **over** `ADULT_INTERVAL_MS` (24 h, a constant, no flag; exactly 24 h and a new card with rest 0 are not adults), with the share of the scope (`N / total`, a fuller bar is better) and the weakest **adult** (`weakestOf` over the adults: the shortest rest, then more fails, then older `born`, then the id; it is printed with the icon of the card's directory). The bar of **Due** shows the resting share (`(total - due) / total`) while its text stays `due / total`.
**`status -f` / `--full`** (one boolean flag, before or after the path; an unknown flag, a value or two paths give `Usage: status [-f|--full] [path]`)
prints the dashboard, a blank line and the full section (`repeat/generations.ts`, pure: `bucketOf`, `generationsOf`, `renderFull`, `parseStatus`):
the total, the children (`rest <= 24h`), the adults (`rest > 24h`), the median and the mean rest in days with one decimal (`623.5d`), the peak range with its share,
and a vertical ASCII histogram: a y-axis of counts on the left (14 rows, the top is the largest bucket, ticks `round(max * k / 14)`), `|`, `█` bars up from a `+---` baseline,
the labels of all 9 ranges under it and the count of each (`0` too) under the labels. The ranges of the rest are half-open (`1m = 30d`, `1y = 365d`):
`<7d, 7-30d, 1-3m, 3-6m, 6-12m, 1-2y, 2-3y, 3-5y, >5y` (the last from 1825 d). Monochrome, no colour emoji, no `NaN` for an empty scope.
No split by directory, no points, no queue. Tab completes `-f` / `--full` and a path. No scheduler rule is
changed. A flag or two paths are an error; Tab completes a directory.

**`stats -c` / `stats --calendar`** is the calendar view of the same log (`repeat/calendar.ts`, pure: it makes the lines, the command
only parses the arguments and prints them). It draws **vertical ASCII histograms** (`█`): the X axis is the days of the month
(`stats -c`, the default, or `-d:MM.YYYY`, long `--date:MM.YYYY`), the months of a year (`-y`, or `-d:YYYY`) or the hours of a day (`-t`, or
`-d:DD.MM.YYYY`), the Y axis is how many were repeated. The scale follows the biggest bar: up to 10 it is a row per repeat, above it
at most 10 rows in steps of 1, 2, 5, 10, 20, 50 ...; a bar with data is at least one block, an empty period is an empty plot (0..5),
never a division by zero. A bar is 2 characters wide for days and hours, 3 for months (`Jan`); every day is labelled, the hours
`00 03 06 09 12 15 18 21 23` (all 24 are counted). **What is "repeated":** `right + wrong + fail`, the attempts of the log, as in
`stats`; a card answered three times in a day counts three; postponing is not in a bar, it is only counted apart in the total line
under the chart (`Repeated in <period>: N (R right, W wrong, F fail, A% accuracy), P postponed`). The caption says so. Days are local
days. `-d`, `-t` and `-y` without `-c`, `-t` with `-d` or `-y`, `-y` with a month or a day, a date that does not exist
(`13.2026`, `31.04.2026`, a year before 1970), an unknown flag, two paths and `-d` twice are errors. There is no calendar grid, and no
table of days any more. The plain `stats` ends with a line that tells `stats -c` exists.

**`ls` and the icon.** The table of directories has the columns `id icon name sides` (`prio` when one has a priority). The
icon is a column of its own and is always there: `-` when the directory has none (`mkdir German` makes it without an icon, `mkdir 🇩🇪 German` with one;
`edit <title> icon:🌎` changes it), so an empty icon is never a silent gap in front of the title.



**The order of the sides.** There is one repetition mode, `ask` with typed answers (`ask flip` was removed by the owner on
2026-12-24 and does not come back). The side to type is **never random**: the card walks every ordered pair `(shown > typed)`
of its askable sides (not empty, not question only), `from` first, then `to`: `1>2, 2>1` for two sides; `1>2, 1>3, 2>1, 2>3, 3>1,
3>2` for three; `n * (n - 1)` pairs for `n`. The place in the cycle is the whole number `spec.round` on the card (not set: 0;
`pairs[round % pairs.length]`). It goes up by one only on a right answer (`/same` too, in the same transaction as the schedule);
a wrong answer shows the **same pair** again, and `/postpone`, `/nullify`, `null` and `edit` leave it alone (`edit` changes which sides
are question only: `edit <id> 2:?` / `2:!` / `2:?text` / `2:!text`, `??` and `!!` are literal; one side to answer must stay). A question only
side (`touch ?...`) is always shown and never typed, the others take turns. It goes through `export` and `import` inside `spec`.
Code: `repeat/schedule.ts` (`sidePairs`, `planRound`), `repeat/meta.ts` (`tally`).

### The auditor (`ask -r`, `--random`, `--review`)

`ask -r [--max[:N]] [--count:N] [path]` checks cards (`-r`, `--random` and `--review` are one flag; the old `ask r` and `ask random` are errors that say `ask -r`) that are **not due**: the blind spot of `ask`. With the plain rule `age * coef` a card
recalled after 150 days rests 300; if it is forgotten after 10, `ask` finds out 290 days late. `ask -r` pulls such a card
out of the right part of the queue. It takes only the cards under the path (the current directory by default) with
`next > now`; the due ones stay with `ask`. Nothing to audit is not an error
(`Nothing to audit now`). It is the same screen as `ask` (a chip says `audit`), with `/postpone`, `/nullify`, `/same`,
`/tip`, `/help`, `/exit`.

- `ask -r` draws a card at random (uniform). `ask -r --count:3` draws three, never the same card twice in a call.
  Random is **only the choice of the card**: the side is still `planRound` by `spec.round` (see above).
- `ask -r --max` is not random (`--max:N` takes N cards): the longest rest first (`next - prev`), then the fewest audits (`review`), then the id.
  Because a right answer adds 1 to `review`, the next `ask -r --max` goes on to another, equally long card. `ask -r --max:5 French`.
- **A right answer** changes neither `prev` nor `next`: the rest is confirmed, not shortened (`succeed()` would cut a rest
  of 290 days down to twice the age of the card) and not made longer. `spec.review` grows by 1, `spec.round` moves to the
  next pair of sides, `laps` and `maxReached` stay. The review log gets a `right` line with `rest = next - prev`.
- **A wrong answer** is only a `wrong` line: the same card and the same pair are shown again, `review` stays.
- **`/nullify`** is a standard fail: the card is due at once, `fails + 1`, a leech after 8, `review` back to 0.
- `review` (shown as `rev` in `ls full` and `find -f`) is a plain integer, not kept at 0. It goes back to 0 on a fail
  (`/nullify` in `ask` or `ask -r`), on `null <card>` / `null <dir>`, and on a right answer in the official `ask` (`right`
  and `/same`). A wrong answer and `/postpone` leave it. It goes through `export` and `import` inside `spec`.

There is no timestamp, cooldown or second schedule, and no new kind in the log. Code: `repeat/audit.ts` (pure),
`repeat/meta.ts` (`tally`: `audit`, `right`, `fail`), `terminal/commands/repeat.ts`.

**Leeches.** A card that lost its rest down to zero `LEECH_FAILS` (8) times is a leech: it gets **only the tag** `leech` and stays in the queue with its schedule
(`find --tags:leech` finds it). A card cannot be switched off (the old `suspended` state was removed by the owner on
2027-01-01; `spec.suspended` in an old base or file is ignored and never written again): to see it less, lower its
`priority` or postpone it (`edit <id> next:...`, `/postpone`), or rewrite or remove it. The tag is put once. Counted by
`fails`, that is by `/nullify` in `ask`; a wrong answer is not a fail.

### Meta fields of a card

Settings and statistics that live **on the card** (in its `spec`, so they are not sides and `export`/`import`
carry them in the `spec` cell). Set with `edit <card id> ...`, the words can go together and with sides:

| Word | Meaning |
| --- | --- |
| `max:1d` | the longest rest: after a right answer the next rest is cut to it (`30m`, `2h`, `1d`, `01:00:00`); `max:` removes it |
| `coef:1.5` | the own growth of the rest instead of 2 (a number above 0, up to 100); `coef:default` goes back |
| `tip:`text`` | the text `/tip` shows; `tip:` removes it |
| `tags:food,street` | these tags exactly (a comma, no `#`, no `+`); `tags:-food,-street` takes these out, `tags:` clears |

The order of a right answer: the growth (`coef`, else 2) -> the cut to `max`. With a **tip** the growth is a
quarter less (`2` becomes `1.5` as before, an own `coef` is multiplied by `0.75` and never goes below `1`).
Without a tip text `/tip` still shows the answer with hidden letters. `find --tags:food,street` (or `ls --tags:food,street`) finds the cards that
have **all** the tags (with a text too, the sides must hold it as well).

Four **counters** are plain numbers on the card, no log of when: `laps` (right answers, also `/same`),
`fails` (the rest was lost down to zero: `/nullify` in `ask`; a wrong answer is not a fail, it changes nothing),
`maxReached` (the longest rest the card ever had, never made smaller), `review` (early repeats of `ask -r`, see below). The `null` command does **not** reset the first three; it only sets `review` back to 0.
The code is in `repeat/meta.ts` and `repeat/schedule.ts`; every spec of an old card has none of these fields.

### Starting over from the terminal (`nullify`, alias `null`)

`nullify <card id | directory>` is the `/nullify` of `ask` as a command: `prev = next = now`, the card
is due at once, the sides stay. A **card** is reset without a question. A **directory** (title or id,
a title in the current directory wins, as in `edit`) resets every card under it, at any depth, after
you type the word `confirm`; anything else, an empty line or Esc changes nothing. The write is one
transaction (`CoreService.rescheduleMany`): all the cards or none, cards outside the directory are not
touched. Checked by the `test` command (`nullify:` lines).

### Setting the times of a card by hand

`edit <card id> next:X prev:X` writes the two moments of a card, so a card can be made due, or
brought to any state, without waiting. `X` is counted **from now**, not from the old value:

| Typed | Result |
| --- | --- |
| `next:now` | `next` = now: the card may be repeated at once |
| `next:1m` / `next:+1m` | one minute after now |
| `next:-1m` | one minute before now (the card is due) |
| `prev:now`, `prev:1m`, `prev:-1m` | the same for the last repeat |

Units are `s`, `m`, `h`, `d` (`2h`, `-1d`, `90s`); a bare number is minutes. The two can be given
together with sides: `edit Lzad 2:chien next:now`. The report shows the old and the new time as
`yyyy-mm-dd hh:mm:ss`. Everything is checked first: a wrong side or time changes nothing.

## Search (`find`)

`find [--context:<directory>]... [-f] [--tags:<tag,tag>] [<text>]` looks for the text in the sides of the cards, ignoring case; a part of
a side is enough. The words after the options are one text, so ``find Un chat`` is ``find `Un chat` ``.
Each card is printed under the full path of its directory, every part with its own icon (`/🌎 Languages/🇫🇷 French`), with the number of cards at the end.

- `find Un chat`: the current directory and everything under it.
- `find --context:French Un chat` (or `-c:French`): only in the directories titled `French` (all of them, wherever they are).
- `find --context:aB3x Un chat` / `find --context:/French/Verbs Un chat`: by id or by path.
- `--context:` can be repeated: `find --context:French --context:Spanish chat`. The old `find -c French` and `--context=French` are errors.
- `find --tags:food,street`: by tags; `find --tags:food chat`: tag and text together.
- Nothing found prints `Nothing found`, which is not an error. `find` never changes data.

## Keys

↑ / ↓ history, Ctrl+L clears the screen.

**Selecting text.** What you select with the mouse stays selected, so it can be copied (Ctrl+C).
A click on the screen moves the cursor back into the input only when nothing is selected;
focusing the input would drop the selection. The line with the prompt is a `div`, not a `label`,
for the same reason (a label hands the focus to its input on every click). If you start typing
while nothing is focused, the keys go to the input; shortcuts with Ctrl, Cmd or Alt are left alone.

Tab completes the command name, or the last word through the command's `complete(partial, ctx, before)`:
`before` is the words typed between the command name and the last word, so a command knows the position
(`rm -rf <Tab>`, the second word of `mv`, the word after `find --context:`). A name typed in full wins over longer ones
(`rm` + Tab gives `rm `, not a list with `rmdir`). What each command offers (the helpers are in `commands/targets.ts`; a
directory is a title or an id, a card an id, both are those of the current directory unless a path is typed):

| Command | Offers |
| --- | --- |
| `cd`, `queue` (`que`), `ask`, `stats` | directories only, as a path level by level (`French/Ve` -> `French/Verbs`), by title or id; `queue` also `full`, `ask` also `-r`, `--random`, `--review`, `--max:`, `--count:`, `stats` also `-c`, `--calendar`, `-d:`, `--date:`; `ls` also `--page:`, `--sort:<criterion>`, `--tags:`; `find` also `--context:<directory>`, `--tags:`; `font` also `--text:<name>`, `--emoji:<name>` |
| `rmdir`, `rm -rf`, `-fr`, `-r` | directories (title, id) |
| `rm` | cards (id); after `-` the flags |
| `edit`, `null`, `nullify` | the first word: a card (id) or a directory (title, id); the `N:value` words are not completed |
| `mv` | the first word: a card or a directory of here; the second: a directory, as a path |
| `find` | `-c`, `-f`; after `-c` a directory (path, title, id); the text is not completed |
| `ls` | its own words (`d`, `c`, `full`, `-all`, `-s`, ...), after `-s` the criteria; never a directory or a card |

Examples: `fo` -> `font `, `font J` -> `font JetBrainsMono`, `cd Su` -> ``cd `Sub Dir` `` (in backticks when the
name has spaces). When several options fit, the common part is filled in and the options are
listed under the line. `test` checks all of this.
