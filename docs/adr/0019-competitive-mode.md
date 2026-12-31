# ADR 0019: Competitive mode with chess clocks

- Status: accepted (2026-12-09); revised the same day after two reviews of the plan; amended
  for Cap Football by [ADR 0024](0024-cap-football-competitive-mode.md) (proposed)
- Builds on: ADR 0005 (play vs bot), ADR 0007 (opening Mini Apps), ADR 0008 (rate limits),
  ADR 0009 (Mini App sessions and Realtime), ADR 0010 (render queue and expiry), ADR 0014
  (simultaneous moves), ADR 0015 (extra turns), ADR 0016 (per-seat views), ADR 0018 (turn
  notifications)
- Plan: [plans/competitive-mode.md](../plans/competitive-mode.md)

## Context

Games are asynchronous and stay that way by default: a player may answer minutes or days later,
nudged by turn notices (ADR 0018). ADR 0018 set chess-style clocks aside for the default game,
and ADR 0010 left turn timers "for when rankings come".

Some players want the opposite: sit down together, play live and settle who is better. For that
the asynchronous game has three weaknesses:

- **Time is free.** A player can think for an hour, ask a friend or consult a solver.
- **Games stall.** A losing player can simply stop moving; only expiry (7 days) ends the game,
  with no winner.
- **No commitment.** Nothing tells both players that this game is meant to be played now.

We want an **optional competitive mode** for two-player Mini App games, with a clock per
player, that makes games live and finite and makes stalling and outside help costly. The
casual mode stays the default and doesn't change.

## Decision

### 1. Scope

- **Mini App games, two humans** (`mode = 'pvp'`): Four in a row, Walls, Wall Race, Dots and
  boxes, Sink the Fleet, and any future Mini App game (chess would be the obvious one).
- **Only games started with a command in a group** (`/walls`, `/fleet`…). A live game needs
  both players to know it has started, and only there can the bot reach them: turn notices
  (ADR 0018) exist only for command games in groups. Inline invitations have no message the bot
  can post next to, and editing a message notifies nobody, so in inline games and private chats
  most competitive lobbies would time out. They stay casual. Reaching players there (a private
  message after `requestWriteAccess`) can widen the scope later.
- **Not** in-chat games (tic-tac-toe, rock paper scissors): a clock needs a live display, and
  the chat can't show one (ADR 0008 forbids cosmetic edits).
- **Not** vs bot: the bot answers in the same save as the human (ADR 0005), so its clock never
  runs; a clock only for the human adds nothing a casual game lacks.

### 2. Choosing the mode

- The casual mode is what every command and inline result does today, and stays the default.
- **A button on the invitation.** A Mini App game's invitation posted by a command in a group
  gets a "⏱ Competitive" button under Join and Play vs bot. Only the creator may tap it, and
  only before anyone joins; it toggles the mode and edits the invitation, which then shows
  "⏱ Competitive · 5+3" and a "⏱ Casual" button to switch back. Other users get an alert. No
  new commands: one flow for both modes.
- Choosing "Play vs bot" on a competitive invitation starts a casual vs-bot game (section 1).

### 3. Time control

- **Fischer clock:** each player has a base time and gains an increment after each of their
  moves. Written as `base+increment`, minutes and seconds: `5+3` is 5 minutes plus 3 seconds per
  move. The increment absorbs network and Telegram latency and keeps long endgames playable.
- **One fixed preset per game**, the same for every competitive game of that type, so results
  are comparable when rankings come. Tuned with play tests in Telegram (2026-12-09); the first
  draft had Dots and boxes 3+2, Walls and Wall Race 5+3 and Sink the Fleet 4+2.
  Four in a row went from 2+2 to 3+2 after more play (2026-12-25).

  | Game           | Preset | Why                                      |
  | -------------- | ------ | ---------------------------------------- |
  | Four in a row  | 3+2    | Short games, but 2+2 proved too tight    |
  | Dots and boxes | 2+2    | Many forced moves; increment per line    |
  | Walls          | 3+2    | Long games, wall placement needs thought |
  | Wall Race      | 3+2    | As Walls                                 |
  | Sink the Fleet | 2+2    | The fleet setup is its lobby (section 7) |

  Added later: Cap Football 2+3 ([ADR 0024](0024-cap-football-competitive-mode.md)), Chess 5+3
  ([ADR 0026](0026-chess-rules-and-state.md)) and Five in a row 3+2.

