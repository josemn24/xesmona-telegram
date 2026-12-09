# ADR 0019: Competitive mode with chess clocks

- Status: accepted (2026-12-09)
- Builds on: ADR 0005 (play vs bot), ADR 0007 (opening Mini Apps), ADR 0008 (rate limits),
  ADR 0009 (Mini App sessions and Realtime), ADR 0010 (render queue and expiry), ADR 0014
  (simultaneous moves), ADR 0015 (extra turns), ADR 0016 (per-seat views), ADR 0018 (turn
  notifications)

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
- **Not** in-chat games (tic-tac-toe, rock paper scissors): a clock needs a live display, and
  the chat can't show one (ADR 0008 forbids cosmetic edits).
- **Not** vs bot: the bot answers in the same save as the human (ADR 0005), so its clock never
  runs; a clock only for the human adds nothing a casual game lacks.
- Works in groups, private chats and inline games alike: the clock lives in the server and the
  Mini App, not in the chat.

### 2. Choosing the mode

- The casual mode is what every command and inline result does today, and stays the default.
- Competitive is chosen **when the invitation is created** and shown on it:
  "⏱ Competitive · 5+3". Once someone joins it can't change.
- **A button on the invitation.** Every Mini App invitation (command or inline) gets a
  "⏱ Competitive" button next to Join and Play vs bot. Only the creator may tap it, and only
  before anyone joins; it toggles the mode and edits the invitation ("⏱ Casual" switches back).
  No new commands or inline results: one flow for both modes. Other users get an alert.
- Choosing "Play vs bot" on a competitive invitation starts a casual vs-bot game (section 1).

### 3. Time control

- **Fischer clock:** each player has a base time and gains an increment after each of their
  moves. Written as `base+increment`, minutes and seconds: `5+3` is 5 minutes plus 3 seconds per
  move. The increment absorbs network and Telegram latency and keeps long endgames playable.
- **One fixed preset per game**, the same for every competitive game of that type, so results are
  comparable when rankings come. Values to tune with play tests:

  | Game           | Preset | Why                                             |
  | -------------- | ------ | ----------------------------------------------- |
  | Four in a row  | 2+2    | Short games (≤ 21 moves each)                   |
  | Dots and boxes | 3+2    | 31 lines, many forced moves; increment per line |
  | Walls          | 5+3    | Long games, wall placement needs thought        |
  | Wall Race      | 5+3    | As Walls                                        |
  | Sink the Fleet | 4+2    | Plus a setup limit (section 7)                  |

### 4. Lifecycle

```
waiting ──join──▶ lobby ──both ready──▶ playing (clocks run) ──▶ finished
   │                │                       │
   └─expire 24 h    └─lobby timeout (2 min)─▶ cancelled (no result)
                                            └─ flag / normal end ─▶ finished
```

1. **Invitation (`waiting`).** As today. Join makes it a two-player game; "Play vs bot" turns
   it into a casual vs-bot game (no clock).
2. **Lobby.** After the second player joins, **no clock runs**. Both must open the Mini App and
   tap **"Ready"**. The screen shows the opponent's presence (the ADR 0018 heartbeat) and a
   lobby countdown. The chat message says "Waiting for both players to be ready".
   - In a group, the joining player is usually present; the creator may not be. A turn notice
     (ADR 0018) mentions the player who isn't ready, right away instead of after 60 s.
   - **Lobby timeout: 2 minutes.** Competitive games are agreed to be played now, so the wait is
     short. If both aren't ready by then, the game is **cancelled**: no winner, no rating change,
     and the message says so and offers a new invitation.
3. **Start.** When the second "Ready" is saved, the server sets the start time **3 seconds
   ahead** (a countdown on both screens) and the clock of the seat to move starts then. This
   avoids losing seconds to the Realtime delay of the "both ready" broadcast.
4. **Playing.** Section 5.
5. **End.** Normal outcome (engine) or a flag (time runs out). The chat message is edited once
   with the result and the reason ("won on time").
