# Plan: Wall Race with 12 walls per player

How to give each Wall Race player 12 walls instead of 10, while Walls keeps 10. The game is in
[games/wall-race.md](../games/wall-race.md); the layout design in
[ADR 0013](../adr/0013-walls-board-layouts.md), which this plan amends.

Status: built (2026-12-19) and merged to `main` the same day
([PR 28](https://github.com/josemn24/xesmona-telegram/pull/28)).

## Why

Decided (2026-12-19) after play tests: Wall Race's board has two more rows than Walls, and 12
walls give more real play. A bot vs bot simulation backs up the cost side of the decision.
It played 1,000 Normal games and 300 Hard games (search depth 3) per setup:

| Hard (Normal)                   | Walls, 10 | Wall Race, 10 | Wall Race, 12 |
| ------------------------------- | --------- | ------------- | ------------- |
| Plies per game                  | 74 (78)   | 75 (83)       | 86 (96)       |
| Share of the game with no walls | 28% (32%) | 17% (21%)     | 11% (14%)     |
| Starting player wins            | 51% (42%) | 48% (54%)     | 56% (55%)     |

Games get about 15% longer and the wall-free race at the end shrinks. The balance between the
seats doesn't change beyond noise. Bots use nearly all their walls, so these numbers compare
setups; they don't predict human games.

## Scope

- **Wall Race only.** Walls stays at 10, and its tests must not change.
- **No database change.** The state already stores `wallsLeft`, and nothing in `supabase/`
  checks it. No migration and no deploy order.
- **No bot change.** The AI reads `wallsLeft` from the state and has no wall count of its own.
- **Games already started** keep the walls they have: their stored `wallsLeft` started at 10.
  A rematch or a new game starts with 12, because `initialState` comes from the board.
- **One PR** to `main`, from `feature/wall-race-12-walls`.

## Steps

### A. Engine (`packages/games/src/walls/`)

1. `paths.ts`: add `wallsPerPlayer: number` to `Layout` (and so to `Board`). Set `WALLS` to 10
   and `WALL_RACE` to 12.
2. Remove `WALLS_PER_PLAYER`. Its comment says "in every layout", which stops being true, and
   leaving it exported would let new code read the wrong count. It has three users:
   - `engine.ts` `initialState` reads `board.wallsPerPlayer`.
   - `playout.test.ts` checks `walls placed + walls left = 2 × board.wallsPerPlayer` for each
     variant.
   - `WallsGame.tsx` (step B).
3. Fix the stale comments: the `engine.ts` header says "10 walls per player", and the
   `paths.ts` header still says "Wall Race 9×13".
4. Tests:
   - `wall-race.test.ts`: the start position has `wallsLeft: [12, 12]`.
   - New test: a Wall Race player places a 12th wall, and a 13th is refused with
     `no_walls_left`.
   - `engine.test.ts` (Walls) keeps `[10, 10]` unchanged: it is the guard that Walls didn't move.
   - Fixtures such as `wallsLeft: [9, 10]` in `wall-race.test.ts` are arbitrary positions and
     can stay.
5. Bot: no code change. Run `ai.test.ts`, including Hard's time budget on the 9×11 board.

### B. Mini App (`apps/miniapp-games/src/walls/`)

1. `WallsGame.tsx`: `WallsLeft` takes the total from `variant.board.wallsPerPlayer` instead of
   `WALLS_PER_PLAYER`, so Wall Race shows 12 bars and `n/12`. Update the comment that says
   "ten small bars".
2. Check that the player bar still fits with 12 bars and a long name at 375 px and 320 px
   wide. The bars are 2 px wide with 1 px gaps, so they need about 6 px more.
3. Check that the tray (`WallTray.tsx`) and the "no walls left" notice have no count of their
   own. The search for `10` found none.

### C. Bot and server (`apps/bot-games`)

Nothing to change. The chat texts, command descriptions and `/help` don't mention a wall
count. `api.db.test.ts` builds Walls states with `wallsLeft: [10, 9]`, which is still right
for Walls.

### D. Docs

1. [games/wall-race.md](../games/wall-race.md):
   - Rules, the board bullet: "**12 walls**", with the decision date and the reason (two more
     rows; play tests).
   - "Same as Walls, on purpose": change the "10 walls per player, as in Walls" line to say
     12, and why.
   - Engine: the line "the 10 walls per player stay a constant shared by both games" becomes
     "the walls per player are part of the layout". Add a row "Walls per player | 10 | 12" to
     the layout table.
   - Competitive mode: keep 3+2 for now and note that games are about 15% longer.
2. [ADR 0013](../adr/0013-walls-board-layouts.md): an inline amendment, dated, as ADR 0019 and
   ADR 0010 do. The layout gains `wallsPerPlayer`, and Wall Race no longer keeps Walls' 10.
   Add "amended 2026-12-19" to its status line.
3. Leave [games/walls.md](../games/walls.md), the games catalogue and the project overview as
   they are: they say nothing about Wall Race's wall count.
4. Set this plan's status to done when it ships.

### E. Verify and release

1. `pnpm check` (lint, typecheck, test, build).
2. Locally (`pnpm dev`), in the Mini App:
   - Wall Race vs bot: 12 bars and `12/12` for both players. Place 12 walls; the 13th is
     refused.
   - Walls vs bot: still 10 bars and `10/10`.
3. In Telegram, with the test bot through the tunnel: start `/wallsrace` in a group with a
   second account and play a few walls on a phone.
4. Merge and deploy. The server and the Mini App ship together. A Mini App left open from
   before the deploy shows `12/10` until it reloads. That is cosmetic: the server checks the
   count.

## After release

- Watch whether 3+2 is enough for Wall Race's longer games in competitive mode. If players
  lose on time more often than in Walls, give Wall Race its own preset in `TIME_CONTROLS`.
- The simulation found a Hard-bot loop in fewer than 1% of Wall Race games (both search depth
  3 bots shuffle sideways on the bottom row). Production Hard searches deeper against a human,
  so it isn't part of this change. Look at it on its own if it shows up in real games.
