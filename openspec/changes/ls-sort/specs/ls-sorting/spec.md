# Spec Delta

## Purpose

Give `ls` deterministic sorting by the card's decay, strength, last repeat, time until next repeat and
current queue order, with explicit page size and root-only recursion.

## ADDED Requirements

### Requirement: Rotten measure
The system SHALL define `rotten` as the share of a card's own interval spent past its due moment:
`rottenOf(card, now) = max(0, now - card.next) / max(card.next - card.prev, MIN_INTERVAL)`, equal to
0 while `now <= card.next`. It SHALL be a pure function and SHALL NOT modify `needOf`, `dueOrder` or
the schedule.

#### Scenario: Two overdue cards
- **WHEN** card A is 6 hours overdue with a 24-hour interval and card B is 10 hours overdue with a 100-hour interval
- **THEN** `rotten` is 25% for A and 10% for B, so `rotten desc` puts A before B

#### Scenario: Not due
- **WHEN** a card has `next > now`
- **THEN** its `rotten` is 0

### Requirement: `ls -s` sorting criteria and directions
`ls` SHALL accept `-s <criterion[:asc|:desc]>` (alias `-s` with no value is an error), in any order
with existing flags. Criteria and aliases: `rotten`/`r` (key `rottenOf`, default `desc`),
`interval`/`i` (key `next - prev`, default `desc`), `last-repeat`/`last` (key `now - prev`, default
`desc`), `repeat-in`/`in` (key `next - now`, default `asc`), `queue`/`q` (due cards in `dueOrder`:
`effectivePriority desc → needOf desc → id asc`, followed by the remaining cards; direction fixed).
`:asc` and `:desc` SHALL override the default direction of numeric criteria; ties SHALL break by
`id asc`. Sorting SHALL happen before slicing.

#### Scenario: Default directions
- **WHEN** the owner runs `ls -s rotten`, `ls -s interval`, `ls -s last` or `ls -s in` without a direction
- **THEN** the orders are respectively `rotten desc`, `interval desc`, `last-repeat desc` and `repeat-in asc`

#### Scenario: Explicit direction and alias
- **WHEN** the owner runs `ls -s i:asc`
- **THEN** cards are ordered by `next - prev` ascending, then by `id` ascending

#### Scenario: Queue order
- **WHEN** the owner runs `ls -s queue` on cards with priorities and due dates
- **THEN** due cards appear in the exact order `ask` would take them, followed by non-due cards

### Requirement: `-all`, `page[:size]`, scope and directories
Without `-all` and without `page[:size]`, `ls` SHALL show the first 10 cards. `-all` SHALL remove the
card limit and imply `-s queue`; an explicit `-s <criterion>` combined with `-all` SHALL keep the
explicit criterion while removing the limit. `page[:size]` SHALL skip `(page - 1) * size` cards after
sorting and show up to `size`, where `size` defaults to 10; when fewer cards remain, all remaining
cards SHALL be shown. `page < 1`, `size < 1`, an unknown criterion or a bare `-s` SHALL be errors.
Directories SHALL always be shown in full, with no cap. At `/` only, `ls` SHALL gather cards from
the whole directory tree; in any other directory it SHALL gather only direct cards of that directory.
Directories in the table remain direct children. Table columns SHALL NOT change.

#### Scenario: Third page of a hundred
- **WHEN** the owner runs `ls -all 2:100` on 250 cards
- **THEN** 100 cards starting from the 101st are shown, in `queue` order

#### Scenario: Second default page
- **WHEN** the owner runs `ls -all 2` on 25 cards
- **THEN** 10 cards starting from the 11th are shown, in `queue` order

#### Scenario: Root and nested scope
- **WHEN** `ls` is run at `/` and a card lives in `/French/Verbs`
- **THEN** that card is listed; when `ls` is run in `/French`, only direct cards of `/French` are listed

#### Scenario: Many directories
- **WHEN** a directory has 12 subdirectories
- **THEN** `ls` shows all 12 directory rows