6. **Rematch** keeps the same players and time control and goes back to the lobby: both tap
   "Ready" again (it's one tap when both are still in the Mini App).

### 5. The clock

**Only the server measures time.** The client never reports elapsed or remaining time; it can
only send moves, and the server timestamps them when they arrive (`now()` in the save's
transaction).

Stored per game (sketch):

| Column         | Meaning                                                       |
| -------------- | ------------------------------------------------------------- |
| `time_control` | `{ base_ms, increment_ms, setup_ms? }`; null for casual games |
| `clock_ms`     | Remaining time per seat at `clock_since`, `int[2]`            |
| `clock_since`  | When the running clocks last started; null while none runs    |
| `lobby_ready`  | Seats that tapped "Ready" in this round                       |
| `end_reason`   | `outcome`, `flag`, `cancelled`, `expired`                     |

**Which clocks run:** the seats the game is waiting on, `awaitingSeats(engine, state)` (ADR
0018). Usually one seat; both during Sink the Fleet's setup (section 7).

**On every accepted move** of seat _s_, inside the same transaction as `save_game`:

1. `elapsed = now() − clock_since`; `clock_ms[s] −= elapsed`.
2. If `clock_ms[s] ≤ 0`, the move is **refused** and the game ends: _s_ lost on time. The
   flag wins over a move that arrives late, whatever the move was.
3. Otherwise `clock_ms[s] += increment_ms` (per move, so an extra turn in Dots and boxes or a
   hit in Sink the Fleet earns an increment for each move).
4. `clock_since = now()`; the clocks of the new awaited seats run from here. If _s_ still has
   the turn (extra turn), its clock simply keeps running.

The time spent between the client tap and the server's `now()` (network, Mini App) is charged to
the mover. The increment is what pays for it. No lag compensation in this version: it would make
the client a source of timing, which we refuse.

**The flag.** Nobody has to move for a game to end on time:

- The client shows the clock reaching zero and calls `POST /api/games/<type>/:id/flag`. The
  server checks with its own clock and ends the game if time is really up (either player, or a
  spectator's Mini App, may call it; it's idempotent and only acts when it should).
- Backstop: the server's worker runs `flag_games()` every second and ends every game whose
  running clock is at zero, in case nobody has the Mini App open.
- A flag bumps `version`, so the Realtime trigger tells open Mini Apps and the render queue
  edits the chat message, as any end of game does (ADR 0010).

**Timeout is always a loss**, even when the other player could no longer win. None of the
current games has a "can't win any more" state that is cheap and certain to detect; chess would
revisit this (insufficient material).

**No pauses.** Hiding the Mini App, losing the connection or closing Telegram doesn't stop the
clock. That's the point of the mode, and the lobby makes it clear before anyone commits.

### 6. In the Mini App

- **Two clocks** above and below the board, the running one highlighted. The client counts down
  locally from the last snapshot: each snapshot and broadcast carries `clock_ms`,
  `clock_since` and the **server's `now`**, so the client corrects for its own clock skew.
- **Low time:** under 20 s the clock turns red; under 10 s it shows tenths and a haptic tick
  every second on the player's own clock only (ADR 0017: at most one haptic per update).
- **Optimistic moves stay**: the board updates at once; the clock switches when the server
  answers. A refused move (flag) shows the end of the game.
- On resume or reconnect, the snapshot fetch (ADR 0009) brings the clocks up to date.

### 7. Per-game rules

- **Walls, Wall Race, Four in a row:** no special case.
- **Dots and boxes:** extra turns (ADR 0015) keep the same clock running; one increment per
  line drawn.
- **Sink the Fleet:**
  - **Setup** has its own limit (`setup_ms`, proposed 60 s), shared by both players and not taken
    from their main time; the main clocks don't run in setup. A player who isn't ready when it
    runs out gets the random fleet the Mini App showed them; since that fleet lives only in the
    Mini App until "Ready", the server places a fresh one with the engine's `randomFleet`. The
    game doesn't end: losing a game for not touching the fleet would be harsh.
  - **Firing:** a hit shoots again, as Dots and boxes.

Engines don't change: the clock is not a game rule, it lives in the server and the database.
`awaitingSeats` is the only engine function the clock reads.

### 8. In the chat

- The invitation shows the time control. The message is edited at the lobby, at the start and
  at the end (ADR 0008: never per move, never a countdown).
- **Turn notices** (ADR 0018) are off during play in competitive games: the clock already
  presses, and a mention after 60 s is noise in a 5-minute game. They are used in the lobby
  (section 4).
- The end message says how the game ended: "Ada won on time".

### 9. Fair play

The mode makes cheating costly, not impossible:

- Time comes only from the server (section 5); the client can't stop or slow its clock.
- Hidden information is already server-side (ADR 0016); a modified Mini App can't see the
  opponent's fleet.
- Outside help (a solver, a friend) still works within the time, but costs time. With rankings,
  leaving counts as a loss (the clock runs out), and stats per player (moves always at the same speed,
  only perfect moves) could flag patterns later. Out of this ADR.

### 10. Rankings (later)

When rankings come, **only competitive games count**. Flags are losses;
cancellations (lobby timeout) don't count. Casual and vs-bot games never count.

## Not in this decision

- **Resigning.** No resign button in either mode for now. A player who wants out of a
  competitive game lets the clock run out, which ends it within minutes; a casual game ends by
  expiry (ADR 0010) as today. To revisit with rankings.
- Lag compensation, choosing between several time controls, clocks vs bot, and fair-play
  detection.

## Consequences

- New columns on `games` (time control, clocks, lobby, end reason), a `lobby` status (or a
  `playing` sub-state), `cancelled` as an outcome that isn't `expired`, and new SQL functions
  (`ready_game`, `flag_games`), all service-role only like the others.
- `save_game` gains the clock arithmetic, inside the same transaction, so a move and its time are
  never saved apart.
- The worker gets a one-second tick for flags; the existing render and notice workers are
  reused.
- The Mini App API gains `POST /:id/ready` and `/flag`; snapshots and broadcasts carry
  clocks and the server time.
- Casual games are untouched: `time_control` is null and every new branch is skipped.
- Expiry (ADR 0010) still applies to competitive games in `waiting`; a competitive game in play
  can't idle for 7 days, since a clock always ends it first.
