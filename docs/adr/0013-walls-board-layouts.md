# ADR 0013: Wall Race as a board layout of the Walls engine

- Status: accepted (2026-12-04; proposed 2026-12-04); amended 2026-12-19 (walls per player)
- Builds on: ADR 0012 (what Walls changes in the shared game code)

## Context

Wall Race ([games/wall-race.md](../games/wall-race.md)) is Walls on a 9×11 board where both pawns
start at the bottom and race to the top row. The rules of a turn (pawn moves, jumps, wall
overlaps, the path check, no draws) are the same. What changes is data: the board size, the start
squares and the goal row of each seat. Jumps, alternating starts, 10 walls per player and the
styles stay as in Walls (decided 2026-12-04).

The Walls engine has that data as constants in `packages/games/src/walls/paths.ts` and
`engine.ts` (`SIZE = 9`, `ANCHORS = 8`, `START`, `goalRow`, `WALLS_PER_PLAYER`), and the Mini App
uses the same constants in `geometry.ts` and `Board.tsx`, plus a 180° turn for seat 1.

Options:

1. **Copy the engine** into `packages/games/src/wall-race/`. Two copies of the trickiest rules
   (jumps, overlaps, path check) to keep in step, and two bots later.
2. **A layout parameter for the Walls engine.** One set of rules, two layouts. Principle 4 says
   abstractions wait for the second real case: Wall Race is the second layout.
3. **A variant inside the `walls` game type** (a field in the state or the invitation). One
   command and one entry in the chat, but invitations, texts, rematches and any future rankings
   would have to branch on the variant everywhere.

## Decision

Option 2, with Wall Race as its own game type.

- **Layout:** `{ columns, rows, starts, goalRows }`. `WALLS` is today's 9×9
  layout and `WALL_RACE` the 9×11 one. Board helpers (`square`, `rowOf`, `blockedMask`,
  `step`, the path search, notation) take the layout, and the engine is built from it:
  `walls` and `wallRace` are two `GameEngine`s from one factory, with types `'walls'` and
  `'wall-race'`. Both stay in `packages/games/src/walls/` and `@xesmona/games/walls`.
  _Amended (2026-12-19):_ the layout also has `wallsPerPlayer`, and `WALLS_PER_PLAYER` is gone.
  Walls keeps 10; Wall Race has 12, for its two extra rows
  ([plan](../plans/wall-race-12-walls.md)). The stored state already carries `wallsLeft`, so
  games started before the change finish with the walls they had.
- **The state shape doesn't change**, and the stored state doesn't name its layout: the game
  type does. Walls games already saved keep working, and `encodeMove` stays `{ to }`, `{ h }` or
  `{ v }`.
- **Refactor first, no behaviour change.** The layout lands with every Walls test unchanged and
  passing, including the seeded playouts, before any Wall Race code.
- **Own game type, command and callback prefix:** `wall-race`, `/wallsrace`, `wr`. A new value in the
  `games.game_type` check, as every game so far.
- **Mini App:** the Walls board, tray and drag take the layout and whether the view turns for
  seat 1 (Walls yes, Wall Race no). A Wall Race screen registers under `'wall-race'` in
  `SCREENS` and loads as its own chunk.
- **One bot for both** (Phase 4c): the Walls AI uses only the engine and the layout, so it
  plays either game.

## Consequences

- A third layout (a bigger board, goal squares instead of a row) is a new constant plus tests,
  not new rules. 4 players (Phase 6) still widens `Seat` separately.
- Rule changes that aren't layout data (dropping the straight jump, "equal turns") would need a
  rule flag. None is planned: Wall Race keeps Walls' rules.
- The hot path (the path search, thousands of times per bot move) reads sizes from the layout
  instead of constants. Not measurable at 99 squares; the bot's time budget is checked on 9×11
  in 4c.
- Another `games.game_type` migration, which must be pushed before the code that uses it is
  deployed ([deploy.md](../deploy.md), step 1).
