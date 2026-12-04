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
- **Why it's worth it:** very cheap and social: a quick best of 3 or 5 in a group. As a game
  it's thin (random play is optimal), so its value is the social use and what it teaches the
  engine.
- **Simultaneous, hidden moves:** both players choose at the same time and neither may see
  the other's choice before choosing. No current game has this. In chat it's simple: the choice
  travels in `callback_data`, which the opponent doesn't see. The server stores it, and the
  message only shows "✅ <player> has chosen" until both have chosen, then reveals both. The
  engine contract assumes alternating turns and a public state, so this needs either a
  "both seats to move" turn or a per-seat hidden choice. It's a small first step towards the
  hidden state that Battleship needs.
- **Bot:** Easy = uniform random. Hard = exploit human patterns (frequency or a Markov model
  over the player's last moves), since people don't play randomly. The bot must choose without
  seeing the human's choice for that round; the server enforces it.
- **Variant, odds and evens:** the same simultaneous-choice mechanic. One player is odd, the
  other even, both show 0–5 fingers, and the parity of the sum decides. It's almost pure chance,
  so it fits better as a mode of this game, or as a way to decide who starts other duels, than
  as a game of its own.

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

- Checkers / draughts: small rules, a good second use of a grid.
- Reversi: grid game with large board changes per move; stresses move size and animation.
- Battleship-style game: hidden information per player. Needs per-seat state views, which the
  current engine contract doesn't have.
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
| Battleship            | Hidden state, per-seat views                     |
| Chess                 | Large state, rich move encoding, many draw rules |
