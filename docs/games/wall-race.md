# Wall Race

- **Status:** implemented for 2 players (Phase 4b, released 2026-12-04). Built before the Walls
  bot, which moves to 4c and then covers both games.
- **Where:** Mini App, opened from an invitation in the chat, like Walls.
- **Engine:** `packages/games/src/walls/`, the Walls engine with a second board layout
  ([ADR 0013](../adr/0013-walls-board-layouts.md)), exported as `wallRace` with
  `type: 'wall-race'`.
- **Bot handlers:** `apps/bot-games/src/wall-race/` (prefix `wr`, command `/wallsrace`).
- **Mini App:** the Walls board and wall tray, drawn for a 9×11 board with no 180° turn.
- **Plan:** [plans/phase-4b-wall-race.md](../plans/phase-4b-wall-race.md).

A variant of [Walls](walls.md): both pawns start on the bottom row and race to the same goal at
the top. Own name and design; it borrows nothing from other games but the idea of a race, and,
like Walls, never uses "Quoridor".

## Why a variant

In Walls the two pawns head in opposite directions, so a wall in front of the opponent rarely
costs its owner anything. In Wall Race both pawns share the goal and often the same corridors: a
wall that slows the opponent can slow you too. Each turn the question becomes "which wall costs
them more than it costs me?". Same pieces and the same rules engine, a different game.

## Rules

Only what differs from [Walls](walls.md#rules) is new; everything else applies as written there.

- **Board:** 9 columns × 11 rows, taller than wide so it suits a phone held upright. Each player
  has one pawn and **12 walls**. Decided (2026-12-04): 11 rows rather than the first 13, for
  bigger squares on short phones and shorter games. Decided (2026-12-19): 12 walls rather than
  Walls' 10, for the two extra rows; play tests showed more real play
  ([plan](../plans/wall-race-12-walls.md)).
- **Start:** both pawns on the bottom row, symmetric about the middle: seat 0 on column c, seat 1
  on column g (`c1` and `g1` in notation). Neither starts ahead.
- **Goal:** the whole top row, for both players.
- **Turn, pawn moves, jumps and walls:** as in Walls. Pawns never share a square; the straight
  and diagonal jumps are unchanged.
- **Paths stay open:** a wall can't leave either pawn without a path to the top row (one
  breadth-first search per pawn, as in Walls).
- **Win:** the first pawn to reach the top row wins. There are no draws.
- **Who starts:** as in every game, players alternate starting each round, which evens out the
  first player's one-step lead over a rematch series.

Walls' argument that a pawn always has a move holds here too: it only uses the path check, not
where the goal is. Idle games expire as in ADR 0010.

### Same as Walls, on purpose

Decided (2026-12-04): Wall Race keeps everything Walls already does and only changes the board.
The one exception since is the walls per player: 12, not Walls' 10 (decided 2026-12-19, see
[Rules](#rules)).

- **Jumps** work as in Walls. A pawn right behind the other jumps over it and gains two rows in
  one move; that is part of the race, not a special case.
- **Who starts** alternates between rounds, as in every game.
- **The goal** is the whole top row, as Walls' goal is a whole row.
- **Styles** are Walls': the same board, pawn and wall colours, with neutral walls (no colour per
  owner).

## Engine

The Walls engine with a **layout**: columns, rows, start squares, goal row per seat and walls per
player ([ADR 0013](../adr/0013-walls-board-layouts.md)). Walls is the 9×9 layout it has today;
Wall Race is:

| Field          | Walls     | Wall Race  |
| -------------- | --------- | ---------- |
| Columns × rows | 9 × 9     | 9 × 11     |
| Start squares  | 76, 4     | 92, 96     |
| Goal rows      | 0, 8      | 0, 0       |
| Squares        | 81 (0–80) | 99 (0–98)  |
| Wall anchors   | 64, 8 × 8 | 80, 10 × 8 |
| Walls / player | 10        | 12         |

