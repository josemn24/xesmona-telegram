# ADR 0027: Four-player games

- Status: proposed (2026-12-31); not built
- Builds on: ADR 0005 (play vs bot), ADR 0006 (chat games), ADR 0012 (`GameEngine` v2), ADR 0013 (Walls board layouts),
  ADR 0014 (simultaneous moves), ADR 0018 (turn notices)

## Context

[Walls Four](../games/walls-four.md) is the first game for more than two players. ADR 0012 settled the engine contract for two and
left more seats for a separate decision: this one.

Two players are assumed in five places:

- **Types.** `Seat` is `0 | 1`. Widening it to four values, as a test, gave about 360 type errors, many of them in games
  that wouldn't change (Sink the Fleet, Cap Football, Five in a row). It also misses mistakes: `other()` still compiles and answers 0
  for seats 2 and 3.
- **Database.** The checks on `game_players.seat`, `game_moves.seat` and `games.winner_seat` accept 0 and 1, and turn notices keep the
  last one of two seats.
- **Invitations.** The first person to join takes seat 1 and the game starts. An inline invitation creates the game already
  started.
- **Bots.** A game is between people or against one bot, which is always seat 1.
- **The end.** A game ends for both players at once. With four, one may leave and the other three go on.

## Decision

### 1. Seats

- **`Seat` stays `0 | 1`** for two-player games, whose code doesn't change. A new `AnySeat`, `0 | 1 | 2 | 3`, is for the code
  every game shares: `TurnState`, `Outcome`, players, snapshots, the store, the turns and the shell.
- **The engine says how many it has:** an optional `seats`, 2 without it. `GameEngine` takes its seat type as a parameter,
  `Seat` by default, so a two-player engine still can't be written for seat 3.
- **`startingSeat(round, seats)`** goes round all the seats. `other()` stays for two-player games only: shared code stops using
  it.

### 2. Number of players

- `games.seats` keeps how many players the game needs, 2 by default. The seat checks accept 0 to 3.
- The game's functions check that a seat is lower than `games.seats`, so a two-player game can't get a third player.

### 3. The waiting room

- **A game stays `waiting` until its last seat is taken,** or the creator starts it with bots (section 4). The last join sets the mode and starts it, as the second player's does
  today. With two seats nothing changes.
- **Seats are filled in the order 0, 2, 1, 3,** so the first two people sit opposite each other.
- **Leave** frees the seat of a player who has joined. It is only offered in games of more than two. The creator can't leave: an
  invitation that doesn't start expires after 24 hours, as now, counted from the last change.
- **Joining doesn't depend on the version of the button.** People will tap at nearly the same time, and there is room for all of
  them. If the save loses the race, it is tried again on the fresh game, as with simultaneous moves (ADR 0014). Only a
  full game refuses.
- **Inline too:** the first tap creates the game `waiting`, with the creator and whoever tapped.

### 4. Bots in the empty seats

- **With two or three people, the creator can start and bots take the empty seats** (decided on 2027-01-01). It is a button, not
  automatic. It works on the version it shows: if somebody has just joined or left, it is refused and the message is drawn again.
- If the two people aren't opposite, because somebody left the waiting room, the second one moves to seat 2 on starting.
- **The mode stays `pvp`:** people play each other, so turn notices, leaving and the 24 hours work as with four people.
  `game_players.kind` says which seats are bots, and `bot_level` is set when there is any. The check that ties `bot_level` to `vs_bot`
  stays for games of two seats.
- **The bots answer in the same save** as the person's move, as vs bot (ADR 0005). The server plays while the turn belongs to a bot,
  whichever seat it is; also after somebody leaves, and when a bot starts a rematch.
- **The state keeps each seat's last move.** Several moves can arrive in one change, and the Mini App needs them to show one at a time.
- **With no person left, the game becomes `expired`,** the status for a game that ends without a winner, before the engine's own
  "the last one left wins" is looked at. The engine doesn't know who is a bot.

- **One person against three bots is the last phase** (decided on 2027-01-01). Its mode is `vs_bot`, as nobody else is waiting: no turn
  notices, no 24 hours, and it expires after 7 days. The bots play exactly as above.

### 5. Leaving a game that has started

- It is a move, `{ action: 'resign' }`, as in Chess, and `simultaneous`: it can be sent during another player's turn.
- The engine takes the player out and skips their turns. `turn` never names somebody who has left, so notices and the status line
  need nothing new.
- The player keeps their row in `game_players`: they can still watch, and they are in the rematch.

### 6. Absent players

- **24 hours after the turn reached them, a player who hasn't moved is taken out** (decided on 2027-01-01). One person can hold up
  three, and expiring the whole game after 7 days (ADR 0010) punishes those who do play.
- The server plays `resign` for them, from the same periodic work that expires games. The engine stays pure and knows nothing
  about time. If the player moves just before, the version check makes one of the two lose.
- The 24 hours count from when the turn reached the player, not from the game's last change: somebody leaving out of turn changes the
  game too.
- Only for `pvp` games of more than two seats. The others still expire after 7 days.

### 7. Without "Play vs bot" or clocks

- Walls Four has `chooseMove`, for the empty seats. Today's "Play vs bot", with its levels and one bot in seat 1, is now offered only by engines with a bot **and two seats**, so
  `start_vs_bot` stays as it is.
- It has no preset in `TIME_CONTROLS`, which already turns off competitive mode, so the clock functions stay for two players.
- The database refuses a time control in a game of more than two seats, so a preset added by mistake fails.

### 8. The board

- The size of the board, its anchors and its walls are split from the start squares and goal rows in `walls/paths.ts`. Walls Four
  uses the first part and adds its own goal, one square.
- The new jump rule is one shared function. With two pawns it gives the same moves as today's.
- Walls Four is its own engine, not another Walls layout: four pawns, walls with an owner and players who leave change the
  state's shape. **The saved states of Walls and Wall Race don't change.**

## Alternatives considered

- **Widening `Seat` for everybody.** One type, but about 360 errors to fix in games that will always have two seats, and
  checks for cases that can't happen.
- **`seat: number`.** The least work, and the compiler stops helping.
- **Only four people.** No bot to write, but many invitations would never start.
- **Starting with two or three pawns.** No bot either, but the board isn't fair with three, and it is another game to balance.
- **Starting with bots by itself after a while.** Nobody has to tap, but the game may start without the person who was about to join.
- **A third mode, `mixed`.** It names these games exactly, but everything that asks for `pvp` would have to accept it too.
- **A bot takes over from whoever leaves or is absent.** The other three keep a full board, but a bot could win with somebody's
  position, and the decision was to take the player out.
- **Skipping the turn of a pawn that can't move.** Needed if only one pawn could be jumped. Jumping several, with turns, always leaves a
  move ([why](../games/walls-four.md#jumps)).
- **Turning the board for each player,** as in Walls. The goal is in the middle, so there is no "forward" to keep, and a turn of 90°
  would swap horizontal and vertical walls while dragging.

## Consequences

- Other four-player games, such as [Parchís](../games/ideas.md#parchís), can use the seats and the waiting room.
- The invitation is edited up to three times while it fills up, plus once for each person who leaves. That fits the limits in
  ADR 0008.
- The migration must be pushed before the code. Until then the old code has to keep working on the new functions: the new
  arguments are optional.
- Clocks for four players need their own decision.
- The bots run inside the request of a person's move. Two can play in a row once somebody has left, and three when
  one person plays alone, so each has to be quick.
- A game started inline has no turn notices (ADR 0018), so there a player can be taken out without having been told it was their turn.
