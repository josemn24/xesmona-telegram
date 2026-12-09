# Plan: competitive mode

How to build the competitive mode decided in [ADR 0019](../adr/0019-competitive-mode.md): an
optional mode for two-player Mini App games started by command in a group, with a Fischer clock
per player, a "Ready" lobby and a loss on time.

Status: planned (2026-12-09), revised after two reviews the same day: lobby entry only through
the Join, no presence in the lobby, Fleet's setup as its lobby (no setup job), skew measured on
HTTP only, one `clock_tick()`, per-seat clock columns, competitive games only in groups, no
rematch in competitive games, lobby notices outside ADR 0018's delay and cooldown, a render
when a setup lobby ends, and a setup lobby that ends only when both seats have moved (not as
soon as the game waits on one seat). Revised again before building A and B: the creator always
starts (an accepted bias), server outages are compensated, epoch milliseconds in the clock
snapshot, and the `XC` error class. A and B built (2026-12-09). Revised again while building C:
the server maps the clock from the columns (checked against `game_clock`), and a setup move
after its lobby's deadline raises `not_in_lobby` instead of being stale. C, D and E built
(2026-12-09); E checked in the browser preview against the local server, then
checked in Telegram with the test bot (2026-12-09). Still to do: the rest of F (presets, release).

## Principles

- **Small PRs** (A, B, C…) into an integration branch, `feature/competitive-mode`, merged to
  `main` once, after the check in Telegram with the test bot.
- **Nothing changes for players until D.** A to C add data, functions and routes that no casual
  game reaches: every new branch is behind `time_control is not null`, and only D's button sets
  it.
- **The database owns time.** Every clock calculation that decides a game uses Postgres
  `now()` inside the transaction that saves the change. TypeScript only decides the rules
  (which seat is awaited next) and shows the clock.
- **Engines don't change.** The clock reads `awaitingSeats`; no engine learns about time.

## Model

Columns on `games`:

| Column           | Type          | Meaning                                                      |
| ---------------- | ------------- | ------------------------------------------------------------ |
| `time_control`   | `jsonb`       | `{ base_ms, increment_ms }`; null: casual                    |
| `clock_ms_0`     | `integer`     | Seat 0's remaining time at `clock_since`                     |
| `clock_ms_1`     | `integer`     | Seat 1's remaining time at `clock_since`                     |
| `clock_seat`     | `smallint`    | The seat whose clock runs; null while none runs              |
| `clock_since`    | `timestamptz` | When `clock_seat`'s clock started (up to 3 s ahead)          |
| `lobby_ready`    | `smallint[]`  | Seats that tapped "Ready" in this round (a set, not indexed) |
| `lobby_deadline` | `timestamptz` | When the lobby is cancelled; null once the clock has started |
| `end_reason`     | `text`        | `outcome`, `flag`, `cancelled`, `expired`; competitive only  |

Per-seat columns follow `notified_at_0/1` in `60_turn_notices.sql` and avoid SQL's 1-based
arrays. Constraints: `time_control` only with `mode is distinct from 'vs_bot'`; `clock_seat`
only with `clock_since`; `end_reason` only with `time_control`; `cancelled` only with
`status = 'expired'`; `flag` only with `result = 'win'`.

**Two kinds of lobby**, one rule (ADR 0019, section 7):

- **Ready lobby:** `status = 'lobby'`, both seats tap "Ready". Moves are refused with the
  existing `not_playing`.
- **Setup lobby:** for a game whose initial state waits on both seats (Sink the Fleet),
  `status = 'playing'` with `lobby_deadline` set and no clock. A seat's first move in the round
  adds it to `lobby_ready`: it is that seat's "Ready". The lobby ends with the save after which
  both seats are in `lobby_ready` **and** the game waits on exactly one seat; that seat's clock
  starts then. Waiting on one seat alone is not the end: with one fleet placed, Fleet waits only
  on the seat still setting up.

Keeping the setup "Ready" in `lobby_ready` gives both lobbies one meaning for "ready", used the
same way by the clock, the notices and the Mini App, and needs no query on `game_moves`.

In both, "in the lobby" means `lobby_deadline is not null`, and `clock_tick()` cancels it at the
deadline.

## Phases