### 4. Lifecycle

```
waiting ──join──▶ lobby ──both ready──▶ 3 s countdown ──▶ playing (one clock runs) ──▶ finished
   │                │                                          (flag or normal end)
   └─expire 24 h    └─2 min without both ready ──▶ cancelled (no result)
```

1. **Invitation (`waiting`).** As today. Join makes it a two-player game; "Play vs bot" turns
   it into a casual vs-bot game (no clock).
2. **Lobby.** After the second player joins, **no clock runs**. Both must open the Mini App and
   tap **"Ready"**. The screen shows who is ready and the lobby countdown; it doesn't show
   presence, which the server records but doesn't expose (ADR 0018). The chat message says
   "Waiting for both players to be ready".
   - **Lobby notice.** The joining player has just tapped Join in the chat; the creator may be
     away. The bot mentions **the creator only**, right away: no 60 s delay and no 5-minute
     cooldown (ADR 0018), which would bring the notice after the lobby is over. One notice per
     lobby, deleted when the creator is ready or the lobby ends. The creator can't have the game
     open yet (a waiting invitation has no Open game button), so no presence check is needed.
   - **Lobby timeout: 2 minutes.** Competitive games are agreed to be played now, so the wait is
     short. If both aren't ready by then, the game is **cancelled**: no winner, no rating change,
     and the message says so.
3. **Start.** When the second "Ready" is saved, the server sets the start time **3 seconds
   ahead** (a countdown on both screens) and the clock of the seat to move starts then. This
   avoids losing seconds to the Realtime delay of the "both ready" broadcast. A move during the
   countdown is refused.
4. **Playing.** Section 5.
5. **End.** Normal outcome (engine) or a flag (time runs out). The chat message is edited once
   with the result and the reason ("won on time").
6. **No rematch.** A competitive game that ends, on time or normally, or is cancelled has no
   Rematch button; its message suggests starting another with the game's command. Each
   competitive game is an explicit agreement (invitation, Join, both Ready) and its own game
   row, which keeps rankings simple later. Casual games keep their rematch as today.

A cancelled game is stored as `expired` with the reason `cancelled`: like an expired game it has
no winner; only its text differs, and it has no Rematch.

The Join is the **only way into a lobby**, so the lobby always has the creator in seat 0 and the
player who joined in seat 1.

**Who starts: the creator.** A competitive game is round 0 of its row and never gets a rematch,
so seat 0 moves (or shoots) first, as in the first round of any game. Casual games even out the
first player's advantage by taking turns starting each round; competitive games don't. We accept
that bias for now and revisit it with rankings (for example, a random first player).

### 5. The clock

**Only the server measures time.** The client never reports elapsed or remaining time; it can
only send moves, and the server timestamps them when they arrive (`now()` in the save's
transaction).

Stored per game:

| Column                      | Meaning                                                    |
| --------------------------- | ---------------------------------------------------------- |
| `time_control`              | `{ base_ms, increment_ms }`; null for casual games         |
| `clock_ms_0`, `clock_ms_1`  | Remaining time of each seat at `clock_since`               |
| `clock_seat`, `clock_since` | The seat whose clock runs and since when; null while none  |
| `lobby_ready`               | Seats that are ready (tapped "Ready" or made a first move) |
| `lobby_deadline`            | When the lobby is cancelled; null once the clock starts    |
| `end_reason`                | `outcome`, `flag`, `cancelled`, `expired`                  |

**At most one clock runs:** the clock of the seat the game is waiting on
(`awaitingSeats(engine, state)`, ADR 0018), when it waits on exactly one, **and the lobby is
over**. Waiting on one seat is not enough on its own: in Sink the Fleet's setup, once one fleet
is placed the game waits only on the other seat, which is still setting up (section 7).

**On every accepted move** of seat _s_, inside the same transaction as `save_game`:

