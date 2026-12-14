# Plan: Cap Football formations, part 2 (public state per save)

Status: A–E built on `feature/caps-formations` (2026-12-14), after
[part 1](cap-football-formations.md). `pnpm check` passes with the database tests running
against the local Supabase, and a local match in the browser plays as before. Part 3 built the setup screen, in
[its own plan](cap-football-formations-part-3.md), and
[part 4](cap-football-formations-part-4.md) switched the setup on.

## Context

[ADR 0023](../adr/0023-cap-football-formations.md) hides each seat's formation until both have
chosen, then makes the state public again. Part 1 gave the engine everything for that,
`viewFor` and `isPublic` included, but left them out of the `caps` object. Part 2 wires them
through the database, the server and the Mini App.

Today a game's broadcasts carry `state` only when its type is in `game_state_is_public`, a
fixed list of engines without `viewFor` (ADR 0016). After this part:

- Every save also stores `games.state_public`: the engine's `isPublic(state)`, false for
  engines without it.
- The Realtime trigger sends `state` when the type is on the list **or** the row's
  `state_public` is true.
- The Mini App decides per snapshot whether it can predict moves, instead of per engine.
- `caps` gains `viewFor` and `isPublic`, and leaves the list.

**Players see no change.** The setup stays off until part 4, so every Cap Football state is
public, every broadcast still carries it, and the player's own shot is still predicted and
animated at once. What changes is the path: Cap Football's state goes out because its saves
say so, not because its type is on the list.

### A change from part 1's split

Part 1's plan put "`useGame` per snapshot" in part 3. It moves here. Today `useGame` treats any
engine with `viewFor` as hidden for the whole game: wiring `viewFor` into `caps` without that
change would stop the Mini App predicting shots. Both must ship together, so part 2 ends with
Cap Football on the new path and working as today, checked end to end. Part 3 keeps the setup
screen, rematch, the last choice and the Lab.

| Part | What                                                                        | Where                                              |
| ---- | --------------------------------------------------------------------------- | -------------------------------------------------- |
| 1    | Formations, setup phase, bot choice, views, balance tests (built)           | `packages/games`, `apps/bot-games` tests           |
| 2    | `state_public`, Realtime trigger, `useGame` per snapshot, wiring (**this**) | `supabase`, `apps/bot-games`, `apps/miniapp-games` |
| 3    | Setup screen, `CapsView` in the screen, rematch, last choice, Lab           | `apps/miniapp-games`                               |
| 4    | Switch the setup on, play tests on phones, docs, later remove F3            | all                                                |

## How the work is delivered

- On `feature/caps-formations`, after part 1, one commit per step. Each commit passes
  `pnpm check`, and the database tests run against the local Supabase (`pnpm db:start`).
- First commit: this plan.
- Database changes follow CLAUDE.md: edit `supabase/schemas/`, `pnpm db:diff <name>`, review
  the SQL, a hand-written migration for privileges and data, then `pnpm db:reset` and
  `pnpm db:types`.

```
A  Column, function arguments, trigger    (supabase)                          —
B  The server stores isPublic             (packages/games, apps/bot-games)    needs A
C  useGame decides per snapshot           (apps/miniapp-games)                —
D  Wire caps and take it off the list     (caps/index.ts, supabase, tests)    needs A, B, C
E  Docs                                   (ADR 0023, ADR 0016, plans)         needs D
```

## A. Column, function arguments and trigger

`supabase/schemas/10_games.sql`:

- `state_public boolean not null default false`, after `state`, with a comment: true when the
  engine says every seat may see this state although the game has `viewFor` (ADR 0023). The
  server sets it with every state it writes. False is the safe default: a forgotten value costs
  a fetch, never a leak.

`supabase/schemas/20_functions.sql` and `70_competitive.sql`: every function that writes
`state` takes `p_state_public boolean default false` as its last argument and stores it with
the state:

| Function                | Called by                         |
| ----------------------- | --------------------------------- |
| `create_game`           | `createGame`                      |
| `join_game`             | `joinGame`                        |
| `start_vs_bot`          | `startVsBot`                      |
| `save_game`             | `saveGame` (moves and rematches)  |
| `save_competitive_game` | `save_game`, which passes it down |

The other updates that bump `version` (`ready_game`, `flag_game`, `clock_tick`,
`expire_games`) don't touch `state`, so the stored `state_public` still describes it.