Coordinates, state, moves, move encoding (`{ to }`, `{ h }`, `{ v }`), move errors and the
overlap rules are Walls' with the layout's sizes: squares `row * columns + column`, anchors
`row * (columns − 1) + column`, rows from the top as seen by seat 0. `parseMove` checks ranges
against the layout. The state has the same shape, so it still fits in the Realtime broadcast.

**Notation:** columns `a`–`i` from the left, rows `1`–`11` from the bottom (`c1`, `he10`).

**Tests:** the Walls cases that change with the layout, run on both: start squares, the shared
goal row, the path check for both pawns to the same row, a wall that only blocks the player
placing it, a pawn right behind the other jumping two rows, winning on the top row for each seat,
`legalMoves` agreeing with `applyMove`, and seeded random playouts on 9×11.

## Bot

Built in Phase 4c, in production. The Walls bot ([walls.md](walls.md#bot)) is written against
the layout, so the same Easy, Normal and Hard play both games: its score, `opponentPath −
ownPath`, already captures "a wall that costs them more than me". Its tests and time budget run
on the 99-square board too.

Racing to the same row makes standoffs likelier than in Walls: both pawns may need the same
corridor, and when stepping into it first lets the other seal you in, both would rather wait by
shuffling sideways forever. Hard breaks the standoff by stepping in or walling one time in four
when its best move after a pawn move would be such a wait (see [walls.md](walls.md#bot)), so a
game never stalls on the bot's side.

## In the chat

As Walls: `/wallsrace` in a group or the Wall Race entry in inline mode posts an invitation with
a direct link to the Mini App, a second player joins, and the message is edited once when the
game ends. Callback prefix `wr` (`wrj`, `wrb`, `wrl`, `wri`, `wrr`). `/start` lists
`/wallsrace`. Not `/walls-race`: Telegram commands allow only `a`–`z`, `0`–`9` and `_`. Not
`/race` either: `/wallsrace` sits next to `/walls` in the command list and names the game.

Texts: header "Wall Race", pawns ⚪ and ⚫ as in Walls, result "🏁 Ana wins the race!".

## In the Mini App

The Walls screen, board, wall tray, drag and drop, haptics and notices, with these differences:

- **Orientation:** no 180° turn. Both players race up the screen, so everyone, spectators
  included, sees seat 0's view, the same one the notation uses.
- **Board:** 9 × 11 squares. It is sized by whichever is tighter, the width or the height left
  after the player bars and the wall tray, so the screen never scrolls. At 375 × 812 the squares
  are about 38 px; at 375 × 640 about 31 px (measured in the local browser; 26 px on the first 9 × 13 board).
- **Goal:** one finish line along the top edge in the accent colour, instead of one line per
  seat in pawn colours.
- **Players:** the same bars as Walls (name, colour, walls left), the opponent above the board
  and you below. Pawn colours as in Walls: light for seat 0, dark for seat 1.
- **Pawn moves:** reachable squares outlined, including the two-row jump behind the leader.

## Competitive mode

Started by `/wallsrace` in a group, the creator can switch the invitation to competitive mode
([ADR 0019](../adr/0019-competitive-mode.md)): a Fischer clock per player, **3+2** (as Walls).
Lobby, clocks and loss on time work as in [Walls](walls.md#competitive-mode). With 12 walls,
games are about 15% longer than with 10 (bot vs bot simulation, 2026-12-19); 3+2 stays until
play shows players losing on time more often than in Walls.

## Verified and pending

Built on `feature/wall-race` (2026-12-04) and checked in the local browser (mocked Telegram,
signed dev sessions, 375 × 812 and 375 × 640): both pawns on the bottom row, one finish line,
nobody's board turned, a pawn move and a wall on the bottom anchors saved, the two-row jump
behind the other pawn, no page scroll. Walls looks as before (seat 1's board turned, two goal
lines).

Released (2026-12-04): `feature/wall-race` merged to `main` (PR #5) and the `game_type`
migration pushed to production. **Still to do:** the
checklist in
[plans/phase-4b-wall-race.md](../plans/phase-4b-wall-race.md#e-wall-race-screen-and-release)
in production on iOS, Android and macOS, and checking that 31 px squares are usable on a short
phone.