```
A  Shared clock model                         (packages/games)
B  Database: columns, lobby, clock, tick      (supabase)                 can run alongside A
C  Server: store, turns, API, tick timer      (bot-games)                needs A, B
D  Chat: toggle, texts, notices, no rematch   (bot-games)                needs C
E  Mini App: lobby, clocks, flag              (miniapp-games)            needs C; alongside D
F  Check in Telegram, tune presets, release                              needs D, E
```

### A. Shared clock model

New `packages/games/src/clock.ts`, exported as the subpath `@xesmona/games/clock` (not from
`engine.ts`, which it imports), and its API types in `api.ts`.

- `TimeControl { baseMs, incrementMs }` and `TIME_CONTROLS`, keyed by game type, with the ADR's
  presets: Four in a row 2+2, Dots and boxes 2+2, Walls and Wall Race 3+2, Sink the Fleet 2+2
  (tuned in F; first drafted as 2+2, 3+2, 5+3 and 4+2).
  `timeControlFor(type)` is undefined for games without a competitive mode (in-chat games).
- `formatTimeControl(tc)`: `"5+3"`, for the chat and the Mini App.
- `runningSeatAfter(engine, state)`: the single awaited seat (`awaitingSeats`), or null when
  the game awaits none or both. The server passes it to the database on each save. It knows
  nothing about lobbies: in Fleet's setup with one fleet placed it returns the seat still
  setting up, and the database ignores it until the lobby is over (B).
- `lobbyKind(engine)`: `'setup'` when `initialState` awaits both seats, else `'ready'`.
- `ClockSnapshot`: `timeControl`, `ms: [number, number]` (the base on an invitation),
  `runningSeat`, `since` (epoch ms), `lobby: { ready: Seat[]; deadline: number } | null`
  (epoch ms), `endReason`. Epoch milliseconds, not ISO: Postgres timestamps carry microseconds,
  which some WebViews parse badly, and the client only does arithmetic with them. Added as
  `clock: ClockSnapshot | null` to `GameSnapshot` and, as the same nested object built by the
  database (`game_clock`), to `GameBroadcast`; null for casual games. No server time in either.
- `GameSnapshot.status` gains `'lobby'`; `ApiErrorCode` gains `'not_started'`, `'flagged'`
  and `'not_in_lobby'`.
- Skew helpers, pure: `skewSample(serverNow, sentAt, receivedAt)` returns the offset and the
  round trip; `bestSkew(samples)` keeps the shortest round trip. `remainingMs(clock, seat,
clientNow, skewMs)`: never below 0; a clock that hasn't started shows its full value.
- **Tests:** presets for every Mini App engine and no in-chat one; `runningSeatAfter` for a
  normal turn, a Dots and boxes extra turn (same seat), Fleet setup with no fleet (null), with
  one fleet (the seat without one), Fleet firing, a finished game (null); `lobbyKind` for Fleet and Walls;
  `remainingMs` before the start, running, not running, at zero; `bestSkew`.

**Done when:** `pnpm --filter @xesmona/games test` passes.

### B. Database

Edit `supabase/schemas/10_games.sql` and `20_functions.sql`, new
`supabase/schemas/70_competitive.sql` for the clock functions, then
`pnpm db:diff competitive_mode`, a hand-written privileges migration, `pnpm db:reset` and
`pnpm db:types`.

- **Columns and constraints** from the model; `status` check gains `'lobby'`. Partial indexes
  on `clock_since where clock_seat is not null` and on `lobby_deadline where lobby_deadline is
not null`: both hold only open competitive games, so the tick costs nothing without them.
- **Errors** from the new paths use their own SQLSTATE class `XC` (`XC001` `not_started`,
  `XC002` `not_in_lobby`, `XC003` `no_rematch`, `XC004` `bad_call`), which the store maps by
  code, never by message text. Not the `P0` class: PostgREST answers `P0` codes other than
  `P0001` with HTTP 500, and unknown classes with 400.
- **Helpers**: `clock_left_ms(game, at)` (the running seat's time left), `game_clock(game)` (the
  `ClockSnapshot` as JSON, for the broadcast; C's store builds the same shape from the columns
  and a DB test keeps both equal), `flag_locked_game(game)` (ends a game the caller has locked
  on time).
