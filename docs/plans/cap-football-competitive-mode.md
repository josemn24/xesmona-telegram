# Plan: Cap Football's competitive mode

Status: A–E built on `feature/caps-competitive` (2026-12-15); F to do. Builds what
[ADR 0024](../adr/0024-cap-football-competitive-mode.md) proposes, on top of the competitive
mode of [ADR 0019](../adr/0019-competitive-mode.md) ([its plan](competitive-mode.md)).

## Context

Cap Football has no entry in `TIME_CONTROLS`, so its invitations don't offer the competitive
mode. Most of the mode would work if the entry were added today: the formation setup is the
lobby (`lobbyKind` is `'setup'`), and after every shot the game waits on one seat. Three things
don't:

- **Replays use the opponent's time.** `save_competitive_game` starts the next clock at `now()`,
  while the opponent's Mini App is still replaying the shot (up to about 12 s with a goal).
- **A timeout ends the match.** `flag_game`, `clock_tick` and a late move all call
  `flag_locked_game`, which the database runs without the engine. ADR 0024 turns a timeout into
  a goal for the opponent, plus 30 s on both clocks, which only the engine can compute.
- **The screen shows clocks from the lagging snapshot.** `CapsScreen` passes `GameShell` the
  snapshot it shows (`shown`), which lags the confirmed one while a shot plays. It also leaves
  out `useGame`'s `clock` controls, so no clock or lobby would show at all.

The end result: `/caps` in a group offers "⏱ Competitive · 2+3", replays are free, a timeout is
a goal, and the clocks on screen stand still while a shot plays.

## How the work is delivered

- On a branch from `main`, one commit per step. Each commit passes `pnpm check`, with the
  database tests running against the local Supabase (`pnpm db:start`).
- First commit: this plan.
- Database changes follow CLAUDE.md: edit `supabase/schemas/`, `pnpm db:diff <name>`, review
  the SQL, a hand-written migration for the privileges of the new function, then `pnpm db:reset`
  and `pnpm db:types`.
- Nothing is offered to players until step E adds the preset.

```
A  Shared model: hooks, replay length, timeout rule   (packages/games)                  —
B  Database: delay, pause kind, time_up, timeouts     (supabase)                        needs A's names
C  Server: delay, timeout path, flag, tick            (apps/bot-games)                  needs A, B
D  Mini App: clocks, countdown, input, timeout clip   (apps/miniapp-games)              needs A
E  Chat texts, preset on, docs                        (apps/bot-games, packages, docs)  needs C, D
F  Checks in the browser and on phones, tuning        (all)                             needs E
```

## A. Shared model

`packages/games` only; no behaviour changes for any game.

1. **`GameEngine` hooks** (`engine.ts`), both optional and pure, documented with ADR 0024:
   - `clockDelayMs?(state): number`: how long after this save the next clock waits.
   - `timeout?(state, seat): MoveResult<State, MoveError>`: the state after `seat` runs out of
     time.
2. **Clock types** (`api.ts`, `clock.ts`):
   - `TimeControl.timeoutBonusMs?: number`. Its presence means a timeout is a goal.
   - `timeoutRuleFor(engine, timeControl)`: true when both the preset and the engine have it.
3. **Replay length in one place** (new `caps/replay.ts`):
   - Move `celebrationMs` (1,500) and `resetMs` (360) from the Mini App's `playback.ts`.
   - `replayMs(last, outcome)`: the shot's `steps × 1000 / HZ` from `simulate`, plus
     `celebrationMs + resetMs` after a goal; `celebrationMs + resetMs` for a timeout. 0 when the
     match is over, since no clock follows.
   - The Mini App's `animate` uses the same constants, so a test can compare the two lengths.
4. **Cap Football's state** (`caps/engine.ts`):
   - `timeouts: [number, number]`, the goals each seat got from the other running out. States
     saved before this step have none: read it as `[0, 0]`.
   - `last` gains a second shape, `{ seat, timeout: true, before }`. A type guard,
     `isTimeout(last)`, keeps the code that reads shots narrowing explicitly: `playback.ts`
     and the tests.
5. **`caps.timeout(state, seat)`**: refuses `finished`, `not_ready` (setup) and `not_your_turn`.
   Otherwise the opponent's score and `timeouts` go up by one, the pieces go back to the next
   restart from `formationSeed` (as after a goal), `turn` stays with `seat`, `shots` doesn't
   change, and `last` records the timeout with the position before it.
6. **`caps.clockDelayMs(state)`**: `replayMs(state.last, outcome(state))`, 0 without `last`.
7. **Tests:** the timeout rule (score, turn, shots, restart, refusals, the match ending on a
   timeout goal); `clockDelayMs` equals the Mini App's animation length for the golden shots,
   with and without a goal; `parseMove` refuses `{ timeout: true }`; no engine other than
   `caps` defines the hooks.

