# ADR 0014: Simultaneous, hidden moves in rock, paper, scissors

- Status: accepted (2026-12-04)
- Builds on: ADR 0005 (vs bot), ADR 0006 (in-chat games), ADR 0009 (Realtime), ADR 0012
  (`GameEngine` v2)

## Context

[Rock, paper, scissors](../games/rock-paper-scissors.md) is the first game where both players
move at the same time and neither may see the other's move until both have moved. The shared
game code assumes the opposite:

- `GameEngine` v2 states carry a `turn`, and engines refuse moves from the other seat.
- Chat buttons carry the game version, and a tap on an old version is refused as stale. When
  two players tap at nearly the same moment, the second tap always loses.
- Every accepted change is broadcast through Realtime with the whole `state` to the game's
  players (`30_realtime.sql`). Any player can get a Mini App session for their Telegram id, so
  they could subscribe to the topic of a chat game too.

## Decision

1. **The contract doesn't change.** The state keeps `turn`, but it is only informational: the
   seat still to choose, otherwise the starter. The engine lets either seat move while its hand
   is `null`, and never answers `not_your_turn`. A tie clears both hands and increments
   `attempt`, so the game has one result.
2. **Taps carry the throw number, not the version.** The callback is
   `rpm:<game>:<hand>:<attempt>`. The handler checks `attempt` against the state. When the save
   loses the version race to the other player's choice, it reloads the game and tries again, up
   to 3 times. Both hands land, and the save itself stays a versioned transaction.
3. **No broadcast.** The trigger's `when` excludes `rock-paper-scissors`. The game is played
   only in the chat, so nothing listens for it. `games` and `game_moves` have no client
   policies, and the Mini App API only serves Mini App game types.
4. **The bot ignores the state.** `nextTurn` saves the bot's reply right after the human's move,
   with the human's hand already in the state. The bot plays uniformly at random and never
   reads that state.

## Consequences

- No new abstraction: the shared invitation code gained only an optional `botLevels`, for a game
  with a single level.
- Hiding works by keeping the state server-side. A game that needs hidden information in the
  Mini App (the Battleship-style idea) still needs per-seat views: the server sends each seat
  only what it may see. That is [ADR 0016](0016-per-seat-views.md). This ADR covers simultaneous choices in
  the chat.
- A future game with simultaneous moves can reuse the attempt-and-retry pattern. If a second
  one appears, move it into the shared turn code. Done with Sink the Fleet's setup:
  `GameEngine.simultaneous` and `retryStale` ([ADR 0016](0016-per-seat-views.md)).