- **Outages** (ADR section 5): a one-row `clock_heartbeat` keeps the last tick.
  `compensate_clock_gap()` reads it without a lock; past 5 s it locks the row, checks again,
  moves `clock_since` and `lobby_deadline` of every open competitive game forward by the gap
  minus 1 s, bumps their `version` and records the new tick. `save_game` (competitive only),
  `ready_game`, `flag_game` and `clock_tick` call it first. **Lock order: the heartbeat before
  any game**, so a compensation inside a move can't deadlock with another move.
- **`save_game`, `join_game` change signature**: `db diff` must drop the old signatures (two
  overloads make PostgREST's `rpc` ambiguous), and the privileges migration revokes them again:
  a recreated function gets Supabase's default grants back.
- **`set_time_control(game, expected_version, user, time_control)`**: on a `waiting` game with a
  group chat message (`chat_id < 0`), created by `user`: sets or clears `time_control` and bumps
  `version`. Null if stale, not waiting, not in a group or not the creator.
- **`join_game`** is the only way into a lobby (no rematch in competitive games, ADR section
  4). It gains `p_status`: the caller passes `'lobby'` (ready lobby) or `'playing'` (setup
  lobby) from `lobbyKind`. With `time_control` set it also sets `clock_ms_0/1` to the base,
  `lobby_ready` to empty and `lobby_deadline = now() + 2 min`. With `time_control` null it
  behaves exactly as today. The creator is always seat 0 and the joiner seat 1.
  - Inline games never get here with a clock: `create_game` makes them in `playing` and they
    can't have a `time_control` (ADR section 1). A check constraint on
    `inline_message_id is null or time_control is null` keeps it so.
- **`save_game` refuses a rematch** (a save with no moves that starts a new round) of a game
  with `time_control`: an old Rematch button or a crafted callback can't restart one.
- **`start_vs_bot`**: clears `time_control` (vs bot is always casual).
- **`ready_game(game, seat, running_seat)`**: in a ready lobby, adds the seat to `lobby_ready`
  and bumps `version`. When both are ready: `status = 'playing'`, `lobby_deadline = null`,
  `clock_seat = running_seat`, `clock_since = now() + 3 s`. Idempotent for a seat already
  ready. Raises `not_in_lobby` outside a ready lobby.
- **`save_game`** gains `p_mover smallint default null` and
  `p_running_seat smallint default null`. With `time_control` set:
  1. `now() < clock_since`: raise `not_started`.
  2. If the mover's clock runs: subtract `now() − clock_since` from it. At or below zero,
     **don't apply the move**: finish the game for the other seat with `end_reason = 'flag'`,
     that clock at 0, `clock_seat = null`, version bumped, and return it; the caller sees the
     flag. Otherwise add `increment_ms`.
  3. **In a setup lobby** (`lobby_deadline is not null`, no clock running), steps 1 and 2 don't
     apply: no clock has started, so a setup move is never refused with `not_started` nor
     flagged. A move after `lobby_deadline` raises `not_in_lobby` (`XC002`), not stale: a setup
     move may be simultaneous, and a stale one would be retried (ADR 0014). The game is about to
     be cancelled, and `clock_tick()` does it within a second. Before it, the move is saved, the
     mover is added to `lobby_ready`, and then:
     - if both seats are in `lobby_ready` and `p_running_seat` is not null, the lobby ends:
       `clock_seat = p_running_seat`, `clock_since = now() + 3 s`, `lobby_deadline = null`;
     - otherwise `clock_seat` stays null and `p_running_seat` is ignored. This is the case the
       first fleet hits: the game waits on one seat, but the lobby goes on.
  4. **Out of the lobby**, `clock_seat = p_running_seat` and `clock_since = now()`. A finished
     game stops the clock and sets `end_reason = 'outcome'`.
- **`flag_game(game)`**: ends one game on time if its clock is at zero by `now()`; returns the
  game or null. Locks with `for update skip locked`, so a concurrent move and flag can't both
  win: the loser sees a version change.
- **`clock_tick()`**: one call per second from the server, one round trip. Compensates an
  outage, records the tick, flags every game whose clock reached zero and cancels every lobby
  past `lobby_deadline` (`expired`, `end_reason = 'cancelled'`), both with `skip locked`.
  Returns the three counts (`flagged`, `cancelled`, `shifted`).
- **`expire_games`**: unchanged for casual games; sets `end_reason = 'expired'` only when
  `time_control` is set.
- **Broadcast** (`broadcast_game_change`): adds `clock`, built by `game_clock`. None of it is
  secret, so it goes for hidden-state games too. No server time.
- **Render at the end of a lobby** (`40_message_renders.sql`): the render trigger also fires
  when `lobby_deadline` goes from a value to null. A setup lobby (Sink the Fleet) stays
  `playing` when the game starts, so a status change alone would leave the message on "Waiting
  for both players to place their fleets" for the whole game.
- **Turn notices** (`60_turn_notices.sql`): the trigger today inserts the notice row only for
  `playing` games. For a competitive game it inserts or updates the row whenever the game is in
  a lobby (`lobby_deadline is not null`, either status), with `not_before = now()` and a new
  `is_lobby` flag. Once the clock has started, nothing new is scheduled, and a live notice is
  due now so the worker deletes it.
- All new functions are service role only, revoked from `anon` and `authenticated` in the
  hand-written migration.
- **DB tests** (`apps/bot-games/src/games/clock.db.test.ts`). Time moves by rewriting
  `clock_since` and `lobby_deadline` into the past with the service role, never by giving the
  functions a `now` argument: production code must have no way to pass its own time.
  - casual games: every function behaves exactly as before;
  - toggle: only the creator, only while waiting, only in a group; stale refused;
  - join → ready lobby, and → setup lobby for a setup game; vs bot clears the time control;
    an inline game can't get a time control;
  - one ready; both → playing with `clock_since` 3 s ahead; idempotent ready; `not_in_lobby`;
  - move during the countdown raises `not_started` with its code; a move subtracts the elapsed
    time and adds the increment; an extra turn keeps the same seat running; a late move flags
    instead of applying;
  - setup lobby: the first fleet adds its seat to `lobby_ready` and starts **no** clock, keeps
    `lobby_deadline` and queues no render, although `p_running_seat` names the other seat; the
    second fleet is never refused with `not_started` and ends the lobby, starting the turn
    seat's clock 3 s ahead; a setup move past the deadline is refused; `clock_tick` cancels the
    game with one fleet placed;
  - `flag_game` only acts at zero; concurrent move and flag: one wins;
  - `clock_tick` counts and cancels ready lobbies; a rematch save of a competitive game is
    refused;
  - the end of a setup lobby queues a render; the end of a ready lobby still does (status);
  - broadcast payload has the clock fields; notices: a row due now on entering either lobby,
    none in play;
  - outages: with the heartbeat 60 s old, the tick moves clocks and deadlines forward and
    flags nothing; a move after the gap is compensated first (stale once), then charged only
    the real time;
  - privileges revoked, also on the recreated `save_game` and `join_game`.

The tests set the heartbeat to now before each test, so no gap is compensated by accident, and
run without `pnpm dev` against the same database (its tick would act on the test games).

**Done when:** `pnpm check` and the DB tests pass, and the generated migration SQL has been
reviewed.

### C. Server: store, turns, API and tick

`apps/bot-games/src/games/` and `apps/bot-games/src/api/`.

- **Model and store** (`model.ts`, `store.ts`): `GameStatus` gains `'lobby'`; `Game` gains
  `clock: ClockSnapshot | null`, mapped from the new columns (`toClock`) in the shape of
  `game_clock`, so every query and function result has it without a second request; a DB test
  checks both agree in every state. New `setTimeControl`, `readyGame`, `flagGame`, `clockTick`;
  `joinGame` passes the status from `lobbyKind`. Refusals mapped by SQLSTATE to a
  `RefusedError` (`not_started`, `not_in_lobby`, `no_rematch`); `XC004` fails like any error.
- **Turns** (`turns.ts`): for a competitive game, `nextTurn` adds the mover and
  `runningSeatAfter` for the new state; casual saves stay as they were. A flagged save becomes
  `{ ok: false, error: 'flagged', game }`; `not_started` and `not_in_lobby` become their own
  errors. `retryStale` retries none of them.
- **Server time**: every Mini App API response carries a `Server-Time` header from the Node
  clock. The server and the database run on NTP-synced hosts; the skew that matters is the
  user's phone, which can be minutes off.
- **Routes**, same auth and 403 rules as moves:
  - `POST /api/games/<type>/:id/ready`: 409 `not_in_lobby` outside a ready lobby; returns the
    snapshot.
  - `POST /api/games/<type>/:id/flag`: any player or spectator; calls `flag_game`; returns the
    snapshot whether or not it flagged.
  - `POST /:id/moves`: 409 `not_started` during the countdown; 409 `not_in_lobby` for a setup
    move after its deadline; 409 `flagged` with the finished snapshot (`FlaggedResponse`), so
    the client shows the end at once.
- **Tick timer**, next to the render worker but separate from it, every 1 s: `clockTick()`.
  No Telegram calls, so a slow render can't delay a flag; status changes queue their renders
  through the existing trigger. Logs only non-zero counts.
- **Tests**: API routes with signed `initData` (ready, flag, moves during the countdown and
  after the flag, spectators, `Server-Time` present); the tick against the local database. The
  heartbeat is global, so a suite that simulates an outage would shift another suite's clocks:
  `apps/bot-games` runs its test files one at a time (`vitest.config.ts`).

**Done when:** `pnpm check` and the DB tests pass. Still nothing visible in Telegram.

### D. Chat: toggle, texts, notices and no rematch

`apps/bot-games/src/games/invitations.ts`, `callback.ts`, `texts.ts`, `messages.ts`,
`apps/bot-games/src/notices/`.

- **Toggle button**, only on invitations posted by a command in a group (`chat.type` is
  `group` or `supergroup`) for a game with a `timeControlFor`: "⏱ Competitive" when casual,
  "⏱ Casual" when competitive, on its own row under Join / Play vs bot. Callback
  `<prefix>c:<id>:<version>` → `setTimeControl`, then edit the invitation. Non-creators get an
  alert; stale taps the usual toast. Inline results and private chats keep today's keyboard.
- **Join**: passes the lobby kind; the message becomes the lobby message.
- **Texts** (`texts.ts`, English): invitation "⏱ Competitive · 5+3"; lobby "Waiting for both
  players to be ready · 2 min" (setup lobby: "…to place their fleets") with the Open game
  button; start as today plus the preset; end "Ada won on time"; cancelled "Not started: a
  player wasn't ready". The end and cancelled texts suggest the game's command to play again
  ("Start another with /walls").
- **No rematch**: `miniAppGameKeyboard` leaves out the Rematch button for a competitive game
  (finished or cancelled); the rematch callback answers a toast if a game has `time_control`.
  The Mini App's end text ("Tap Rematch in the chat to play again", `GameShell.tsx`) becomes
  the command hint for competitive games.
- **Lobby notices** (`notices/decide.ts`), a branch of their own before ADR 0018's rules:
  - a game in a lobby is not "over": today `decide()` drops every game that isn't `playing`,
    which would drop a ready lobby (`status = 'lobby'`) at once;
  - the only seat notified is **the creator (seat 0)**, while not in `lobby_ready` (in a setup
    lobby, while the creator hasn't made a move: the same column). The joiner has just tapped
    Join in the chat;
  - **no 60 s delay and no 5-minute cooldown**: both would bring the notice after a 2-minute
    lobby is over. At most one notice per lobby, which is the live notice;
  - no presence check: the creator can't have the game open yet (a waiting invitation has no
    Open game button);
  - the live notice is deleted when the creator is ready or the lobby ends (start, cancel);
  - text: "Ada, Ben joined your competitive game: open it and tap Ready within 2 min"
    (setup lobby: "…and place your fleet…"), with the Open game button.
  - Once the clock has started, no notice; ADR 0018's turn notices never run for a
    competitive game.
- **Tests**: keyboards for casual and competitive, group and private, creator and others; no
  Rematch on a finished or cancelled competitive game and the callback refused; texts; join into
  both lobby kinds; `decide()` for a ready lobby (creator not ready, ready, lobby over), a setup
  lobby (creator's fleet missing, placed, and the joiner's placed first: the notice stays),
  no delay or cooldown in the lobby, and play.

**Done when:** `pnpm check` passes and a competitive game can be created in a group, joined,
readied through the API and finished, with the chat message right at each step (render tests).

### E. Mini App: lobby, clocks and flag

`apps/miniapp-games/src/games/` (`useGame.ts`, `GameShell.tsx`, `feedback.ts`, `status.ts`),
`apps/miniapp-games/src/api.ts` and a new `games/clock/`.

- **Skew** (`api.ts`): every request records `sentAt`, `receivedAt` and the `Server-Time`
  header; the app keeps the sample with the shortest round trip (`bestSkew`). Broadcasts never
  change it.
- **`useGame`** keeps `clock` from snapshots and broadcasts; higher versions win, as today.
- **Ready lobby** inside `GameShell` when `status === 'lobby'`: both players with "Ready" or
  "Not ready yet", the preset, the lobby countdown and a big **Ready** button (disabled once
  tapped: "Waiting for Ben…"). No presence dots. Spectators see it read-only.
- **Setup lobby** (Fleet): the existing setup screen plus the lobby countdown and the opponent's
  state from `lobby.ready` ("Ben has placed their fleet"). Its "Ready" button is the only one.
  No clock is shown until the lobby ends, also after the first fleet.
- **Start countdown** 3‥2‥1 over the board while the clock's `since` is ahead; board disabled.
- **Clocks**: a `Clock` component per player (opponent above the board, you below), the
  running one highlighted, ticking with `requestAnimationFrame` only while visible. Under 20 s
  red; under 10 s tenths.
- **Flag**: when the running clock reaches zero on screen, call `/flag` once (and again on the
  next snapshot if the game is still playing). The answer or the broadcast ends the game.
- **Closing confirmation**: `enableClosingConfirmation` while a competitive game is in a lobby
  or playing; disabled when it ends or the screen unmounts.
- **Haptics** (`feedback.ts`, ADR 0017): a light tick each second under 10 s on your own clock,
  counted as that update's one haptic; the existing end-of-game haptic covers the flag.
- **Status line** (`status.ts`): "Your turn · 0:42", "Ada won on time", "Not started".
- Optimistic moves as today; a `flagged` answer replaces the board with the finished snapshot.
- **Tests**: skew sampling keeps the shortest round trip and ignores broadcasts; clock display
  with fake timers; lobby states (none, one, both ready) for both kinds; flag called once at
  zero; closing confirmation on and off; status texts.

**Done when:** `pnpm check` passes and a full game plays in the browser preview against the
local server with two `initData` users.

### F. Check in Telegram, tune and release

With the test bot through the tunnel and two accounts, in a group with topics and a basic one:

- [ ] Toggle: only the creator can switch; the invitation shows the preset; switching back
      works; "Play vs bot" from a competitive invitation gives a casual game with no clock.
- [ ] No toggle in inline results or in a private chat.
- [ ] Join → lobby: the message says so; the creator gets a notice at once, the joiner none;
      the notice disappears when the creator taps Ready.
- [ ] Lobby timeout: nobody taps Ready in 2 min → "Not started", no Rematch button.
- [ ] Both ready → 3 s countdown on both screens, then the right clock runs.
- [ ] Clocks match on both devices within a fraction of a second, also with a phone whose clock
      is set a few minutes off; reopening the Mini App shows the right time.
- [ ] Increment visible after each move; Dots and boxes extra turns keep the same clock.
- [ ] A player closes Telegram: their clock runs out with nobody on the game, and the message
      says "won on time".
- [ ] Closing the Mini App during a game asks for confirmation.
- [ ] A move sent in the last second, with bad network: either accepted or a clean flag.
- [ ] Restart the server in the middle of a game: after it's back, both clocks show the time they
      had when it went down, and nobody is flagged for the outage.
- [ ] Sink the Fleet: placing the fleet is the only "Ready"; after the first fleet no clock
      runs and the other player can still place theirs; the clock starts after both fleets,
      and the chat message then shows the game as started; a missing fleet at 2 min cancels the
      game, with no loss for anyone.
- [ ] A finished competitive game has no Rematch and suggests the command; casual games keep
      their Rematch.
- [ ] No turn notices during a competitive game; casual games unchanged.
- [ ] iOS, macOS and, when there's a device, Android.
- [x] **Tune the presets**: play each game a few times and adjust `TIME_CONTROLS` if games
      regularly end on time with a lot of play left, or never come close.

Then merge to `main`, `supabase db push`, deploy, and run the main items again in production.
Update the roadmap and the game pages (`docs/games/*.md`) with the competitive preset.

## Out of this plan

Resigning, rematch in competitive games ("⏱ New challenge"), competitive games outside
groups, rankings, several presets per game, lag
compensation and clocks vs bot (ADR 0019, "Not in this decision").
