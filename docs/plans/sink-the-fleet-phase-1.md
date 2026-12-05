# Plan: Sink the Fleet, phase 1 (two players)

Status: A–E built on `feature/sink-the-fleet` (2026-12-05), in one branch rather than separate
PRs. `pnpm check` and the database tests pass; the setup and firing screens were tried in a
browser with signed dev `initData`. Still to do: play in Telegram with two accounts (iOS,
macOS, Android), then merge.

## Context

Sink the Fleet is fully designed in `docs/games/sink-the-fleet.md` (branch `docs/sink-the-fleet`)
but has no code. Phase 1 is two players: invited with `/fleet` or inline, played in the Mini App.
It is the first Mini App game with hidden information. Today every client gets the whole state:
from `toSnapshot` in `apps/bot-games/src/games/miniapp-api.ts`, from the lookup route and from
the Realtime trigger in `supabase/schemas/30_realtime.sql`. So most of the work is shared code:

- per-seat views,
- moves without optimistic updates,
- broadcasts that carry no state,
- the "retry a simultaneous move" pattern from rock, paper, scissors, moved into shared code.

The game itself is a pure engine, a `ChatGame` and one Mini App screen.

## How the work is delivered

The same approach as Phase 4 (`docs/plans/phase-4b-wall-race.md`):

- Small PRs (A–E) go into an integration branch, `feature/sink-the-fleet`, which is merged to
  `main` once. The `docs/sink-the-fleet` branch is merged into it first.
- Nothing can be reached by players until E adds the game to `CHAT_GAMES`.
- First commit: copy this plan to `docs/plans/sink-the-fleet-phase-1.md`.

```
A  Shared code: views, JSON moves, simultaneous retry, stateless broadcasts  (games, bot-games, miniapp)
B  Fleet engine: rules, randomFleet, viewFor, stats                         (packages/games)  can run alongside A
C  Backend: Realtime trigger, ChatGame, texts, API tests                    (supabase, bot-games) needs A, B
D  Mini App screen: setup, firing, end                                      (miniapp-games)   needs A, B
E  ADR, docs, add the game to the catalogue, play in Telegram, merge         needs C, D
```

## A. Shared code (no behaviour change for the six existing games)

**Contract** (`packages/games/src/engine.ts`). Three additions, all optional or wider, so the
existing engines don't change:

- `encodeMove` returns a JSON object (`JsonObject`, a new type next to `Outcome`) instead of
  `Record<string, number>`. A fleet holds an array of ships with a boolean `vertical`.
  - Also widen `SavedMove.move` in `apps/bot-games/src/games/store.ts:52`.
  - `game_moves.move` is already `jsonb`, so the database doesn't change.
- `viewFor?(state, seat: Seat | null): unknown`: what that seat (or a spectator, `null`) may
  see. Engines without it are served their whole state, as today.
- `simultaneous?(move): boolean`: true for a move either seat may make in any order, which can't
  conflict with the other seat's move (ADR 0014). A save of such a move that loses the version
  race is retried on the fresh game.
  - Rock, paper, scissors: `() => true`.
  - Fleet: true for `{ fleet }` moves.

**Turns** (`apps/bot-games/src/games/turns.ts`):

- Move the reload-and-retry loop (`MAX_TRIES = 3`) from
  `apps/bot-games/src/rock-paper-scissors/handlers.ts` into a shared helper:
  `retryStale(attempt: () => Promise<TurnResult | Answer>)`. Each try reloads the game.
- Rock, paper, scissors keeps its own checks inside the callback (the `attempt` number); its
  handler tests must pass unchanged.

**API** (`apps/bot-games/src/games/miniapp-api.ts`):

- `toSnapshot(game, userId, engine)`: `state = engine.viewFor ? engine.viewFor(game.state, you) : game.state`.
- `POST /:id/moves`: parse the move first. For a simultaneous move, skip the
  `body.version !== game.version` check and save it through `retryStale`. Every other move keeps
  today's 409 `stale`.
- `gameLookupApi(db, engines)` instead of `types`, so the lookup also serves views. Update the
  call in `apps/bot-games/src/api/index.ts`.
- `GameSnapshot<State>` stays generic: for fleet, `State` is the view type.

**Broadcast type and Mini App hook:**

- `GameBroadcast.state` becomes `State | null` (`packages/games/src/api.ts`). `null` means "fetch
  your view".
- `useGame` (`apps/miniapp-games/src/games/useGame.ts`):
  - A broadcast with `state: null` calls `refresh()` instead of `applyBroadcast`.
  - When the engine has `viewFor`, `play` doesn't apply the move optimistically. It sends the
    move and waits for the server's answer, and exposes `pending: Move | undefined` so the board
    can show the shot as pending.
  - Hidden games get `outcome` from the snapshot (`status` / `winnerSeat`), not from
    `engine.outcome` on a view.
  - Loosen the hook's engine parameter to the members it uses (`type`, `encodeMove`, optional
    `applyMove`, `outcome`, `viewFor`), so the fleet screen can pass its engine with a view type.
