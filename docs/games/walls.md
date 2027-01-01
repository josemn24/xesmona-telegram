# Walls

- **Status:** implemented for 2 players (Phase 4a, released 2026-12-04); bot built in Phase 4c
  (in production). For 4 players there is a game of its own, [Walls Four](walls-four.md) (Phase 6,
  designed). Variant on a 9×11 board: [Wall Race](wall-race.md)
  (Phase 4b).
- **Where:** Mini App, opened from an invitation in the chat, like Four in a row.
- **Engine:** `packages/games/src/walls/` (built in Phase 4 step E; bot in `ai.ts`, Phase 4c)
- **Bot handlers:** `apps/bot-games/src/walls/` (built in Phase 4 step F; offered in chats from step G)
- **Mini App:** `apps/miniapp-games/src/walls/` (built in Phase 4 step G; pawns light for seat 0, dark for seat 1)
- **Decisions:** [ADR 0005](../adr/0005-play-vs-bot.md),
  [ADR 0007](../adr/0007-opening-mini-apps-from-chats.md),
  [ADR 0009](../adr/0009-mini-app-sessions-and-realtime.md),
  [ADR 0010](../adr/0010-message-renders-and-expiry.md),
  [ADR 0012](../adr/0012-second-mini-app-game.md) (what Walls changes in the shared code)

Own name and design. Don't use "Quoridor" (registered trademark), not in code, texts or
BotFather descriptions.

## Rules

- **Board:** 9×9 squares. Each player has one pawn and **10 walls**.
- **Start:** seat 0's pawn starts in the middle of the bottom row, seat 1's pawn in the middle
  of the top row. Each player's goal is the row where the other one starts.
- **Turn:** a player either moves their pawn or places one wall. Passing isn't allowed.
- **Pawn moves:** one square up, down, left or right, unless a wall or the board edge is in the
  way.
- **Straight jump:** if the other pawn is on the adjacent square, the pawn jumps over it to the
  square behind, unless a wall or the edge is behind the other pawn.
- **Diagonal jump:** if a straight jump is blocked by a wall or the edge, the pawn may move to
  either square beside the other pawn instead, unless a wall is in the way.
- **Walls:** a wall is two squares long and lies in the grooves between squares, horizontal or
  vertical. It can't stick out of the board, overlap another wall or cross one at its middle.
- **Paths stay open:** a wall can't leave either pawn without a path to its goal row. Every
  placement is checked with a breadth-first search for both pawns.
- **Win:** the first pawn to reach its goal row wins. There are no draws.

The path check ignores pawns, but a pawn can still never be left without a move, so there is
no pass. A pawn with no move would have the other pawn as its only open neighbour, and every
other open neighbour of that square is a jump target, so both pawns would sit in a closed
pocket of two squares with no path to either goal row unless the game were already won. Two
humans could shuffle forever; idle games expire as in ADR 0010 (24 hours waiting, 7 days idle).

## Engine

`packages/games/src/walls/`, exported as `@xesmona/games/walls`, implementing `GameEngine` with
`type: 'walls'`. Files: `engine.ts` (rules), `paths.ts` (BFS and shortest path), `notation.ts`,
`ai.ts` (Phase 4c), `index.ts` and tests next to each one.

### Coordinates

- **Squares:** `row * 9 + column`, rows 0–8 from the top, columns 0–8 from the left, always as
  seen by seat 0. Seat 0 starts at 76 (row 8) and wins on row 0; seat 1 starts at 4 (row 0)
  and wins on row 8.
- **Wall anchors:** walls are placed at the 8×8 points where four squares meet, index
  `row * 8 + column` (0–63). Anchor `(r, c)` touches squares `(r, c)`, `(r, c+1)`, `(r+1, c)`
  and `(r+1, c+1)`.
  - A **horizontal** wall at `(r, c)` blocks moves between rows `r` and `r+1` in columns `c` and
    `c+1`.
  - A **vertical** wall at `(r, c)` blocks moves between columns `c` and `c+1` in rows `r` and
    `r+1`.
- **Overlap rules** in anchor terms: a new wall is illegal if the same anchor has any wall
  (crossing or duplicate), if a horizontal wall exists at `(r, c-1)` or `(r, c+1)`, or if a
  vertical wall exists at `(r-1, c)` or `(r+1, c)`.

### State