## B. Database

`supabase/schemas/10_games.sql` and `70_competitive.sql`.

1. **Constraint:** `games_time_control_shape` accepts an optional integer `timeout_bonus_ms`,
   0 through 600,000.
2. **Pause kind:** a nullable column `clock_pause` (`'start'`, `'replay'`). `ready_game` and the
   setup lobby's end set `'start'`; a save with a delay sets `'replay'`, otherwise null.
   `game_clock` returns it as `pause` while `clock_since` is ahead (null afterwards), and adds
   `timeoutBonusMs` to `timeControl`. `ClockSnapshot` gains `pause: 'start' | 'replay' | null`
   here rather than in A, since the server's snapshot can't fill it before the column exists.
3. **Replay delay:** `save_competitive_game` takes `p_clock_delay_ms integer default 0`,
   refuses values outside 0–15,000 with `XC004`, and sets `clock_since = now() + delay`. The
   existing `not_started` check then also covers a shot sent during a replay.
4. **`XC005 time_up`:** in `save_competitive_game`, when the mover's time is up and the game's
   `time_control` has `timeout_bonus_ms`, raise it and save nothing, instead of flagging.
5. **`timeout_competitive_game(p_game_id, p_expected_version, p_seat, p_state, p_status,
p_result, p_winner_seat, p_running_seat, p_clock_delay_ms, p_state_public)`**:
   - Calls `compensate_clock_gap()` first, keeping the lock order.
   - Locks the game at the expected version. Returns null, changing nothing, unless the game is
     `playing`, has `timeout_bonus_ms`, `clock_seat = p_seat`, and `clock_left_ms <= 0`.
   - Clocks: `p_seat` gets the bonus; the other seat's stored time gains it.
   - Saves the state, bumps `version` by one and inserts `{ "timeout": true }` for `p_seat` into
     `game_moves`, so the history keeps one row per version.
   - Starts `p_running_seat`'s clock after the delay (`clock_pause = 'replay'`), or finishes the
     game with `end_reason = 'flag'` when `p_status` is `finished`.
6. **Flags and the tick:** `flag_game` returns null for games with `timeout_bonus_ms` (the
   server handles them). `clock_tick` skips them in its flag loop and returns their ids in a new
   out parameter, `timeouts_due uuid[]`.
7. **Privileges:** a hand-written migration revokes `timeout_competitive_game` from `public`,
   `anon` and `authenticated`, like the other competitive functions.
8. **Tests** (`clock.db.test.ts` and the store tests): the delay and `pause`; a shot during the
   delay refused with `not_started`; `XC005` only with the bonus; the timeout function's checks,
   clocks, version, move row and finished case; `flag_game` and `clock_tick` leave bonus games
   alone and report them; outage compensation still shifts a delayed `clock_since`.

## C. Server

`apps/bot-games/src/games/`.

1. **Store** (`store.ts`): `p_clock_delay_ms` in the competitive save; map `XC005` to a new
   refusal, `time_up`; `timeoutGame(db, game, save)` for the new function; `clockTick` returns
   `timeoutsDue`; `toTimeControl` reads `timeout_bonus_ms`.
2. **Turns** (`turns.ts`): a competitive save also passes
   `clockDelayMs: engine.clockDelayMs?.(state) ?? 0`.
3. **One timeout path:** `applyTimeout(db, engine, game)` loads the game, runs
   `engine.timeout(state, clock.runningSeat)`, and saves it with `timeoutGame`, with the
   delay, running seat, outcome fields and `statePublic` computed as for a move. A null result
   (time not up, or another call won) returns the current game.
4. **Its three callers:**
   - **A late shot.** `playTurn` catches `time_up`, calls `applyTimeout` and returns a new turn
     error, `timed_out`, with the game. The Mini App API answers 409, with the snapshot, like
     `flagged`.
   - **`POST /:id/flag`.** For an engine and preset with the timeout rule it calls
     `applyTimeout` instead of `flagGame`.
   - **The ticker.** For each id in `timeoutsDue`, it calls `applyTimeout`, one at a time, and
     logs the count with the others. A failure skips that game until the next tick.
5. **Tests:** a late shot comes back `timed_out` with the goal applied once; two concurrent
   flags apply one timeout; the ticker applies a due timeout with nobody connected; a timeout
   goal that wins finishes the game with `end_reason = 'flag'`; other games still lose on time.

## D. Mini App

`apps/miniapp-games/src/`. Shared changes are opt-in, so other games look the same.

