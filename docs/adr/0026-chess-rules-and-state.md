# ADR 0026: Chess rules, state and ending a game

- Status: proposed (2026-12-30); built and merged to `main` the same day
- Builds on: ADR 0012 (`GameEngine` v2), ADR 0014 (simultaneous moves), ADR 0019 (competitive
  mode), ADR 0024 (timeout as a rule of the game)

## Context

[Chess](../games/chess.md) has more rules than any other game here, and mistakes in castling, en
passant or repetition are easy to make and hard to notice. It is also the first game that can end
without a move on the board: resigning and agreeing a draw. No game has either today.

Engines must stay pure, run the same on the server and in the Mini App, and keep a JSON state.

## Decision

### 1. `chess.js` for the rules, behind our engine

`packages/games/src/chess/` implements `GameEngine` and is the only code that imports the library: the rules
(`engine.ts`) and the bot (`ai.ts`).
Each call builds a `Chess` from the saved position, uses it and drops it, so its mutable object
never leaves the function and the engine is pure from outside.

Checked with version 1.4.0 on 2026-12-30, in Node on a Mac:

| Check                                      | Result                                                      |
| ------------------------------------------ | ----------------------------------------------------------- |
| Licence and dependencies                   | BSD-2-Clause, none                                          |
| Size in the Mini App                       | 36 kB minified, 12.6 kB with gzip, only in the chess screen |
| Move counts in 5 known positions (perft)   | All correct                                                 |
| Load a position and list its moves         | 1.6 ms, in a position with many moves                       |
| Play and undo moves through its public API | About 7,000 per second                                      |

Three things our engine must handle, seen in the same check:

- **Repetition is lost** when the game is rebuilt from a position. See point 2.
- **A `promotion` on a move that isn't one is accepted** and ignored. We refuse it.
- **It reports a draw and a checkmate at once** when mate comes on the last of the 50 moves. We look at
  checkmate first.

### 2. The state is the position plus what it can't say

The position is saved as FEN, the standard text notation. It includes castling, en passant and the
50-move counter, but not repetitions, so the state also has `positions`: the first four fields of
the FEN (board, turn, castling, en passant) after each move. A capture or a pawn move starts the
list again, because no earlier position can come back. The 50-move rule keeps it to about 100 entries.

`chess.js` writes the en passant square only when the capture is legal, so two positions that
are the same for the rules have the same text.

### 3. Moves use square names

`{ from: 'e2', to: 'e4', promotion? }`: readable in `game_moves`, the library's own form, and
independent of how the board is drawn. The notation players write (`Nf3`) is derived when needed.

### 4. Resigning and agreeing a draw are moves of the engine

They go through the same validation, versions, broadcast and render as any move, and need no new
route or database function. The result is kept in `end`, and `outcome` reads it.

- **Resigning** is allowed on either player's turn, so it is `simultaneous`: if the other player's move is
  saved first, it is tried again on the new state. Its version isn't checked, so the request also says the
  round (`MoveRequest.round`): a rematch is the same game, and a late resignation must not lose it.
- **A draw offer travels with a move** (`offerDraw`), and moving declines the other's offer. A separate
  offer during the other player's turn would be wrong in a competitive game: every save restarts
  `clock_since`, and only the mover is charged, so it would give the other player their time back.

### 5. Running out of time uses the engine's `timeout`

Today's plain timeout is decided in the database, always as a loss (ADR 0019), which left this case
for chess to revisit. Chess defines `timeout`, which ends the game as a loss, or as a draw when the
other player can't give mate. Its preset has `timeoutBonusMs: 0`, which the database already accepts,
so the server applies the rule through the path of ADR 0024 with no time added.

The texts that took a time bonus to mean "a goal for the opponent" do so only when it adds time: on the
invitation, at the end of the game and in the Mini App.

## Alternatives considered

- **Our own rules.** Full control and a faster search for the bot, but a lot of code to get right for a
  problem already solved. It can still replace the library later behind the same state and moves.
- **`chessops`.** Complete and maintained, but GPL-3.0.
- **Saving only the list of moves.** Smaller to define, but every read would replay the whole game, and the
  Mini App and the admin queries need the position.
- **Always losing on time.** No work, but a player with a bare king could win.
- **New routes for resigning and draws,** for every game. Worth it if a second game wants them; chess doesn't
  need to wait for that.

## Consequences

- `packages/games` gets its first dependency besides Zod.
- The library is too slow through its public API for a deep search: about 1,800 moves in the 250 ms Hard
  has in Walls. Easy and Normal look one and two moves ahead, and the library is enough for them. Hard
  has a board of its own (`board.ts`, 2026-12-30), used only to search: the engine still checks the move it picks with
  `chess.js`, so a mistake there can fail a move but never save an illegal one. The price is two move generators;
  the tests compare them in known positions and random games.
- Two database changes: `chess` in the game types and in the public states, and, with the clock,
  `games_flag_is_win`, which refused a draw on time. `games_flag_has_result` replaces it (2026-12-30): a game that
  ends on time needs a result, a draw only where the time control has `timeout_bonus_ms`.
- Updating `chess.js` needs the known positions to pass again: a different en passant text would
  break the count of repetitions in games already started.
