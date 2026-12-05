# Plan: Sink the Fleet, phase 2 (play vs bot)

Status: A–D built on `feature/sink-the-fleet` (2026-12-05). `pnpm check` and the database tests
pass; a vs-bot game was played in a browser with signed dev `initData`. Still to do: the phase
1 and 2 Telegram checks, then merge.

## Context

Phase 1 is committed on `feature/sink-the-fleet` (`25332a1`), and the game can be played by two
people. Every other game can also be played against the bot (ADR 0005), and
`docs/games/sink-the-fleet.md` already describes the bot:

- **Placement:** a random valid fleet.
- **Easy:** random shots.
- **Normal:** random shots until a hit, then it shoots around the hit until the ship sinks. It
  skips cells next to sunk ships.
- **Hard:** probability density.
- **Saving:** its moves are saved with the human's, as in Dots and boxes.

Most of the plumbing is already there:

- Giving the engine a `chooseMove` makes the invitations offer "Play vs bot" with its three
  levels, both in groups and inline (`hasBot` in `apps/bot-games/src/games/invitations.ts`).
- `nextTurn` in `apps/bot-games/src/games/turns.ts` already replies in the same save, with runs
  of bot moves (ADR 0015).

The new work:

- the AI itself;
- making sure the bot only uses what its own view shows;
- one fix to the loop that keeps the bot from playing forever;
- texts and a highlight for the bot's runs of shots.

The phase 1 Telegram checks still come first: the bot must not ship on an untested base.

## Steps

```
0  Phase 1 Telegram checks (two accounts; iOS, macOS, Android)        before anything else
A  AI: chooseMove with Easy / Normal / Hard, from the bot's view       (packages/games)
B  Turn loop guard + vs-bot tests                                      (bot-games)        needs A
C  Texts, inline result, Mini App highlight of the bot's run           (bot-games, miniapp) needs A
D  Docs, play vs each level in Telegram                                needs B, C
```

The work stays on `feature/sink-the-fleet`, one commit per step, and phase 1 and 2 are merged
together. If phase 1 is merged first, the work goes on a new branch from `main` instead.

## A. AI (`packages/games/src/fleet/ai.ts`)

`chooseMove(state, seat, level, rng = Math.random): Move`, exported and added to the `fleet`
engine in `index.ts`. Then `hasBot` is true and invitations offer the bot.

- **Setup:** while `state.fleets[seat]` is null, it returns `{ fleet: randomFleet(rng) }` for
  every level.
- **Fairness:** before choosing a shot, it builds `viewFor(state, seat)` and decides only from
  that view: its own shots with their results, and the sunk ships it can see. It never reads
  `state.fleets[other(seat)]`. A test checks this: two states with the same view but different
  hidden fleets give the same move with the same `rng`.
- **Shared helpers**, all working on a view:
  - `untried` (cells not shot yet);
  - `blocked`: misses, plus the cells of sunk ships and the cells around them, reusing the
    "cells around" logic. That logic now lives in
    `apps/miniapp-games/src/fleet/cells.ts` (`around`). Move it into the engine (`engine.ts`) and
    have the Mini App import it from there.
  - `openHits`: hit cells that aren't part of a sunk ship.
  - `remainingLengths`: `FLEET` minus the lengths of sunk ships.
- **Easy:** any untried cell (`pick` from `../engine`).
- **Normal:** hunt and target.
  - With open hits: when two or more hits line up, shoot at the untried ends of that line;
    otherwise at the untried, unblocked neighbours of a hit, up, down, left or right.
  - With no open hits: a random untried cell that isn't blocked.
- **Hard:** probability density.
  - For each remaining length, list every placement (`cell`, `vertical`) that is on the grid
    and covers no blocked cell.
  - When there are open hits, keep only the placements that cover at least one of them, and
    weight each by the number of hits it covers.
  - Each placement adds its weight to every untried cell it covers. Shoot at the cell with the
    highest score; ties are broken with `rng`.
  - Cost: 4 lengths × at most 112 placements × 64 cells, which is trivial (no time budget
    needed).
- **Tests** (`ai.test.ts`), with a seeded rng like `index.test.ts`:
  - Setup gives a valid fleet.
  - Every level only shoots untried cells, and never at cells next to sunk ships (Normal and
    Hard).
  - Normal and Hard follow up a hit next to it, and a line of two hits along that line.
  - Fairness, as described above.
  - Playouts:
    - every level finishes a game against a random fleet within 64 shots;
    - over about 200 seeded games, the average shots to win is Hard < Normal < Easy;
    - over the same games, Hard beats Easy most of the time.
  - Keep these tests fast (a few seconds), as the Walls playouts do.

## B. Turn loop guard and vs-bot flow (`apps/bot-games/src/games/turns.ts`)