1. **Clocks from the confirmed snapshot.** `GameShell` takes an optional `clockSnapshot`;
   without it, it reads `snapshot.clock` as today. `CapsScreen` passes `useGame`'s `clock`
   controls and the confirmed snapshot's clock. The flag call reads the same clock.
2. **The start countdown** shows only when `clock.pause === 'start'`.
3. **Input waits for the clock.** `CapsScreen`'s `ready` also needs the player's own clock to be
   running (`since` reached, with the skew), with a timer that re-renders at `since`. A player
   who reconnects mid-replay waits out the delay before the pitch takes a shot.
4. **The setup lobby's line:** `GameShell` takes the lobby text from the screen. Cap Football
   says "The clocks start once both formations are chosen"; Sink the Fleet keeps its line.
5. **The timeout clip** (`playback.ts`, `CapsScreen`, `Pitch`): a new state with the same
   `shots`, one more timeout and `last.before` equal to the shown position plays as a clip: a
   notice over the pitch ("Time! Goal for Ada") for `celebrationMs`, then the walk back to the
   formation. The score changes with the notice and the goal haptic fires then. A shot refused
   with `timed_out` stops its animation and plays the timeout from the returned snapshot.
6. **Lab** (`?capsLab=1`): a button that plays a timeout clip, to check the notice without a
   server.
7. **Tests:** the playback reducer (timeout clip, refusal with `timed_out`, a missed version
   still jumps); `StartCountdown` with each `pause`; `ready` before and after `since`; the
   animation length equals `replayMs`.

## E. Chat, preset and docs

1. **Chat** (`caps/game.ts`, `texts.ts`): the end message gives the score and, with
   `end_reason = 'flag'`, says the deciding goal came on time ("Ada wins 2–1, the last goal on
   time") instead of the generic "won on time". The invitation and lobby texts are generic and
   need nothing.
2. **Preset on:** `caps: { baseMs: 2 min, incrementMs: 3 s, timeoutBonusMs: 30 s }` in
   `TIME_CONTROLS`. A test checks that every preset with `timeoutBonusMs` belongs to an engine
   with `timeout`. From here invitations offer the mode.
3. **Docs:** ADR 0024's status (built, pending play tests), the game page's competitive section
   and status line, the games README's presets, and this plan's results.

## F. Checks and release

1. **Browser, locally:** two players with `?devInitData` and a short time control set in the
   local database. Check that clocks stand still during a replay and a goal; that a timeout
   plays its clip, adds 30 s to both clocks and gives the kick-off to the late player; a timeout
   that wins; reconnecting mid-replay; and the start countdown only at the start.
2. **Device check of the physics** (ADR 0022, point 10): the golden shots on iOS, Android, macOS
   and Windows. **Release blocker:** a phone whose replay has a different length gains or loses
   that time.
3. **Play tests on phones:** a few competitive matches in a group, to tune 2+3 and the 30-second
   bonus.
4. **Deployment:** apply the migrations, then deploy the server and Mini App together (the
   server serves it). The order is safe: the new arguments default to 0, `XC005` and the tick's
   new list only concern games with `timeout_bonus_ms`, which only the new server creates, and
   an old server ignores the tick's extra field.

## Decisions made in this plan

- **`clock_pause` as a column**, rather than deriving the pause from the clocks: the start and a
  replay can't be told apart reliably otherwise.
- **The timeout as a server-only move in `game_moves`,** to keep one row per version.
- **A late shot shows the timeout, not the shot:** the shot was never saved.
- **The chat's setup lobby line is per game** (`ChatGame.setupLobby`): it said "place their
  fleets" for any setup lobby, so E's "the lobby texts are generic" was wrong.
- **After an external review (2026-12-15):** a late shot's timeout replaces its prediction even
  once the predicted goal is on screen (the playback keeps the server's last snapshot as its
  base); a player can't shoot once their own clock shows zero ("Time's up…" until the server
  answers); each tick spends at most 2 s on timeouts, so a burst can't stretch the gap between
  ticks into a false outage; the end text says "came from a timeout" ("on time" read as
  "punctually"), and the invitation states the rule.
- **The Lab's Timeout button** gives the timeout to the player about to shoot, so two clicks end
  the match.

## Not in this plan

- Rankings and whether a goal on time counts like any other (ADR 0024 keeps `timeouts` for
  them).
- Competitive games outside groups, vs bot or with a rematch (ADR 0019).
- Lag compensation and other time controls.

## Done when

- [x] A–E committed, and `pnpm check` passes with the database tests against the local Supabase.
- [ ] The browser checks in F pass.
- [ ] The device check of the physics passes on phones.
- [ ] Play tests confirm or retune 2+3 and the 30-second bonus.
