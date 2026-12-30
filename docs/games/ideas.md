# Planned games and ideas

Games not built yet. The **dice game** has a roadmap phase; the rest are proposals, card games
included. Nothing here is a final rule set: it records intent so decisions aren't lost. When a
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

In production, on its own page: [cap-sumo.md](cap-sumo.md), with [its plan](../plans/cap-sumo.md).

### Cap Golf

Designed on its own page: [cap-golf.md](cap-golf.md), with [its plan](../plans/cap-golf.md).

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

Designed on its own page: [chess.md](chess.md), with [its plan](../plans/chess.md).

## Card and dice games

Assessed on 2026-12-18. They all need **shuffling or rolling on the server**. Since then Cap Golf
draws a random hole when a round starts and keeps it in the state, which is a precedent for a
shuffled deck. What the engine still can't do is draw at random in the middle of a round:
`applyMove` takes no random source, and the dice game has the same open question. Settle it once,
in an ADR (a seed, or rolls drawn by the server and stored with the move, so the engine stays pure
and replayable). Hidden hands and decks are already solved by `viewFor`
([ADR 0016](../adr/0016-per-seat-views.md)).

Suggested order: La Escoba first (shuffling with two seats only), then Dominoes, which reuses
the same server-drawn pile. For the original dice game in Phase 6, Arriesgar o plantarse is the
cheap option and Parchís the big one (more seats and dice). The shedding game waits for more
seats; Blackjack only as a single-player idea.

### La Escoba

- **Status:** idea. The best fit among the card games.
- **Where:** Mini App.
- **Why it's worth it:** very well known in Spain, the expected audience. Two players, so it
  fits the current two seats with no change to the contract.
- **Rules:** Spanish 40-card deck. Play one card and take table cards that sum 15 with it;
  clearing the table is an _escoba_. Points per hand (escobas, most cards, most coins, the
  seven of coins, most sevens) and a match to 21 over several hands.
- **Engine:** hands and deck hidden through `viewFor`. A move is a compound one: a card plus
  the set of table cards it takes, and often several sets are possible, so the board must let
  the player pick. Several hands per match affects the end of the game and the competitive
  clock.
- **Bot:** Easy and Normal are simple (greedy, favouring escobas and coins). Hard needs card
  counting or sampling the unseen hands.
- **Art:** draw an original Spanish deck; don't copy commercial designs. "Escoba" is a generic
  name.
- **Cost:** medium.

### Parchís

- **Status:** idea. Good fit, high cost; belongs with Phase 6.
- **Where:** Mini App.
- **Why it's worth it:** very popular in Spain, and the name is generic (the game is known as
  ludo elsewhere).
- **Main problem:** it is a 4-player game and `Seat` is `0 | 1`. More seats are already planned
  for Walls with 4 players (Phase 6). A 2-player version exists but is less fun.
- **Dice:** overlaps with the original dice game in Phase 6. Decide whether Parchís replaces
  it or both are built.
- **Rules to decide first:** Spanish house rules vary: leaving home with a 5, 20 squares for a
  capture, 10 for reaching home, blockades, three sixes in a row, safe squares. Bonus moves
  chain several moves in one turn.
- **Length:** long games, especially with 4 in a group. Turn notices help; competitive mode
  with clocks fits worse.
- **Bot:** heuristics are enough for three levels.
- **Cost:** high.

### Shedding card game

- **Status:** idea.
- **Where:** Mini App.
- **Design:** the same mechanics as UNO (match colour or number, action cards, wild cards,
  first to empty their hand wins) with **a new, custom card design and an original name**.
  UNO is a Mattel trademark: don't use the name, its logo or the look of its cards. Name to be
  decided.
- **Players:** shines with 3 to 6. With 2, "reverse" is just "skip", so it is weaker; a good
  version depends on more seats, like Parchís.
- **Calling the last card:** calling "UNO" in time is a real-time mechanic, and the server is
  turn based. Make it a button within the turn (a penalty if a player ends their turn with one
  card without calling it) or drop it.
- **Engine:** hidden hands through `viewFor`, a draw pile (shuffling). Simple rules.
- **Bot:** easy to write, little depth.
- **Cost:** low to medium. The risk is the name and the card design, not the code.

### Dominoes

- **Status:** idea.
- **Where:** Mini App. Hands are hidden, which chat can't do in a group.
- **Why it's worth it:** very popular in Spain and Latin America, a generic name, and it works
  well with two players.
- **Rules:** a double-six set of 28 tiles, each with two halves of 0 to 6 pips. With two
  players each draws 7 and the rest is the boneyard. Players take turns laying a tile at one
  end of the line, matching that end's number; a player who can't draws from the boneyard (or
  passes when it is empty). The first to empty their hand wins the hand; when nobody can play,
  the lowest pip count in hand wins. A match is played to a points target.
- **Rules to decide first:** drawing or passing when stuck, who starts each hand (the highest
  double, or the winner of the last one), how a hand is scored and the match target.
- **Engine:** hands and boneyard hidden through `viewFor`; shuffling, like the card games. A
  move is a tile plus the end it goes on. Several hands per match, like La Escoba.
- **Bot:** heuristics (shed high tiles, keep a variety of numbers, block the opponent's
  numbers) give Easy and Normal; Hard can sample the unseen tiles.
- **Cost:** medium, lower if La Escoba already solved shuffling and several hands per match.

### Arriesgar o plantarse