1. `elapsed = now() − clock_since`; `clock_ms[s] −= elapsed`.
2. If `clock_ms[s] ≤ 0`, the move is **refused** and the game ends: _s_ lost on time. The
   flag wins over a move that arrives late, whatever the move was.
3. Otherwise `clock_ms[s] += increment_ms` (per move, so an extra turn in Dots and boxes or a
   hit in Sink the Fleet earns an increment for each move).
4. `clock_since = now()` and `clock_seat` is the seat now awaited. If _s_ still has the turn
   (extra turn), its clock simply keeps running.

The time spent between the client tap and the server's `now()` (network, Mini App) is charged to
the mover. The increment is what pays for it. No lag compensation in this version: it would make
the client a source of timing, which we refuse.

**The flag.** Nobody has to move for a game to end on time:

- The client shows the clock reaching zero and calls `POST /api/games/<type>/:id/flag`. The
  server checks with its own clock and ends the game if time is really up (either player, or a
  spectator's Mini App, may call it; it's idempotent and only acts when it should).
- Backstop: the server runs one `clock_tick()` every second that flags games whose clock is at
  zero and cancels lobbies past their deadline, in case nobody has the Mini App open.
- A flag bumps `version`, so the Realtime trigger tells open Mini Apps and the render queue
  edits the chat message, as any end of game does (ADR 0010).

**Timeout is always a loss**, even when the other player could no longer win. None of the
current games has a "can't win any more" state that is cheap and certain to detect; chess would
revisit this (insufficient material). _Amended by [ADR 0024](0024-cap-football-competitive-mode.md):_
a game whose time control has `timeoutBonusMs` and whose engine defines `timeout` turns a timeout
into a goal for the opponent instead (Cap Football). _And by [ADR 0026](0026-chess-rules-and-state.md):_
in Chess it is a draw when the opponent can't give mate.

**No pauses.** Hiding the Mini App, losing the connection or closing Telegram doesn't stop the
clock. That's the point of the mode, and the lobby makes it clear before anyone commits.

**Server outages are not the players' time.** If the server or the database is down (a deploy, a
crash), nobody can move, but the clocks in the database keep running. So `clock_tick()` records
when it last ran (a one-row `clock_heartbeat`). When more than 5 seconds have passed since then,
the server was away: every running clock and lobby deadline moves forward by that gap, minus the
1-second tick period, and those games bump `version` so open Mini Apps see the new times. Every
competitive function (a move, "Ready", a flag) checks the gap first, so the first move after an
outage is never charged for it. Only the server measures the gap.

### 6. In the Mini App

- **Two clocks**, each in its player's card in the header, under the name (moved there from
  above and below the board on 2026-12-11, to save vertical space on phones); the card of the
  player whose clock runs is highlighted. The client counts down
  locally from the last snapshot or broadcast: both carry `clock_ms_*`, `clock_seat` and
  `clock_since`, absolute values the client can count from.
- **Clock skew** is measured only on HTTP requests: the server's time in the response against
  the midpoint of the request's round trip, keeping the sample with the shortest round trip.
  Broadcasts don't carry a server time: Realtime's delay varies and `now()` in a trigger is the
  start of its transaction, so clocks would jump between updates.
- **Low time:** under 20 s the clock turns red; under 10 s it shows tenths and a haptic tick
  every second on the player's own clock only (ADR 0017: at most one haptic per update).
