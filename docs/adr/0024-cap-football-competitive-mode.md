# ADR 0024: Competitive mode in Cap Football

- Status: proposed (2026-12-15). Built on `feature/caps-competitive` (2026-12-15); now in
  production. Accepted once the device check of ADR 0022 (point 10) passes on phones and play
  tests confirm the preset.
- Builds on: ADR 0008 (rate limits), ADR 0010 (message renders), ADR 0017 (haptics), ADR 0019
  (competitive mode), ADR 0022 (deterministic physics), ADR 0023 (formations)
- Plan: [plans/cap-football-competitive-mode.md](../plans/cap-football-competitive-mode.md)
- Amends: ADR 0019, sections 5 ("Timeout is always a loss") and 7 ("Engines don't change")

## Context

ADR 0019 gives two-player Mini App games an optional competitive mode with a Fischer clock per
player. [Cap Football](../games/cap-football.md) was left out of its first version. Most of the
mode fits it unchanged:

- The formation setup (ADR 0023) waits on both seats, so `lobbyKind` makes it the lobby, as Sink
  the Fleet's fleets are: choosing a formation is being ready, with the 2-minute deadline and the
  3-second countdown before the first kick-off.
- After every shot the game waits on one seat, so `runningSeatAfter` picks the clock to run. No
  shot gives an extra turn.
- Server-only time, flags, `clock_tick`, outage compensation, no rematch and group-only games
  apply as for any game.

Two rules of ADR 0019 don't fit:

- **A shot takes seconds to watch.** The opponent's clock starts when the shot is saved. Their
  Mini App then replays it: up to the step cap (about 10 s, ADR 0022), plus 1.5 s of goal
  celebration and 0.36 s back to the kick-off formation after a goal. Charging that to a 2-minute
  clock takes a large share of it from a player who can do nothing meanwhile.
- **A loss on time throws away the score.** Cap Football is played to goals. A player 1–0 up who
  runs out of time would lose the whole match for one slow turn. Players found that too harsh.