The flow already works: the human places their fleet, the bot's turn comes (`turn` = the seat
still to place), and the bot places its own in the same save. Then the turn goes to the human,
who always starts against the bot. A human miss passes the turn, and the bot keeps shooting
until it misses or wins, all in one save.

**Fix the guard.** Today the loop throws when
`moves.length > engine.legalMoves(game.state).length + 1`, counting the _human's_ legal moves
before the move.

- Late in a fleet game that number can be smaller than a legal run of bot hits. For example,
  the human has 2 untried cells left while the bot hits 4 times in a row. The game would then
  fail with "Bot kept the turn too long".
- Replace it with a fixed cap, `MAX_BOT_MOVES = 100`. That is well above the longest run any
  game has (Dots and boxes: 31 lines; Sink the Fleet: 12 hits), and it works for every engine,
  including fleet setup, where `legalMoves` is `[]`. The cap only catches an engine bug. Update
  the comment to say so.

**Tests** in `apps/bot-games/src/games/turns.test.ts`, using `gameOf(..., { mode: 'vs_bot' })`:

- After the human's fleet move, the save holds two moves, both fleets are placed and the turn
  is 0.
- A human miss is followed by a bot run that ends on a miss or a win.
- The guard regression: the human has 2 untried cells and the bot gets 4 hits in a row, and
  nothing throws.

**API test** in `apps/bot-games/src/api/api.db.test.ts`: a vs-bot fleet game, where the human
presses Ready and the answer already shows both players ready.

- Also check that the bot's fleet never appears in the human's view.

## C. Texts and Mini App

**Chat** (`apps/bot-games/src/fleet/text.ts`), like Dots and boxes' `gameText`:

- The bot's name gets its level: "🤖 Bot (Hard)".
- When the bot wins: "The bot wins with 2 ships afloat! 🤖" and the hits line.

**Inline results** (`invitations.test.ts`): add an `sf-vs-bot` result ("Play Sink the Fleet vs
the bot", "Easy, Normal or Hard"), so 14 results in all.

**Mini App** (`apps/miniapp-games/src/fleet/`):

- Against the bot, Ready leads straight to the firing screen (both fleets are saved together),
  so the waiting screen never shows. Nothing to change; just check it.
- **Highlight the bot's run:** one answer can hold several bot shots.
  - Track the shots that arrived since the previous view, using the "derive from the previous
    props" pattern from `dots-and-boxes/Board.tsx` (`seen`/`fresh`).
  - Outline all of them on my grid, with the last one stronger. `Grid` gets a `fresh?: number[]`
    prop next to `last`.
  - This also helps in two-player games when updates are missed while the app is in the
    background.
- `playerName` already shows "Bot (Hard)" and the status line already says "The bot wins! 🤖"
  (`apps/miniapp-games/src/games/status.ts`).

## D. Docs and release

- `docs/games/sink-the-fleet.md`: add a "Bot" table like the other games' pages, set the status
  to phase 2 implemented, and note the guard change.
- `docs/games/README.md`: set the catalogue's bot levels to "Easy, Normal, Hard (probability)".
- ADR 0015: update its consequence about the loop guard, since the bound is now a fixed cap.
- `docs/plans/sink-the-fleet-phase-2.md`: copy this plan there.

## Files to change (main ones)

- New `packages/games/src/fleet/ai.ts` and `ai.test.ts`; `packages/games/src/fleet/index.ts`
  (`chooseMove`); `engine.ts` (`around` moved in)
- `apps/bot-games/src/games/turns.ts` and `turns.test.ts`, `apps/bot-games/src/fleet/text.ts`,
  `apps/bot-games/src/games/invitations.test.ts`, `apps/bot-games/src/api/api.db.test.ts`
- `apps/miniapp-games/src/fleet/{cells.ts,Grid.tsx,FleetScreen.tsx}`
- Docs as listed in D

## Verification

Use Node 24 first in `PATH` (Homebrew `node@24`).

1. Tests:
   - `pnpm --filter @xesmona/games test`: AI tests and playouts.
   - With local Supabase running (`pnpm db:start`), `pnpm --filter @xesmona/bot-games test`.
   - `pnpm check` before each commit.
2. Browser pane, with the dev script that creates a game and signed `initData`
   (`/private/tmp/claude-501/s/523825407300/scratchpad/fleet-dev-game.mts`, given a `vs_bot`
   mode, level and bot player):
   - Ready leads straight to firing.
   - A miss brings a bot run, which is highlighted on my grid.
   - The answer contains none of the bot's unsunk ships.
3. Telegram: "Play vs bot" from `/fleet` in a group and from inline mode, one game at each level.
   - Check the end-of-game message: "🤖 Bot (Hard)" and the hits line.
   - Check Rematch: the human starts again.
4. Regression: one Dots and boxes game against the Hard bot, since the turn loop guard changed.
