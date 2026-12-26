# Planned games and ideas

Games not built yet. The **dice game** has a roadmap phase; the rest are proposals. Nothing here is a final rule set: it records intent so decisions aren't lost. When a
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

Moved to its own page: [dots-and-boxes.md](dots-and-boxes.md). It is played in the Mini App on
4×5 dots, the smallest fair board; 5×6 dots, also a tie, could be a second size.

## Rock, paper, scissors

Moved to its own page: [rock-paper-scissors.md](rock-paper-scissors.md). The odds and evens
variant, the same simultaneous-choice mechanic with 0–5 fingers and the parity of the sum,
stays an idea: it fits better as a mode of that game, or as a way to decide who starts other
duels, than as a game of its own.

## Cap Football

Designed on its own page: [cap-football.md](cap-football.md). Table football with flat caps,
one flick per turn, played in the Mini App with deterministic physics
([ADR 0022](../adr/0022-deterministic-physics.md)).

## Aiming and physics games

Four turn-based games of aim, proposed on 2026-12-26 after Cap Football: three with caps (Cap
Sumo, Cap Golf and Cap Race) and Petanque, with real balls. The names are working names. Numbers
such as caps per player or holes are first guesses for play tests to settle.

**Why this family.** The player picks a shot and then has to execute it, which no other kind of
game in the catalogue asks for. That is our reading of why Cap Football is liked, from its design
and not from usage data. Check it in the admin panel before investing in all four.

**Proposed order:** Cap Sumo, Cap Golf, Petanque, Cap Race. Sumo needs the least (no ball, walls or
maps), so it is the cheapest way to prove the shared base. Golf looks the most promising. The race
goes last because it depends on designing good tracks.

### What they share

- **Where:** Mini App, two players, one shot per turn, with deterministic physics and the replay
  of the last shot ([ADR 0022](../adr/0022-deterministic-physics.md)).
- **Shared physics.** `caps/physics.ts` has Cap Football's pitch, goals and five caps per team
  built in. The collisions, friction, fixed steps and rounding would move to a shared module, and
  each game would bring its ground, pieces and end conditions. Cap Football must not change: its
  recorded shots (`golden.json`) have to give the same results.
- **Shared shooting UI.** Aiming, the guide, the playback queue and the pitch in
  `apps/miniapp-games/src/caps/` also depend on Cap Football's types. Separating them is the most
  delicate part of the work.
- **One engine per game,** with its own game type. Invitations, the API and Realtime stay as they
  are.
- **Casual between two people first.** The bot and a competitive preset come only if play tests
  show the game is fun.

### Cap Sumo

- **Status:** idea, proposed first
- **Rules:** each player has four caps on a round platform with no edge. Flick one per turn to push
  the opponent's off. A cap whose centre leaves the platform is out, your own included. A player
  with no caps left loses. The platform shrinks every few turns, so hiding doesn't pay.
- **Why it's worth it:** explained in one sentence, with short matches.
- **Physics:** the walls go away; the new check is the distance from the centre of the platform.
- **To decide:** the starting layout and the first player's advantage, when and how much the
  platform shrinks, and who wins if both lose their last cap in the same shot.
- **Cost:** low, plus the shared base it would pay for.

### Cap Golf

- **Status:** idea, proposed second; the most promising
- **Rules:** one cap each on the same hole, taking turns. The fewest shots over three holes wins. A
  player may hit the opponent's cap, into the sand or even into the hole, which then counts as
  holed for them. A cap drops only if it reaches the hole slowly enough.
- **Why it's worth it:** each hole is a new map, and hitting the opponent makes it a duel rather
  than two people playing alone.
- **Physics:** the hole, plus ground that brakes more (sand) or costs a shot (water). Straight walls
  are enough for the first holes; angled ones would need new collisions.
- **To decide:** the turn order once one player has holed, a shot limit per hole, the penalty for
  water, and what happens on a level score.
- **Cost:** medium; designing the holes is a good part of it.

### Petanque

- **Status:** idea, proposed third. "Petanca" in Spanish. Played with balls, not caps.
- **Rules:** three balls each and a jack. The player who isn't closest to the jack throws next,
  until they get closer or run out. Then the closest player scores one point per ball closer than
  the opponent's best. Balls can move each other and the jack.
- **Two throws:** _pointing_ (the ball rolls to its place) and _shooting_ (it flies over the others
  and hits where it lands). Without that choice it would be another caps game with other art.
- **Why not curling:** petanque is closer to the expected audience, and curling's sweeping is real
  time, which the server doesn't support.
- **Physics:** balls of different size and mass, and a flight during which a ball touches nothing.
- **Turns:** the same player may throw several times in a row, as with the extra turns of
  [ADR 0015](../adr/0015-extra-turns.md).
- **To decide:** the target score (13 in the real game, probably too long here), how to choose the
  throw on a phone, how much aim varies between throws, and a jack knocked out of the ground.
- **Cost:** medium.

### Cap Race

- **Status:** idea, proposed last
- **Rules:** one cap each on a track with bends, one flick per turn. A cap that leaves the track goes
  back to where it was and the shot is lost. The first over the finish line wins, but if that is
  the player who started, the other gets one last shot.
- **Why it's worth it:** it is the street game many people in Spain played with bottle caps.
- **Physics:** no angled walls needed. The track can be a centre line with a width, and leaving it
  is a distance check.
- **To decide:** the length of the track, whether a cap knocked off by the opponent also goes back,
  how to stop shortcuts across bends, how to break a tie when both finish, and whether the track
  fits one phone screen or the view follows the cap.
- **Cost:** medium; most of the risk is in designing tracks that are fun.

### Set aside for now

- **Basketball:** a side view with gravity. Little interaction, and one mastered shot may repeat.
- **Volleyball or padel:** their appeal is rhythm and the height of the ball, which turns lose.
- **Cap pool:** pot your own caps and shoot again after each one.
- **Hockey with gaps:** pass all your caps to the other side through an opening.
- **Castle battle:** knock down the opponent's tower. Needs gravity and blocks that rotate.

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

Moved to its own page: [sink-the-fleet.md](sink-the-fleet.md). Two players first in the Mini
App; the bot is a second phase. Its main cost, per-seat views for hidden information, is
planned there.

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
| Cap Football          | Continuous moves, physics, replaying a shot      |
| Cap Sumo              | Physics shared between games, pieces that leave  |
| Cap Golf              | Maps, ground types, several holes per round      |
| Petanque              | Turn order set by distance, two kinds of throw   |
| Cap Race              | Tracks, undoing a shot that leaves the track     |