- Tests:
  - `status.test.ts`: broadcast without state.
  - `turns.test.ts` / RPS handler tests: the retry.
  - Miniapp API db tests: a game type with `viewFor` serves views in `GET`, lookup and the move
    answer (use a test engine in `games/fixtures.ts`).

## B. Fleet engine (`packages/games/src/fleet/`, export `@xesmona/games/fleet`)

Game type `fleet`, as in the design doc.

**`engine.ts`:**

- Constants: `SIZE = 8` and `FLEET = [4, 3, 3, 2]`. A fifth ship is a one-constant change.
- Types:
  - `Ship = { cell, length, vertical }`.
  - `State = { fleets: [Ship[] | null, Ship[] | null], shots: [number[], number[]], starting, turn }`.
  - Shots stay in order, so the last one is the last element.
- Helpers: `shipCells`, `fleetProblem(fleet)` and `placementProblem(fleet, index, ship)`.
  - `fleetProblem` finds a wrong set of lengths, a ship off the grid, or ships that overlap or
    touch (also diagonally).
  - `placementProblem` lets the Mini App colour a ship red while it is dragged.
- `shotResult(state, seat, cell)` → `'miss' | 'hit' | 'sunk'`; `sunkShips(state, seat)`;
  `stats(state, seat)` → `{ hits, shots, afloat }`. These feed the result message
  ("Ana wins with 2 ships afloat · 14/22 vs 11/20 hits").
- `applyMove(state, seat, move)`, with the errors from the design:
  - Fleet moves: `already_placed`, `invalid_fleet`, `finished`, never `not_your_turn`. During
    setup `turn` is informational: the seat still to place, else `starting`. Once both fleets
    are placed, `turn = starting`.
  - Shots: `not_ready`, `not_your_turn`, `already_shot`, `invalid_cell`, `finished`. A hit or a
    sink keeps the turn; a miss passes it.
- `outcome`: the winner is the seat that has shot every cell of the other fleet. There are no
  draws.
- `legalMoves`: during setup `[]`, because fleets aren't enumerated. While firing, the untried
  cells of the seat to move. It is only used to bound the bot loop, and fleet has no bot.

**`fleet.ts`:** `randomFleet(rng)`. It places the ships longest first, choosing at random among
the positions that fit. When a ship finds no room, it starts the whole fleet again.

**`view.ts`:** `FleetView` and `viewFor(state, seat)`.

- A player sees:
  - their own fleet and the shots they received;
  - their shots, each with its result;
  - the opponent's sunk ships;
  - `ready: [boolean, boolean]`;
  - `turn` and `starting`.
- A spectator sees shots, results and sunk ships for both sides.
- Once there is an outcome, everyone sees both fleets.
- `FleetView` extends `TurnState`, so `GameShell` and `statusText` work unchanged.

**`index.ts`:** the `GameEngine` built with Zod.

- `parseMove`: `{ shot }` must be an integer from 0 to 63. `{ fleet }` must be exactly
  `FLEET.length` ships with integer `cell` and `length` and a boolean `vertical`.
- No `chooseMove` (phase 2), so no "Play vs bot" button.
- Includes `simultaneous` and `viewFor`.

**Tests:**

- Rules: every error code, extra turn on a hit, the turn passing on a miss, the win.
- Touching and diagonal fleets are refused.
- `randomFleet` across thousands of seeds: every fleet passes `fleetProblem`.
- `viewFor`: an opponent's unsunk ship never appears in the view of the other seat or of a
  spectator while the game is on; it appears once the game is over.
- `parseMove` with malformed input.

## C. Backend

**Realtime trigger** (`supabase/schemas/30_realtime.sql`):

- `'state', case when new.game_type = 'fleet' then null else new.state end`.
- Update the comment: hidden-information games broadcast no state.
- Run `pnpm db:diff fleet_hidden_state`, review the SQL, then `pnpm db:reset` and
  `pnpm db:types`.
- Check that the trigger function's privileges survive. If `db diff` recreates the function,
  repeat the `revoke` in a hand-written migration that says why.

**Bot** (`apps/bot-games/src/fleet/`), modelled on `dots-and-boxes/`:

- `keyboard.ts` with `PREFIX = 'sf'`. It must be unused; today's are `tt c4 wl wr rp db`.
- `text.ts` with `gameText` / `gameView`, using `miniAppGameKeyboard`:
  - While playing: the players only, and "The game is on: open it to play."
  - Finished: the result plus `stats`.
  - Expired: the shared expired line.
- `game.ts`: a `ChatGame` with `name: 'Sink the Fleet'`, `command: 'fleet'` and
  `play: { miniApp: true, view }`.

**DB tests:**