`supabase/schemas/30_realtime.sql`:

- `broadcast_game_change` sends `state` when
  `public.game_state_is_public(new.game_type) or new.state_public`.
- The comments on the function and on `game_state_is_public` say the list is for engines
  without `viewFor`, and the column for engines with `isPublic`.

Migrations:

- `pnpm db:diff formations_state_public`. The four functions change signature, so the diff
  drops and creates them again, as in `competitive_mode`. Check it drops the old signatures:
  an old overload left beside the new one would make PostgREST calls ambiguous.
- A hand-written `*_formations_state_public_privileges.sql`: the dropped and recreated
  functions get Supabase's default grants back, so revoke `execute` again from `public`,
  `anon` and `authenticated`, as `20261209133553_competitive_mode_privileges.sql` does.
- `pnpm db:types` updates `packages/contracts/src/database.types.ts`.

Tests:

- **The column opens a hidden type** (`realtime.db.test.ts`). A `fleet` row saved with
  `p_state_public: true` broadcasts its state; the existing Sink the Fleet test, saved without
  it, still gets `state: null`. This tests the trigger alone, with a synthetic state, before
  any engine sets the column.
- **The functions store it** (`games/store.db.test.ts`, `games/competitive.db.test.ts`).
  `create_game`, `join_game`, `start_vs_bot` and `save_game`, casual and competitive, store the
  argument, and leave false when it is omitted.

## B. The server stores `isPublic`

`packages/games/src/engine.ts` (next to `GameEngine`):

- `statePublic(engine, state): boolean`, which is `engine.isPublic?.(state) ?? false`. One place
  for the rule, used by every caller below.

`apps/bot-games/src/games/store.ts`:

- `statePublic: boolean` becomes a **required** field of `CreateGameInput` and `SaveInput`, and a
  required argument of `joinGame` and `startVsBot`. Each passes it as `p_state_public`.
  Required, so the typecheck finds every caller and a new one can't forget it.

Callers:

- `turns.ts`, `nextTurn`: `statePublic: statePublic(engine, state)` in the save, computed on the
  state after the bot's replies.
- `invitations.ts`: the two `createGame` calls, `joinGame`, `startVsBot` and the rematch
  `saveGame`, each with `statePublic(engine, <the state it writes>)`.
- Test fixtures that build a `SaveInput` or call these functions get the field.

Tests:

- **`statePublic`** (`packages/games`): false for an engine without `isPublic`, the engine's
  answer otherwise. With part 1's `isPublic` for Cap Football: false during setup, true after.
- **`nextTurn`** (`turns.test.ts`): with a test engine whose `isPublic` depends on the state,
  the save carries the value for the state after the bot's replies, not after the human's
  move. Vs bot this is what makes Cap Football's save public once the bot's formation
  completes the setup.
- **Invitations** (`games/invitations.test.ts`): the created, joined, started and rematch
  states each carry `statePublic`.

Every current engine either has no `viewFor` or no `isPublic`, so after this step every save
stores false and nothing broadcasts differently.

## C. `useGame` decides per snapshot

`apps/miniapp-games/src/games/status.ts`:

- `isHidden(engine, state): boolean`, which is
  `engine.viewFor !== undefined && !(engine.isPublic?.(state) ?? false)`. The snapshot's
  `state` is the player's view; `isPublic` must answer false on any view that hides something
  (part 1's `isPublic` for Cap Football does: a hidden formation is null).

`apps/miniapp-games/src/games/useGame.ts`:

- `hidden` is computed from the current snapshot with `isHidden`, not once from the engine.
  It decides, as today, whether `play` predicts the move or waits with `pending`, and whether
  the outcome comes from the engine or from the saved result.
- A broadcast without `state` still triggers a fetch. One with `state` is accepted for any
  game, as today: a hidden game never gets one.
- The file's header comment describes the per-snapshot rule.

Tests (`status.test.ts`):

- `isHidden` is false for an engine without `viewFor`, true for one with `viewFor` and no
  `isPublic` (Sink the Fleet), and follows `isPublic` otherwise.

No engine has `isPublic` yet, so nothing changes in the Mini App after this step.

## D. Wire `caps` and take it off the list

`packages/games/src/caps/index.ts`:

- Add `viewFor` and `isPublic` from `./view` to the `caps` object, and replace the comment that
  says they wait for part 2.
- `caps.initialState` still starts without setup, so `isPublic` is true for every state the
  server writes today.

`supabase/schemas/30_realtime.sql`:

- Take `'caps'` off `game_state_is_public`. `pnpm db:diff caps_state_public`.
- The hand-written migration also sets `state_public = true` for every existing `caps` row.
  None is in a setup today, and without it a match in progress would broadcast without state
  until its next shot.

`apps/miniapp-games/src/caps/CapsScreen.tsx`:

- No change, as built. `useGame`'s `View` stays `State`: outside the setup the view is the
  state, and the setup is still off. Part 3 switches it to `CapsView` with the setup screen,
  the first screen that reads `ready` or a null formation.

Tests:

- `packages/games/src/caps/view.test.ts`: the test that the views are not wired becomes one
  that they are, and that `caps.isPublic(caps.initialState(0))` is true.
- `realtime.db.test.ts`: the list test needs no change (Cap Football now has `viewFor`, so it
  expects it off the list). A new test runs a Cap Football round through the server's save
  path, with `initialState(0, undefined, seed, true)` from the engine module since the engine
  object has no setup yet:
  - a save with one formation chosen broadcasts `state: null`;
  - the save that completes the setup, and a shot after it, broadcast the state.
- `apps/bot-games/src/caps/handlers.db.test.ts`: a shot through the Mini App API stores
  `state_public = true`, and the snapshot equals the stored state for both seats and for a
  spectator.

Check in the browser with `pnpm dev`: a vs-bot match and a two-player match in the Mini App,
with the player's own shot animated at once and the opponent's shot arriving by broadcast.
The network panel shows no extra `GET` after a broadcast.

## E. Docs

- ADR 0023: point 5 and the consequences say it is built; `useGame` per snapshot is part 2.
- ADR 0016: one paragraph that `isPublic` and `state_public` let a game with `viewFor` be
  public for part of a round, linking ADR 0023.
- `docs/games/cap-football.md`: the state is public through `state_public`, not the list.
- Part 1's plan: the parts table moves "`useGame` per snapshot" to part 2, and its status line
  links this plan.
- This plan's status and "Done when" boxes.

## Deployment

The server serves the Mini App, so both change in one deploy. Apply the migrations first:

- After A's migration and before the new server, saves omit `p_state_public` and store false.
  Nothing changes, since every type that broadcasts its state is still on the list.
- After D's migration and before the new server, Cap Football is off the list and new saves
  store false, so its broadcasts go without state. Clients fetch the snapshot instead: no leak
  and nothing breaks, only an extra request per shot until the server is deployed. Deploy the
  server straight after the migrations.

## Not in this part

- The setup screen, rematch with a new setup, remembering the last choice and the Lab (part 3).
- Switching `caps.initialState` to `setup = true`, the competitive setup lobby, turn notices
  for the setup, the chat message during setup, play tests and removing F3 (part 4).

## Results

- **Database.** The generated migration dropped the five old signatures before creating the
  new ones, so no overload is left. A second `db diff` finds no changes. The `game_state_is_public`
  change is a `create or replace`, which keeps its privileges, so step D needed only a data
  migration.
- **Tests.** `store.db.test.ts` checks that the five functions store the argument, false when
  left out, casual and competitive. `realtime.db.test.ts` checks the trigger with a synthetic
  state, then a Cap Football round with the setup through `playTurn`: the first formation
  broadcasts no state, the second and the first kick-off do, with both formations. The Cap
  Football handler test checks `state_public` after joining, starting vs bot, shots and a
  rematch, and that both players' snapshots equal the stored state.
- **Browser.** A local two-player match opened with `?devInitData`. Ada's shot animated at once
  with a single `POST`. Ben's shot, posted from outside, arrived by broadcast with no `GET`
  (fetches and visibility changes logged in the page), and the console stayed clean.

## Done when

- [x] A–E committed on `feature/caps-formations`, and `pnpm check` passes with the database
      tests running against the local Supabase.
- [x] `game_state_is_public` no longer lists `caps`, and a Cap Football save broadcasts its
      state because its `state_public` is true.
- [x] A Cap Football save during setup, made in a test, broadcasts no state.
- [x] In the Mini App, Cap Football plays as before: own shots predicted and animated, the
      opponent's shots by broadcast with no extra fetch.