- **Status:** idea. A candidate for the original dice game in Phase 6.
- **Where:** chat or Mini App. Two buttons fit chat, but a turn has many rolls, and each one is
  a message edit (rate limits, [ADR 0008](../adr/0008-telegram-rate-limits.md)); the Mini App
  avoids that and can animate the die.
- **Rules:** the "pig" family of push-your-luck games. On your turn you roll a die as often as
  you like and add up the rolls. A 1 loses everything from that turn and passes the turn. After
  each roll you choose: roll again, or hold and bank the turn's points. The first to 100 wins.
- **Design:** the plain rules are generic; give it an original name and a twist of its own
  (two dice, a special face) so it counts as the "original" dice game.
- **Engine:** two moves, roll and hold. Each roll is drawn on the server and stored with the
  move, so the engine stays pure and replayable. No hidden information.
- **Bot:** Easy holds early, Normal holds at 20 points in a turn (a classic, close to optimal
  rule), Hard follows the optimal policy, which can be computed ahead of time.
- **Cost:** low once rolling on the server is solved.

### Blackjack

- **Status:** idea. Poor fit for the games bot.
- **Not a duel:** players play against the dealer, who follows fixed rules, and players at one
  table don't interact. It doesn't fit two seats, nor a bot with levels (the dealer has none).
  It fits the single-player bot ([ADR 0011](../adr/0011-separate-bot-for-single-player-games.md))
  better.
- **Image:** a casino game. Even without money, chips and rankings look like gambling. Never
  sell chips or take Telegram Stars for it: that enters Spain's gambling law and the app
  stores' rules.
- **Depth:** little; optimal play is a well-known table, so it has little social pull in a
  group.
- **Cost:** low in code, low value for the product.

## Quick duels

Cheap games that need nothing new from the engine. Assessed on 2026-12-18.

### Penalty shootout

- **Status:** idea. The cheapest of all.
- **Where:** chat (inline keyboard).
- **Rules:** one player shoots, the other keeps goal. Both choose a side at once without seeing
  the other's choice (left, centre or right). Same side is a save; otherwise a goal. Roles
  alternate, five shots each, then sudden death. The shootout ends early once one side can't
  catch up.
- **Engine:** the simultaneous, hidden moves of rock, paper, scissors
  ([ADR 0014](../adr/0014-simultaneous-hidden-moves.md)), so most of it is reused. No
  randomness.
- **Why it's worth it:** quick in groups and a football theme, like Cap Football. A generic
  name; give it an original one in the bot.
- **Bot:** random like rock, paper, scissors; Normal and Hard can read the human's patterns.
- **Cost:** very low.

### Picas y fijas

- **Status:** idea.
- **Where:** Mini App. In chat, typing the secret on an inline keyboard would show it to the
  group as it is entered.
- **Rules:** the "bulls and cows" family. Each player picks a secret four-digit number with no
  repeated digits. Players take turns guessing the other's number; each guess gets the number
  of _fijas_ (right digit, right place) and _picas_ (right digit, wrong place). The first to
  get four fijas wins. To keep it fair, if the first player hits, the second still gets the
  rest of the round, and both hitting is a draw.
- **Engine:** a setup phase where both choose at once, like Sink the Fleet (`awaiting`); the
  secrets are hidden through `viewFor`. No randomness.
- **Naming:** generic name; avoid "Mastermind", a trademark.
- **Bot:** Easy guesses at random; Normal guesses only numbers consistent with the feedback so
  far; Hard picks the guess that splits the remaining 5,040 numbers best.
- **Cost:** low.

### Mancala

- **Status:** idea.
- **Where:** chat. Two rows of six pits plus the two stores fit an inline keyboard; the Mini App
  could animate the sowing later.
- **Rules:** an ancient sowing game. Each pit starts with four seeds. On your turn you take all
  the seeds of one of your pits and sow them one by one into the next pits around the board.
  Where the last seed lands decides captures. Whoever captures the most seeds wins.
- **Rules to decide first:** the variant. Kalah (stores, an extra turn when the last seed lands
  in your store, captures from the opposite pit) or oware (no stores, captures of 2 or 3 in the
  opponent's row). Kalah's extra turn is the one in Dots and boxes
  ([ADR 0015](../adr/0015-extra-turns.md)).
- **Why it's worth it:** no randomness and no hidden information, a cheap engine and a strong
  minimax bot. Less known in Spain, but explained in a minute.
- **Bot:** minimax with alpha-beta for three real levels.
- **Cost:** low.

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
| La Escoba             | Shuffling, compound captures, several hands      |
| Parchís               | More than two seats, dice, chained bonus moves   |
| Shedding card game    | More than two seats, draw pile, turn order flips |
| Blackjack             | Not a duel: play against fixed dealer rules      |
| Dominoes              | Shuffling, hidden hands, drawing from a pile     |
| Arriesgar o plantarse | A roll per move, drawn on the server             |
| Penalty shootout      | Simultaneous hidden moves over several rounds    |
| Picas y fijas         | Simultaneous secret setup, per-guess feedback    |
| Mancala               | Extra turn, chained sowing in one move           |
| Cap Football          | Continuous moves, physics, replaying a shot      |
| Cap Sumo              | Physics shared between games, pieces that leave  |
| Cap Golf              | Ground types, a ball each, a last shot to draw   |
| Petanque              | Turn order set by distance, two kinds of throw   |
| Cap Race              | Tracks, undoing a shot that leaves the track     |
