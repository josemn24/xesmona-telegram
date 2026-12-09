# Sink the Fleet

- **Status:** phases 1 (two players) and 2 (vs bot) implemented (2026-12-05) and
  released, in production. Outside the roadmap phases. Plans: [phase 1](../plans/sink-the-fleet-phase-1.md),
  [phase 2](../plans/sink-the-fleet-phase-2.md).
- **Engine:** [packages/games/src/fleet/](../../packages/games/src/fleet/)
- **Bot:** [apps/bot-games/src/fleet/](../../apps/bot-games/src/fleet/) (prefix `sf`, command
  `/fleet`)
- **Mini App:** [apps/miniapp-games/src/fleet/](../../apps/miniapp-games/src/fleet/)
- **Where:** invited to in the chat, played in the Mini App.
- **Name:** "Battleship" is a Hasbro trademark. The game is known in Spain as "Hundir la
  flota", its generic name; in English the user-facing name is **Sink the Fleet**. Command
  `/fleet`, game type `fleet`.
- **Phases:** 1, two players (this page). 2, play vs bot. Both in production.
- **Decisions:** [ADR 0016](../adr/0016-per-seat-views.md) (per-seat views, see
  [Hidden information](#hidden-information)); it builds on
  [ADR 0014](../adr/0014-simultaneous-hidden-moves.md) (simultaneous, hidden moves) and
  [ADR 0015](../adr/0015-extra-turns.md) (extra turns).

## Rules

Each player hides a fleet on their own 8×8 grid, then they take turns shooting at a cell of
the opponent's grid. The opponent's answer is _miss_, _hit_ or _sunk_. The first player to sink
the whole opposing fleet wins. There are no draws.

- **Grid:** 8×8, columns A–H and rows 1–8. On a 360 px wide phone a cell is about 40 px, so
  both grids fit on screen and taps are easy.
- **Fleet:** 4 ships and 12 cells: 1 of 4 cells, 2 of 3 and 1 of 2. Ships are straight,
  horizontal or vertical. Placing 4 ships is quick, and with no single-cell ships the end of
  the game isn't a search for one lost cell. The fleet covers 19% of the grid, about the same
  as the classic 10×10 fleets (17–20%), so hits come as often.
- **Why smaller:** the classic Spanish game (10×10, 10 ships from 4 cells down to 1) takes long
  to set up and to play on a phone, in a group chat between other things.
- **Placement:** ships may not overlap or touch, not even diagonally. This is the usual rule in
  Spain, and it lets the board mark the cells around a sunk ship as water.
- **Setup:** both players place their fleet at the same time and in secret. The grid opens
  with a random valid fleet already placed; the player may move or rotate ships, shuffle again,
  or accept it as it is. Firing starts when both are ready.
- **Who shoots first:** the starting seat, which alternates each round as in every game
  ([ADR 0005](../adr/0005-play-vs-bot.md)).
- **A hit shoots again:** after a _hit_ or _sunk_ the same player shoots again; after a _miss_
  the turn passes. It is the common rule in Spain, it shortens the game, and it reuses the extra
  turn of Dots and boxes (ADR 0015). Decided (2026-12-05): it gives lucky first hits more
  weight, which is accepted for a short, casual game.
- **Sunk ships are revealed:** when a ship sinks, the shooter sees the whole ship and the cells
  around it are marked as water.
- **End:** when the game ends, both fleets are shown to both players.

## State and moves

| Field      | Meaning                                                             |
| ---------- | ------------------------------------------------------------------- |
| `fleets`   | Per seat, the list of ships, or `null` until that seat is ready     |
| `shots`    | Per seat, the cells (0..63) it has shot at on the opponent's grid   |
| `starting` | The seat that shoots first                                          |
| `turn`     | During setup, informational only (ADR 0014); then the seat to shoot |

A ship is `{ cell, length, vertical }`, where `cell` is its top-left cell (row × 8 + column).
The phase follows from the state: setup while a fleet is `null`, firing after. Whether a shot
was a hit and which ships are sunk are computed from `fleets` and `shots`, never stored.

Two kinds of move:

- `{ fleet: Ship[] }`, during setup. Either seat may place while its fleet is `null`, as in
  Rock, paper, scissors. `applyMove` refuses `already_placed`, `invalid_fleet` (wrong ships,
  outside the grid, overlapping or touching) and `finished`, never `not_your_turn`.
- `{ shot: 0..63 }`, while firing. `applyMove` refuses `not_your_turn`, `not_ready` (setup not
  over), `already_shot`, `invalid_cell` and `finished`.

Both players can press "Ready" at nearly the same moment. The Mini App sends the version it saw,
so the second save loses the version race and would get `stale`. As in ADR 0014, the server
reloads the game and retries a fleet move (up to 3 times), since it can't conflict with the
other one. This is the second game with that pattern: move it into the shared move code, as
ADR 0014 says. Built as `GameEngine.simultaneous` and `retryStale` in
`apps/bot-games/src/games/turns.ts`.

## Hidden information

Today every client gets the **whole** state: the Mini App API returns it in the snapshot
(`toSnapshot` in [miniapp-api.ts](../../apps/bot-games/src/games/miniapp-api.ts)) and the
Realtime trigger broadcasts it after every change
([30_realtime.sql](../../supabase/schemas/30_realtime.sql)). With a fleet in the state, either
player could read the other's ships from the network. Rock, paper, scissors avoided this by not
being in the Mini App at all; this game can't.

As built ([ADR 0016](../adr/0016-per-seat-views.md)):

1. **A view per seat, in the engine.** The engine exports a pure `viewFor(state, seat)` that
   returns what that seat may see: its own fleet and shots received; its shots at the opponent
   with their result (miss, hit, sunk); the opponent's sunk ships; whether the opponent is
   ready. Both fleets once the game is over. A spectator (`you: null` in the lookup) sees the
   shots and sunk ships only while the game is on, and the whole final board, like the
   players, once it is over.
2. **The server sends only views.** `toSnapshot` (and the lookup route) apply `viewFor` with the
   caller's seat. Since the result of a shot is only known on the server, the client doesn't
   apply moves optimistically for this game (`useGame` does today); the board shows the shot
   as pending until the answer arrives.
3. **Realtime carries no state for this game.** The trigger broadcasts `version`, `status`
   and the result fields without `state`, and the client fetches its view from the API when it
   sees a newer version. One extra request per move is fine for a turn-based game, and nothing
   secret ever goes through Realtime. The alternative, a topic per seat with a view in each
   broadcast, puts game rules in SQL or moves broadcasting out of the save transaction, so it
   is rejected for now.
4. **Moves stay server-side.** `games` and `game_moves` already have no client policies, so the
   stored fleets can't be read directly.
5. **The chat message shows no board and no shots,** only the players while the game is on.
   It is edited once, at the end, with the result (see [Decisions](#decisions)).

Per-seat views are the main cost of this game. Once built, they unlock other games with hidden
information (cards, for instance).

## How it is played in Telegram

1. `/fleet` in a group or `@bot` in any chat (inline mode) posts an invitation. In phase 1 a
   second player joins, or the creator taps "Play vs bot" and picks a level (phase 2).
2. The message has a `url` button that opens the game in the Mini App
   ([ADR 0007](../adr/0007-opening-mini-apps-from-chats.md)).
3. **Setup screen:** the player's grid opens with a random valid fleet, so "Ready" works from
   the first second. To change it:
   - **Move:** drag a ship to another place. While dragging, its cells turn red where it would
     overlap or touch another ship or leave the grid; dropping there puts it back where it was.
   - **Rotate:** tap a ship. It turns around its first cell; if it doesn't fit, it stays as it
     was and shakes briefly.
   - **Shuffle:** a button that places a new random fleet.
   - **Ready** sends the fleet and then shows "Waiting for Ben…". The fleet can't change after
     that.

   The random fleet and the edits happen only in the Mini App: nothing is saved until "Ready",
   and the server validates the fleet then, as any move. The generator is a pure function in
   the engine (`randomFleet(rng)`), shared by the Mini App now and by the bot in phase 2. With
   12 cells in 64 random placements fit easily; when a ship finds no room, the generator
   starts the whole fleet again instead of searching, so it never gets stuck. A test builds
   thousands of fleets from different seeds and checks every one is valid.

4. **Firing screen:** the opponent's grid on top, large, where the player taps to shoot; the
   player's own grid below, small, with the opponent's shots. On a short screen, a toggle
   between the two grids. The last shot on each grid is highlighted, so a run of hits can be
   followed.
5. Ships left are listed for both sides (sunk ones crossed out).
6. At the end both fleets are revealed in the Mini App, and the invitation is edited with the
   result, the ships the winner had afloat and each player's hits, for example
   `Ana wins with 2 ships afloat · 14/22 vs 11/20 hits`. Its buttons are the shared ones of
   every Mini App game (`miniAppGameKeyboard`): "🔁 Rematch" and "🎮 See the board", which
   opens the finished game in the Mini App, as in Four in a row. Anyone in the chat can open
   it and see the final board: both grids with every ship, hit and miss.

## Competitive mode

Started by `/fleet` in a group, the creator can switch the invitation to competitive mode
([ADR 0019](../adr/0019-competitive-mode.md)): a Fischer clock per player, **2+2** (2 minutes plus 2 seconds per shot).
Placing the fleet is the lobby: there is no Ready button, each player has 2 minutes to place
theirs and no clock runs until both fleets are in. A fleet missing at 2 minutes cancels the
game with no loss for anyone. Then a 3 s countdown and the clocks run; a hit keeps the turn and
the same clock. A player whose clock reaches zero loses on time, and there is no rematch: the
chat suggests `/fleet` again. First drafted as 4+2; shortened after play tests in Telegram.

## Phase 2: the bot

Built in [packages/games/src/fleet/ai.ts](../../packages/games/src/fleet/ai.ts). The bot places a
random valid fleet (`randomFleet`), then shoots by level. It decides from its own view
(`viewFor`, ADR 0016), never from the human's hidden fleet: a test checks that two states with
the same view give the same shot.

| Level  | Behaviour                                                                                                                                                      | Average shots to sink a fleet |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Easy   | Random shots at cells not tried yet                                                                                                                            | 60                            |
| Normal | Hunt and target: random shots until a hit, then along a line of hits or next to a hit until the ship sinks; skips cells next to sunk ships                     | 33                            |
| Hard   | Probability density: counts the placements of the ships still afloat that fit each cell, given misses, hits and sunk ships, and shoots at the most likely cell | 26                            |

Averages from 500 seeded games against random fleets (2026-12-05).

The bot's fleet is hidden like a human's. Its moves are saved with the human's move, as in Dots
and boxes, so a run of bot hits is one request and one update; the Mini App outlines every shot
of the run on the player's grid. The bot's run can be longer than the human has cells left, so
the turn loop's cap is now a fixed number ([ADR 0015](../adr/0015-extra-turns.md)).

## Decisions

Settled on 2026-12-05, before building:

- **Fleet of 4 ships** (4, 3, 3, 2) on 8×8. A fifth ship of 2 is a one-constant change if play
  tests show games are too short.
- **A hit shoots again** (see [Rules](#rules)).
- **No setup time limit** in phase 1. A player who never presses "Ready" is handled by game
  expiry (ADR 0010: 7 days for a game being played). No other game has turn timers; if many
  games stall in setup, that is the reason to design turn timers for every game, not only this
  one. The random starting fleet makes "Ready" a single tap, so stalls should be rare.
- **The chat message shows only the result.** Editing it on every shot would run into
  Telegram's limits in groups, more so with runs of hits (ADR 0008, ADR 0010). The end-of-game
  edit tells the story instead: ships left, each player's hits and the "See the board" button
  to the final board in the Mini App, as in Four in a row. The board is not drawn in the
  message itself: two 8×8 grids of emoji would make a very long message, and no other Mini
  App game does it.
