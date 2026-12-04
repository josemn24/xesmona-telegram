# Planned games and ideas

Games not built yet. **Walls** and the **dice game** have a roadmap phase; the rest are
proposals. Nothing here is a final rule set: it records intent so decisions aren't lost. When a
game is started, move it to its own page and mark it in the [catalogue](README.md).

## Walls

Moved to its own page: [walls.md](walls.md). Its open questions (walls per player, jumps
next to a wall, previewing a wall, the bot) are answered there.

## Dice game

- **Status:** planned, Phase 6
- **Where:** Mini App
- **Name:** original name and design. Don't use "Barricade" (registered trademark).
- Not designed yet. Needs a decision on randomness: dice rolls must be generated on the server
  and stored with the move, so the engine stays pure and replayable (inject the random source,
  as `chooseMove` already does with `rng`).

## Dots and boxes

- **Status:** idea
- **Where:** chat for small boards, Mini App for larger ones. A 3×3-box board is a 7×7 grid of
  dots, lines and boxes, which fits an inline keyboard (at most 8 buttons per row). A 4×4-box
  board needs 9×9, so 4×4 and up (e.g. 5×5) go to the Mini App.
- **Why it's worth it:** real strategy (chain control, not giving away the third side of a
  box), so the three bot levels are meaningful. Generic name, no trademark issue.
- A player who completes a box moves again, so turns are not strictly alternating. The engine
  contract assumes `turn` changes after each move, so this is a useful stress test for
  `GameEngine`.
- Bot: Easy = random lines; Normal = take any box that completes, avoid giving the third side;
  Hard = chain-counting or search.

## Rock, paper, scissors

- **Status:** idea
- **Where:** chat (three buttons)
- **Why it's worth it:** very cheap and social: a quick duel in a group. As a game it's thin
  (random play is optimal), so its value is the social use and what it teaches the engine.
- **One round per game** (decided 2026-12-04): a game is a single throw, with no score, round
  count or best-of. A **rematch** button at the end covers players who want a series. This
  keeps the state to one choice per seat and the hidden-move mechanic free of noise.
- **Ties:** the same message shows "Tie! Choose again" and both players choose again until one
  wins, so every game has a winner. It's still one game with one result.
- **Rankings:** a single throw is almost pure luck, so games don't count towards rankings (or
  go in a separate one).
- **Simultaneous, hidden moves:** both players choose at the same time and neither may see
  the other's choice before choosing. No current game has this. In chat it's simple: the choice
  travels in `callback_data`, which the opponent doesn't see. The server stores it, and the
  message only shows "✅ <player> has chosen" until both have chosen, then reveals both. The
  engine contract assumes alternating turns and a public state, so this needs either a
  "both seats to move" turn or a per-seat hidden choice. It's a small first step towards the
  hidden state that Battleship needs.
- **Bot:** a single level, uniform random (decided 2026-12-04). In one throw random is optimal,
  and a pattern-exploiting bot would need the player's history from earlier games, outside the
  game state. The bot must choose without seeing the human's choice; the server enforces it.
- **Variant, odds and evens:** the same simultaneous-choice mechanic. One player is odd, the
  other even, both show 0–5 fingers, and the parity of the sum decides. It's almost pure chance,
  so it fits better as a mode of this game, or as a way to decide who starts other duels, than
  as a game of its own.

## Checkers

- **Status:** idea. The strongest candidate among the grid games below.
- **Where:** Mini App. The 8×8 board fits an inline keyboard (64 buttons), but a move takes
  two taps (piece, then target): in chat that means extra message edits, and in a group the
  opponent would see the selection.
- **Why it's worth it:** very well known, especially in Spain, and a real bot is cheap.
- **Rules to decide first:** Spanish and international draughts differ: whether a capture is
  mandatory, whether the capture that takes the most pieces is mandatory, and whether kings
  move several squares (flying kings). Spanish rules fit the expected audience.
- **Engine:** a multi-capture is one move, so the move encoding becomes a sequence of squares.
  Mandatory capture filters `legalMoves`, and it needs draw rules.
- **Bot:** minimax with alpha-beta pruning gives three real levels with little effort.
- **Cost:** medium.

## Battleship-style game

- **Status:** idea. The most popular of these, and the most expensive.
- **Where:** Mini App.
- **Name:** "Battleship" is a Hasbro trademark. "Hundir la flota" is the generic Spanish name;
  use it or an original one.