There is also a display problem. The Cap Football screen passes `GameShell` the snapshot it shows,
which lags the confirmed one while a shot plays (see
[Showing a shot](../games/cap-football.md#showing-a-shot)). Clocks read from it would keep
running on screen after the server has stopped them, then jump.

## Decision

### 1. Preset: 3+2

`caps` gets the preset **3+2** in `TIME_CONTROLS`: 3 minutes plus 2 seconds per shot (changed
from 2+3 on 2026-12-31). A player
takes at most 30 shots; aiming takes a few seconds, and replays don't count (point 2). Tuned in
play tests, like the other presets. A match still ends at 2 goals or after 60 shots, and a level
score after 60 shots is a draw, as in casual matches.

### 2. Replays don't use anyone's time

After a save, the next clock starts only once the replay of what was saved is over: the server
sets `clock_since` that far ahead, as it already does for the 3-second start countdown.

- **The delay is exact.** It is the replay's length as the Mini App plays it: the shot's
  `steps × 1000 / HZ` ms, plus the celebration and the walk back to the formation after a goal
  (`celebrationMs + resetMs`), or the timeout notice and the walk back after a timeout goal
  (point 3). The simulation is deterministic (ADR 0022), so server and client agree.
  `celebrationMs` and `resetMs` move from the Mini App to `@xesmona/games/caps` so both read the
  same constants.
- **The engine computes it.** `GameEngine` gains an optional pure hook,
  `clockDelayMs(state): number`, read from the saved state's `last`. Cap Football recomputes the
  shot's simulation from `last.before` to count its steps; the state doesn't change. Engines
  without the hook get no delay.
- **The database applies it.** `save_competitive_game` takes `p_clock_delay_ms` (default 0,
  refused outside 0–15,000 ms with `bad_call`) and sets `clock_since = now() + delay`. With a
  future `clock_since` the existing code already does the right thing: `clock_left_ms` shows
  the full time, `clock_tick` can't flag early, and a shot that arrives early is refused with
  `not_started`.
- **Network delay stays the mover's.** The delay runs from the save, and the opponent's Mini App
  starts its replay when the broadcast arrives, a little later. That gap is charged to the
  opponent, as any latency is under ADR 0019; the increment pays for it.

### 3. Running out of time gives the opponent a goal

When the clock of the seat to shoot reaches zero, the game doesn't end: **the opponent scores a
goal**, and play goes on.

- **As after any goal:** the pieces go back to both kick-off formations (the next restart from
  `formationSeed`), and the seat that conceded, the one that ran out of time, kicks off, with the
  46% kick-off limit. Nobody shoots twice in a row: the opponent took the last shot.
- **Not a shot.** It doesn't count towards the 60-shot limit.
- **Both clocks gain 30 seconds.** The seat that ran out restarts from 30 s and the opponent
  gains 30 s on what was left. Refilling only the late player could leave them with more time
  than the opponent, which would reward running out; both gaining the same keeps the difference
  in the opponent's favour. A full refill (the base time) was rejected: it could make letting the
  clock run out a way to buy time, and it doubles the wait for a player whose opponent left.
- **The match can still end.** If that goal is the opponent's second, they win. Every timeout is
  a goal and a match ends by 3 goals at most, so a match has at most 3 timeouts. A player who
  leaves loses within their time left plus 30 s: a goal when their clock reaches zero, then the
  second 30 s later, at their own kick-off.
- **The state records it.** `last` gains a second shape, `{ seat, timeout: true, before }`, where
  `seat` ran out and `before` is the position at that moment, so the Mini App can show it
  (point 5). The state also counts `timeouts: [seat 0's, seat 1's]`, for statistics and future
  rankings, which decide later whether a goal on time counts like any other.
- **The engine owns the rule.** `GameEngine` gains an optional pure hook, `timeout(state, seat)`,
  which returns the state after the goal, refusing a finished game, the setup, or a seat that
  isn't to shoot. Engines without it keep ADR 0019's loss on time.

### 4. The server applies the timeout, the database checks the time

The database can't compute an engine's state, so it no longer ends a Cap Football game on its
own. ADR 0019's division holds: the database measures time and the server decides the rules.

- **Marked in the time control.** `TimeControl` gains an optional `timeoutBonusMs` (30,000 for
  Cap Football). Its presence means "a timeout is a goal, not a loss". It is copied into the
  game's `time_control` when the invitation turns competitive, so SQL tells the two rules apart
  without game-specific checks. A test checks that every preset with `timeoutBonusMs` belongs
  to an engine with `timeout`.
- **A late shot.** When the mover's time is up, `save_competitive_game` saves nothing and raises
  a new error, `XC005 time_up`, instead of flagging the game. The server then applies the
  timeout (below). The flag still wins over a late shot.
- **Applying it.** The server reads the game, computes `engine.timeout(state, seat)` and saves
  it with a new function, `timeout_competitive_game`. That function checks the version and,
  with its own `now()`, that the running clock is really at zero; otherwise it changes nothing.
  It sets both clocks (point 3), bumps `version`, records the timeout in `game_moves` as the
  server-only move `{ "timeout": true }` for the seat that ran out, and starts the kick-off
  clock after the delay of point 2. Clients can't send that move: `parseMove` refuses it.
- **Who triggers it.** `POST /flag` from a Mini App, a late shot, or `clock_tick`. For games
  whose time control has `timeoutBonusMs`, `clock_tick` reports them instead of flagging them,
  and the server applies the timeout within the next tick. Concurrent triggers are harmless: the
  version check lets one win.
- **When it ends the match.** The game finishes with the winner by score and
  `end_reason = 'flag'`, so the chat can say the deciding goal came on time.

### 5. In the Mini App

- **Clocks come from the confirmed snapshot**, not the shown one. `GameShell` takes the clock
  separately from the snapshot it draws. With point 2, both clocks then stand still on screen
  while a shot plays: the mover's was stopped at the save, and the opponent's hasn't started.
  The flag call reads the same clock.
- **The start countdown shows only at the start.** `StartCountdown` shows whenever
  `clock_since` is ahead; with point 2 it would show a 3‥2‥1 after every shot. The clock
  snapshot says which kind of pause it is, so the overlay shows only for the start.
- **Input waits for the clock.** The pitch accepts a shot only once the player's own clock runs,
  measured with the skew of ADR 0019. A player who reconnects mid-replay skips to the saved
  state (no replay) but still waits for the delay, so the server doesn't refuse the shot.
- **A timeout plays like a goal.** The playback queue gains a clip for `last.timeout`: a short
  notice over the pitch ("Time! Goal for Ada"), lasting `celebrationMs`, the heavy haptic of a
  goal, then the walk back to the formation. The score shown changes with the notice.
- **The setup lobby's line** names the formations: "The clocks start once both formations are
  chosen", instead of Sink the Fleet's fleets.

### 6. In the chat

As ADR 0019: the invitation shows "⏱ Competitive · 3+2", followed by the rule ("Out of time: a
goal for the opponent, then +30 s each."), and the message is edited at the
lobby, at the start and at the end, never per shot or per timeout (ADR 0008). The lobby line
names the formations ("Waiting for both players to choose their formations"). The end message
gives the score and the winner as usual and, when the deciding goal came from a timeout, says so
("⏱ The deciding goal came from a timeout.") instead of ADR 0019's "won on time".

## Alternatives considered

- **No replay delay, a larger increment.** Simpler, but a long shot or a goal still costs the
  opponent seconds the increment may not cover, and the cost depends on the shot.
- **The client reports when its replay ends.** It would make the client a source of timing,
  which ADR 0019 refuses. The server already knows the exact length.
- **Timeout is a loss (ADR 0019).** Rejected for this game: it ignores the score.
- **A timeout skips the turn and keeps the positions.** It would let the opponent shoot twice in
  a row from a position the late player can't answer, and would differ from every other goal.
- **Refill only the late player, or refill to the full base.** See point 3.
- **The database applies the timeout alone.** It would need the engine's rules in SQL.

## Consequences

- `GameEngine` gains two optional hooks, `clockDelayMs` and `timeout`; `TimeControl` gains
  `timeoutBonusMs`. Other engines and presets don't change, and ADR 0019's rules still apply to
  them.
- Cap Football's state gains `timeouts` and a second shape of `last`. The physics and
  `golden.json` don't change.
- `save_competitive_game` gains `p_clock_delay_ms` and the `XC005 time_up` error; a new
  `timeout_competitive_game` function; `clock_tick` and `flag_game` leave games with
  `timeoutBonusMs` to the server. The clock snapshot says which kind of pause is running.
- The Mini App's `GameShell` reads clocks from the confirmed snapshot, which also fixes the lag
  for any future game that animates its moves.
- A device whose simulation differs from the server's would animate a replay of a different
  length, and its player would gain or lose that difference. This is why the device check of
  ADR 0022 must pass before release.
- The preset and the 30-second bonus are first values, tuned in play tests.
