# ADR 0016: Per-seat views for hidden information

- Status: accepted (2026-12-05)
- Builds on: ADR 0009 (Mini App sessions and Realtime), ADR 0012 (`GameEngine` v2), ADR 0014
  (simultaneous, hidden moves), ADR 0015 (extra turns)

## Context

[Sink the Fleet](../games/sink-the-fleet.md) is the first Mini App game where a player may not
see part of the state: the opponent's fleet. Until now every client got the whole state, from
three places:

- the snapshot of `GET /api/games/<type>/:id` and of each move's answer (`toSnapshot` in
  `apps/bot-games/src/games/miniapp-api.ts`);
- the lookup, `GET /api/games/lookup/:id`;
- the Realtime broadcast, sent by the database after every change (`30_realtime.sql`).

Rock, paper, scissors avoided this by staying in the chat (ADR 0014). Sink the Fleet can't: it
is played in the Mini App. It also has a setup phase where both players place their fleets at
the same time, so a fleet move can lose the version race to the other player's.

## Decision

1. **A view per seat, in the engine.** `GameEngine` gains an optional
   `viewFor(state, seat | null)`: what that seat, or a spectator (`null`), may see. It is pure,
   like the rest of the engine, and tested there. Sink the Fleet's view holds the player's own
   fleet, the opponent's sunk ships, both sides' shots with their results and who is ready.
   Once the game is over it holds both fleets, for everyone.
2. **The server sends only views.** `toSnapshot` applies `viewFor` with the caller's seat, in
   the game routes, the move answers and the lookup (which now takes the engines, not just their
   types). Engines without `viewFor` are served their state, as before.
3. **Broadcasts carry no state for these games.** The trigger sends `state` only for the types
   listed in `game_state_is_public` (the games without `viewFor`) and `state: null` for every
   other type, so a new game is hidden until someone lists it. A db test
   (`realtime.db.test.ts`) checks that list against the engines' `viewFor`. The rest of the payload (version, status, result) is unchanged. The Mini App fetches its view
   when it sees a newer version with no state (`useGame`). That is one extra request per move,
   fine for a turn-based game, and nothing secret goes through Realtime. A topic per seat with a
   view in each broadcast was rejected: it puts game rules in SQL, or moves broadcasting out of
   the save transaction.
4. **No optimistic moves for these games.** The client can't run the engine on a view, and only
   the server knows whether a shot hit. `useGame` sends the move, exposes it as `pending` (the
   board marks the cell) and shows the server's answer. The outcome comes from the snapshot's
   `status` and `winnerSeat`.
5. **Simultaneous moves move to the shared turn code**, as ADR 0014 said they would at the
   second case. `GameEngine` gains an optional `simultaneous(move)`: true for a move either
   seat may make in any order (a fleet; a rock, paper, scissors hand). The API accepts such a
   move at any version, and `retryStale` in `games/turns.ts` reloads the game and saves it again
   when it loses the version race, up to 3 times. Rock, paper, scissors' chat handler uses the
   same helper.
6. **Moves are JSON.** `encodeMove` returns any JSON object, not only numbers: a fleet is a list
   of ships with a boolean `vertical`. `game_moves.move` was already `jsonb`.

## Consequences

- Stored states stay server-side: `games` and `game_moves` have no client policies, and only a
  game's players can join its Realtime topic.
- A game with hidden information needs three things: `viewFor`, a screen built on the view type,
  and its type in the trigger's `case`. Cards or any other hidden-information game reuse the
  rest.
- The trigger names `fleet` in SQL. With a second hidden-information game, consider a column or
  a list instead of growing the `case`.
- Hidden games cost one more request per move and show no optimistic move; their boards show
  the pending move instead.
- Later: a game whose secrets last only part of a round can say so with `isPublic(state)`
  ([ADR 0023](0023-cap-football-formations.md), Cap Football's formation setup). Every save
  stores it in `games.state_public`, the trigger also sends `state` when it is true, and
  `useGame` decides per snapshot whether it can predict moves. A game without `isPublic` stays
  hidden throughout, as described here.