- **Hidden information:** today clients get the whole game state through Realtime, which would
  show the opponent's fleet. It needs per-seat views: the server sends each seat only what it
  may see. This is an architecture change, not only an engine change.
- **Simultaneous setup:** both players place their fleet at the same time, the same mechanic
  as [Rock, paper, scissors](#rock-paper-scissors). Building that first is a smaller step
  towards hidden information.
- **Bot:** Easy = random shots; Normal = hunt and target (after a hit, shoot around it);
  Hard = shoot where a ship is most likely (probability density).
- **Cost:** high.

## Five in a row

- **Status:** idea
- **Where:** Mini App. 15×15 is tight on a phone; 13×13 is more comfortable.
- **Rules:** five stones in a row on a grid (the game is known as gomoku). Minimal rules and a
  trivial engine; much of Four in a row's board can be reused.
- **Drawbacks:** another "N in a row" game after Tic-tac-toe and Four in a row. In free-style
  rules the first player has a large advantage: accept it or add a balancing rule.
- **Bot:** a decent bot is easy (threat detection); a strong one is hard, since there are many
  candidate moves.
- **Cost:** low.

## Mills

- **Status:** idea
- **Where:** Mini App. Its 24 points fit a 7×7 grid, so it could fit chat, but a move takes
  several taps (from, to, and maybe the piece to remove).
- **Rules:** nine men's morris, "molinos" in Spanish. Three phases: place, move, and fly when
  a player has three pieces left.
- **Engine:** compound moves: closing a mill removes an opponent's piece in the same turn. It's
  close to the extra turn in Dots and boxes, but inside a single move.
- **Bot:** minimax works well. The game is solved: perfect play draws.
- **Drawbacks:** better known by older players, so less pull in groups, and it adds little
  that Checkers doesn't.
- **Cost:** medium.

## Hex

- **Status:** idea. Elegant, but the least appealing to the expected audience.
- **Where:** Mini App, with a hexagonal grid.
- **Rules:** connect your two sides of an 11×11 rhombus. There are no draws and the strategy is
  deep. It needs the swap rule (after the first move, the second player may take it over),
  which is one more move type in the engine.
- **Drawbacks:** few people know it; a group would need it explained.
- **Bot:** Easy and Normal are simple; a good Hard needs Monte Carlo tree search (MCTS).
- **Detail:** checking a win is a path search, as in Walls (`paths.ts`).
- **Cost:** medium.

## Chess

- **Status:** backlog
- **Where:** Mini App
- Large rules surface (castling, en passant, promotion, draws), so it needs a library or a very
  careful engine. Check that a third-party rules library keeps the "pure engine" principle and
  fits the server bundle before building one.
- Bot: wrapping an existing engine is more realistic than writing one. Strength control is the
  question.

## Other ideas

Add one line each; promote to a section when someone commits to it.

- Reversi: grid game with large board changes per move; stresses move size and animation.
- Hangman or word games: single secret, may suit chat.

## Single-player puzzles

- **Status:** idea. Catalogue and notes per puzzle in [puzzles.md](puzzles.md).
- **Where:** a separate bot, not `games`, decided in
  [ADR 0011](../adr/0011-separate-bot-for-single-player-games.md).
- They aren't duels: no seats, turns or vs bot, so they don't implement `GameEngine`. They need
  a puzzle generator with unique solutions, a daily puzzle and time rankings.
- The names "Queens" and "Zip" belong to LinkedIn; use original names.
- A social race variant (same puzzle, first to solve) would change the ADR's conclusion.

## What new games teach the engine

| Game                  | Stresses in `GameEngine`                         |
| --------------------- | ------------------------------------------------ |
| Walls                 | Several move types, resources, path validation   |
| Dice game             | Randomness stored with the move                  |
| Dots and boxes        | Extra turn after a scoring move                  |
| Rock, paper, scissors | Simultaneous, hidden moves                       |
| Checkers              | Multi-capture moves, mandatory capture           |
| Battleship            | Hidden state, per-seat views                     |
| Five in a row         | Large board (search cost for the bot)            |
| Mills                 | Phases, compound moves                           |
| Hex                   | Hexagonal grid, swap rule                        |
| Chess                 | Large state, rich move encoding, many draw rules |