```ts
interface State {
  /** Each seat's square. */
  pawns: [number, number];
  /** Anchors with a wall, kept sorted so equal positions have equal JSON. */
  walls: { h: number[]; v: number[] };
  /** Walls each seat can still place. */
  wallsLeft: [number, number];
  turn: Seat;
  /** The last move, for highlighting it in the Mini App. Null at the start. */
  last: Move | null;
}
```

Arrays indexed by seat. [Walls Four](walls-four.md) has its own state. The state is under 1 KB, so it travels whole in the Realtime broadcast as today.

### Moves

```ts
type Move =
  | { kind: 'pawn'; to: number } // target square, including jumps
  | { kind: 'wall'; orientation: 'h' | 'v'; at: number }; // anchor
```

Encoded for `game_moves.move` and the API body as `{ to }`, `{ h }` or `{ v }` (one key, a
number), so it fits `encodeMove`'s `Record<string, number>` without changing the contract.
`parseMove` is a Zod union of the three shapes with range checks.

Move errors: `not_your_turn`, `finished`, `invalid_square` (not a reachable pawn target),
`invalid_anchor`, `no_walls_left`, `wall_overlaps`, `wall_blocks_path`.

### Notation

For the move list and chat texts, as seen by seat 0: columns `a`–`i` from the left, rows `1`–`9`
from the bottom. A pawn move is its target square (`e2`). A wall is `h` or `v` plus the square
just up and left of its anchor point (`he3`, `vd6`). Helpers `toNotation(move)` and
`squareName(square)` live in `notation.ts`; nothing parses notation.

### Tests

Every rule above gets a case: moves blocked by walls and edges, straight jump, both diagonal
jumps when the straight one is blocked, overlaps and crossings, the path check for each seat
(including a wall that only blocks the player placing it), running out of walls, winning on
each goal row, and `legalMoves` agreeing with `applyMove` on random positions.

## Bot

Built in Phase 4c (`packages/games/src/walls/ai.ts`), one bot for every board: Walls and
[Wall Race](wall-race.md) share it. Every evaluation uses the shortest-path length of each pawn
to its goal (BFS on 81 or 99 squares, cheap enough to run thousands of times per move).

**Score**, from one player's side: `opponentPath − ownPath`, plus half a step for whoever moves
next (with equal paths, the player to move wins a pure race), plus 0.1 per wall in hand over the
opponent's (so a wall is placed only when it gains something). A pawn one step from its goal
with the move counts as a win.

**Candidate walls** are the ones that cut a step of a shortest path: a few dozen instead of all
128 or 160 anchors in both orientations.

| Level  | Behaviour                                                                                                                                                                                                              |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Easy   | Steps along a shortest path (ties random); one turn in five places a random legal wall while it has walls                                                                                                              |
| Normal | One ply: every pawn move and the walls across the opponent's shortest path, keeps the best score (ties random). Takes a win on the spot. Behind in the race, it prefers a wall that is as good as a step, not the step |
| Hard   | Negamax with alpha-beta on the score, walls limited to those across either shortest path, iterative deepening until `HARD_BUDGET_MS` (250 ms). Always finishes depth 2, so it never plays below Normal                 |

Hard runs inside the move request like Four in a row's. Measured locally, it reaches depth 4 in
the budget on both boards and wins most games against Normal and nearly all against Easy (the
tests check both at a fixed depth, so CI doesn't depend on the machine's speed).

**Standoffs.** Sometimes waiting is the best move for both players: a corridor both pawns need
runs through a pocket one wall can seal, so whoever steps in first gets sealed and loses several
steps. Each side then "passes" with a pawn move that doesn't shorten its own path, and the same
position comes back every few plies. The game has no draws and the state keeps no history (only
`last`), so the bot can't see the repetition. Hard breaks it instead: when its best move is such
a wait and the last move was a pawn move too (a wall changes the board, so no standoff), it
plays its best move that isn't a wait (a step forward or a wall) one time in four
(`HARD_YIELD_CHANCE`), unless that move loses by force or the wait itself wins by force. Against
a human who also waits, the bot steps in within a few turns. Waits after a pawn move are a few
percent of Hard's moves in ordinary games, and in Hard vs Hard matches the yielding bot scored
even with one that never yields on both boards (about 50% over 240 games each at depths 2 and
3), so it costs nothing measurable. Seen in Wall Race, where both pawns race to the same row
(fewer than 1% of bot vs bot games); `ai.test.ts` replays one such position.