- Setup and ready:
  - Both players press "Ready" at the same version and both fleets land.
  - A shot before both are ready gets 422.
- Hidden information:
  - Neither `GET`, nor the lookup, nor a move answer contains the opponent's unsunk ships.
  - The Realtime broadcast for `fleet` has `state: null` (extend `realtime.db.test.ts`).
- End of the game: the chat message is edited once with the result.

## D. Mini App screen (`apps/miniapp-games/src/fleet/`)

**`FleetScreen.tsx`:** `useGame(fleet, lookup)` inside `GameShell`. It shows the setup screen
while my fleet is not placed, a waiting screen until both are ready, then the firing screen, and
both fleets at the end. `seatDetail`: the ships each side has left.

**`Grid.tsx`:** an SVG 8×8 grid like the other boards, with A–H and 1–8 labels.

- Cell states: water, miss, hit, sunk ship, my ship, pending, last shot (highlighted).
- Water around sunk ships is marked.

**`SetupBoard.tsx`:**

- It opens with `randomFleet(Math.random)`.
- Drag a ship with pointer events, snapping to cells. While dragging, cells turn red where
  `placementProblem` finds a problem; an invalid drop puts the ship back where it was.
- Tap a ship to rotate it around its first cell. If it doesn't fit, it shakes (Motion).
- Shuffle button, and a Ready button that sends `{ fleet }`. The screen then shows "Waiting for
  <name>…".

**`FiringBoard.tsx`:**

- The opponent's grid on top, large; tap an untried cell while it is my turn.
- My grid below, small, showing the shots I received.
- On short screens, a toggle between the two grids.
- `ShipsLeft`: ships remaining for both sides, sunk ones crossed out.

**Wiring and tests:**

- Add `fleet: () => import('../fleet/FleetScreen')` to `SCREENS` in `games/screens.ts` (and its
  test).
- Use `tap()` from `telegram.ts` for haptics.
- Pure helpers (cell state from a view, drag snapping) get unit tests, like `status.test.ts`.

## E. Release

- Write ADR 0016, "Per-seat views for hidden information". It covers `viewFor`, broadcasts
  without state, no optimistic moves, and `simultaneous` moved into the shared turn code. Add a
  pointer in ADR 0014's consequences.
- Add `fleetGame` to `CHAT_GAMES` in `apps/bot-games/src/catalog.ts`. The command, inline
  results, `/start` line and API routes all follow from that entry. Add `/fleet` to the bot
  command list if it is kept by hand anywhere.
- Update the docs:
  - `docs/games/sink-the-fleet.md` and the catalogue in `docs/games/README.md`: status
    Implemented.
  - The roadmap in `docs/project-overview.md`.
  - The game list in `CLAUDE.md`.
- Play in Telegram with the test bot through the tunnel, then merge `feature/sink-the-fleet` to
  `main`.

## Files to change (main ones)

- `packages/games/src/engine.ts`, `packages/games/src/api.ts`, `packages/games/package.json`
  (export), new `packages/games/src/fleet/*`
- `apps/bot-games/src/games/{turns,miniapp-api,store}.ts`, `apps/bot-games/src/api/index.ts`,
  `apps/bot-games/src/rock-paper-scissors/handlers.ts`,
  `packages/games/src/rock-paper-scissors/index.ts` (`simultaneous`),
  new `apps/bot-games/src/fleet/*`, `apps/bot-games/src/catalog.ts`
- `supabase/schemas/30_realtime.sql` + the generated migration
- `apps/miniapp-games/src/games/{useGame,status,screens}.ts`, new `apps/miniapp-games/src/fleet/*`
- `docs/adr/0016-per-seat-views.md`, game docs, overview, `CLAUDE.md`

## Verification

Use Node 24 first in `PATH` (Homebrew `node@24`), otherwise pnpm hangs.

1. After each PR: `pnpm check` (lint, typecheck, test, build).
   - B: `pnpm --filter @xesmona/games test`.
   - A and C: `pnpm db:start` and `pnpm db:reset`, then the bot-games db tests.
2. Leak check with `pnpm dev` and two Telegram test accounts through the tunnel. In the Mini App
   network panel and the Realtime frames, confirm that:
   - snapshots and move answers never contain the opponent's unsunk ships;
   - fleet broadcasts carry `state: null`.
3. Play through in Telegram:
   - `/fleet` in a group and an inline invitation; join.
   - Setup: drag, rotate, shuffle, an invalid drop, both players pressing Ready at nearly the
     same moment.
   - Firing: runs of hits keep the turn, a miss passes it, a sunk ship is revealed with water
     around it, the last shot is highlighted.
   - End: both fleets revealed, one chat edit with the result and stats, "See the board" as a
     spectator account, Rematch (the starting seat alternates).
   - Test on iOS, macOS and Android.
4. Regression: play one game each of Dots and boxes, Four in a row and rock, paper, scissors
   (simultaneous throws) to confirm the shared changes.