- **Closing confirmation** (Telegram's `closingConfirmation`) is on while a competitive game is
  in the lobby or in play, so a swipe doesn't close the Mini App by accident.
- **Optimistic moves stay**: the board updates at once; the clock switches when the server
  answers. A refused move (flag) shows the end of the game.
- On resume or reconnect, the snapshot fetch (ADR 0009) brings the clocks up to date.

### 7. Per-game rules

- **Walls, Wall Race, Four in a row:** no special case.
- **Dots and boxes:** extra turns (ADR 0015) keep the same clock running; one increment per
  line drawn.
- **Sink the Fleet: the fleet setup is the lobby.** The game has no separate "Ready" step:
  placing the fleet (its existing "Ready" button) is being ready. After the join the game goes
  straight to its setup with the 2-minute lobby deadline and no clock running. Placing the first
  fleet starts no clock, although the game then waits on one seat only. When the second fleet
  is placed, the lobby ends and the clock of the seat to shoot starts after the 3-second
  countdown. If a fleet is still missing at the deadline, the game is cancelled like any lobby.
  Nobody is placed a fleet they didn't choose, and nobody starts a competitive game without
  having been there.
- The rule is generic, not Fleet's: **a game whose initial state waits on both seats uses that
  phase as its lobby, and the lobby ends when both seats have made a move in the round and the
  game waits on exactly one seat.** A seat's first move counts as its "Ready". The second
  condition keeps a future game whose setup takes several moves per seat in its lobby until the
  setup is really over. No game-specific checks in SQL.

Engines don't change: the clock is not a game rule, it lives in the server and the database.
`awaitingSeats` is the only engine function the clock reads. _Amended by
[ADR 0024](0024-cap-football-competitive-mode.md):_ two optional, pure engine hooks,
`clockDelayMs` (the next clock waits for a replay) and `timeout` (a timeout as a game rule). Engines
without them keep the rules above.

### 8. In the chat

- The invitation shows the time control. The message is edited at the lobby, at the start and
  at the end (ADR 0008: never per move, never a countdown). The start of Sink the Fleet doesn't
  change the game's status (its setup lobby is already `playing`), so the end of a lobby, not
  only a status change, queues the edit.
- **Turn notices** (ADR 0018) are off during play in competitive games: the clock already
  presses, and a mention after 60 s is noise in a 5-minute game. In the lobby only the
  creator is mentioned, at once (section 4).
- The end message says how the game ended ("Ada won on time", or that the game didn't start)
  and has no Rematch button (section 4).

### 9. Fair play

The mode makes cheating costly, not impossible:

- Time comes only from the server (section 5); the client can't stop or slow its clock.
- Hidden information is already server-side (ADR 0016); a modified Mini App can't see the
  opponent's fleet.
- Outside help (a solver, a friend) still works within the time, but costs time. With rankings,
  leaving counts as a loss (the clock runs out), and stats per player (moves always at the same
  speed, only perfect moves) could flag patterns later. Out of this ADR.

### 10. Rankings (later)

When rankings come, **only competitive games count**. Flags are losses; cancellations (lobby
timeout) don't count. Casual and vs-bot games never count.

## Not in this decision

- **Resigning.** No resign button in this first version, in either mode. A player who wants out
  of a competitive game lets the clock run out, which ends it within minutes; a casual game ends
  by expiry (ADR 0010) as today. The cost is that the opponent waits out that clock. To revisit
  after play tests and with rankings.
- **Rematch** in competitive games. A later "⏱ New challenge" button at the end of a game could
  post a fresh competitive invitation, reusing the normal flow (the opponent joins again), if
  play tests show players want it.
- Competitive games outside groups (inline, private chats), lag compensation, choosing between
  several time controls, clocks vs bot, and fair-play detection.

## Consequences

- New columns on `games` (time control, clocks, lobby, end reason) and a `lobby` status. A
  cancelled lobby is an `expired` game with `end_reason = 'cancelled'`. `end_reason` is set only
  for competitive games: casual games keep every path as today.
- `save_game` gains the clock arithmetic, inside the same transaction, so a move and its time are
  never saved apart. New SQL functions (`set_time_control`, `ready_game`, `flag_game`,
  `clock_tick`) are service role only like the others.
- The server gets a one-second `clock_tick()` call, a single cheap query on a partial index when
  no competitive game is open, that reports games flagged, lobbies cancelled and games shifted
  after an outage; the render and notice workers are reused. A one-row `clock_heartbeat` table
  remembers the last tick.
- The Mini App API gains `POST /:id/ready` and `/flag`; snapshots and broadcasts carry the
  clocks, and API responses carry the server time.
- Casual games are untouched: `time_control` is null and every new branch is skipped.
- Expiry (ADR 0010) still applies to competitive games in `waiting`; a competitive game in play
  can't idle for 7 days, since a clock always ends it first.