## In the chat

Same flow as Four in a row: `/walls` in a group or the Walls entry in inline mode posts an
invitation with a direct link to the Mini App; a second player joins (or the creator picks
"Play vs bot" and a level); the message is edited once when the game ends, with the result and a rematch
button. Callback prefix `wl` (`wlj`, `wlb`, `wll`, `wli`, `wlr`), mirroring `c4*`. `/start`
lists `/walls`.

Result text: who won, e.g. "🏁 Ana wins!" (no move count: the chat view has no per-round count, and Walls has no draws).

## In the Mini App

Built on the shared Mini App game code from ADR 0012; the Walls folder only has the board and
its input.

- **Orientation:** the player's own pawn is always at the bottom (seat 1 sees the board turned
  180°). Spectators see seat 0 at the bottom. Notation always uses seat 0's view.
- **Players:** a bar above and below the board with name, colour and the walls left as ten
  small bars and a count (`7/10`). The bar of the player to move is highlighted.
- **Pawn moves:** on your turn, the squares your pawn can reach (jumps included) are outlined;
  tap one to move.
- **Last move:** the squares or the wall of the last move are highlighted.

### Placing walls: drag and drop

1. Under the board, two pieces: **Horizontal** and **Vertical**. They're disabled when it isn't
   your turn or you have no walls left.
2. Press a piece and drag it over the board. A ghost wall follows the finger, **snapped to the
   nearest anchor**, drawn about 40 px above the touch point so the finger doesn't hide it.
3. The ghost is drawn in the accent colour when the wall is legal and in red when it isn't. The
   check runs locally with the shared engine (`applyMove` on the current state), so the path
   search gives instant feedback. Each new anchor gives a light haptic tick.
4. **Release on a legal spot** places the wall: optimistic update, medium haptic, then
   `POST /moves`. The server's answer wins, as for Four in a row.
5. **Release on an illegal spot or off the board** cancels: the piece returns, an error haptic
   plays and a short notice says why (e.g. "That wall would close a path").

Implementation notes:

- Pointer events (`pointerdown` on the piece, `setPointerCapture`, `pointermove`, `pointerup`
  and `pointercancel`) cover touch on iOS and Android and the mouse on Telegram Desktop and
  macOS.
- `touch-action: none` on the board and the pieces so dragging doesn't scroll. Vertical swipes
  are already off (`swipeBehavior.disableVertical()` in `telegram.ts`), so dragging down
  doesn't close the Mini App.
- Snapping: convert the pointer to board coordinates (undoing the 180° turn for seat 1), round
  to the nearest groove point and clamp to anchors 0–7 on both axes.
- The board is SVG like Four in a row's: squares, grooves, walls and pawns as elements, with
  Motion for the pawn move and the wall dropping into place.
- The screen fits the viewport with no page scroll, so the board never slides under Telegram's
  header (the expanded iOS viewport can be as short as ~740 px).
- Confirmed on iOS, macOS and Telegram Desktop by the drag spike
  ([spikes/walls-drag-results.md](../spikes/walls-drag-results.md)): pointer capture holds, a
  drag doesn't scroll or close the Mini App, and 40 px is the right ghost offset. Android and
  Windows not tested yet.

## Competitive mode

Started by `/walls` in a group, the creator can switch the invitation to competitive mode
([ADR 0019](../adr/0019-competitive-mode.md)): a Fischer clock per player, **3+2** (3 minutes plus 2 seconds per move).
Both players tap Ready in a 2-minute lobby, a 3 s countdown follows and the clocks run: the
opponent's above the board, the player's own below. A player whose clock reaches zero loses on
time. No rematch: the chat suggests `/walls` again. First drafted as 5+3; shortened after play
tests in Telegram.

## Verified and pending

Played in production in a group with two accounts on iOS (2026-12-04): it works. **Still to
try:** the rest of the release checklist in
[plans/phase-4-walls.md](../plans/phase-4-walls.md#g-walls-mini-app-and-release) item by item,
and Android and macOS.

## Build order

Phases, refactors before Walls, and the changes per layer are in
[plans/phase-4-walls.md](../plans/phase-4-walls.md). In short: 4a is 2-player Walls, released
once the engine, backend and Mini App are done; 4b is the [Wall Race](wall-race.md) variant and 4c adds the bot, for both games. Later: a move list strip above
the board.
