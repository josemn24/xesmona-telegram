# Plan: turn notifications in groups

How to build the notices decided in [ADR 0018](../adr/0018-turn-notifications.md): a mention in
the group when it's a player's turn in a Mini App game and they aren't watching.

Status: A–D and F built on `feature/turn-notifications` (2026-12-07); `pnpm check` and the DB
tests pass. E checked in Telegram with the test bot (2026-12-09). Still to do: `supabase db push`,
then merge. Built slightly
apart from this plan: the notice texts live in `apps/bot-games/src/notices/texts.ts`, the job's
DB tests share `notices/notices.db.test.ts` with the scheduling ones (so their claims don't lease
each other's rows), and the 60 s delay is a constant inside the trigger function.

## Principles

- **Small PRs** (A, B, C…) into an integration branch, `feature/turn-notifications`, merged to
  `main` once, after the check in Telegram with the test bot.
- **Nothing reaches Telegram until D.** A to C add data and code paths that send nothing, so
  they can land without changing what players see.
- **The trigger knows no games.** Game rules stay in the engines; the database only records
  that a game changed.

## Phases

```
A  Engine: awaiting()                        (packages/games)
B  Database: game_notices, game_presence     (supabase)                  can run alongside A
C  Presence heartbeat                        (bot-games API, miniapp)    needs B
D  Notice worker                             (bot-games)                 needs A, B
F  Nudge towards commands                    (bot-games, miniapp)        independent
E  Check in Telegram and release                                         needs C, D, F
```

### A. Engine: `awaiting`

`packages/games/src/engine.ts` and `packages/games/src/fleet/`.

- Optional `awaiting?(state: State): Seat[]` on `GameEngine`, and a helper
  `awaitingSeats(engine, state)` that returns `engine.awaiting(state)` or, without it,
  `[state.turn]` while `outcome(state)` is null and `[]` after.
- Fleet: during setup, the seats whose fleet is `null`; then `[state.turn]` until the outcome.
- **Tests:** the default for a running and a finished game; fleet with no fleet placed (both
  seats), one placed (the other seat), both placed (the seat to shoot), finished (none). Dots
  and boxes after a closed box still awaits the same seat.

**Done when:** `pnpm --filter @xesmona/games test` passes.

### B. Database

New file `supabase/schemas/60_turn_notices.sql`, then `pnpm db:diff turn_notices`, a
hand-written privileges migration, `pnpm db:reset` and `pnpm db:types`.

- `game_presence (game_id, telegram_user_id, seen_at)`, primary key on both ids, cascade on
  game delete.
- `game_notices`, one row per game:
  - `version`, `changed_at`: the change the notice is about;
  - `not_before` (nullable): when the worker should look at it, also the lease; null when
    nothing is pending;
  - `attempts`;
  - `live_message_id`, `live_seats smallint[]`: the notice in the chat, if any;
  - `notified_at_0`, `notified_at_1`: the last notice per seat, for the 5-minute cooldown.
- Trigger `games_schedule_notice`, `after update on games`, when `version` changed and the game
  is in scope (`mode = 'pvp'`, `chat_id < 0`, `message_id is not null`): upsert the row with
  the new `version`, `changed_at = now()` and `not_before = now() + 60 s`. If the row has a
  live notice, `not_before = now()` instead, so the worker can delete it right away (ADR 0018,
  point 9) and then wait out the rest of the delay. A status change to `finished` or `expired`
  also brings `not_before` to now when there is a live notice.
- Functions, service role only:
  - `touch_presence(game, user)` and `clear_presence(game, user)`;
  - `claim_notices(limit, lease)`, like `claim_renders`;
  - `notice_sent(game, version, seats, message_id)`: stores the live notice and the per-seat
    times, clears `not_before`;
  - `notice_deleted(game, message_id)`, `reschedule_notice(game, at)` and
    `drop_notice(game)`.
- **DB tests** (next to `render.db.test.ts`): a move schedules at +60 s; a second move moves
  the version and the time; a move with a live notice is due now; vs-bot, inline and private
  games schedule nothing; claims are leased and skipped by a second claimer; privileges are
  revoked from `anon` and `authenticated`.

**Done when:** `pnpm check` and the DB tests pass, and the migration SQL has been reviewed.

### C. Presence heartbeat

- API (`apps/bot-games/src/games/miniapp-api.ts` or a small `presence` route next to
  `/lookup`): `POST /api/games/presence/:id` and `DELETE` for the same path. `initData` as
  usual; 403 if the caller doesn't play the game; 204 otherwise. An accepted move in
  `/:id/moves` also calls `touch_presence`.
- Mini App (`useGame`): while the screen is visible and the game is `playing`, beat every 20 s;
  beat at once on `visibilitychange` to visible and Telegram's `visibility_changed`; on hidden,
  a best-effort `DELETE` (`fetch` with `keepalive`). Spectators don't beat. Failures are
  ignored: presence is a hint.
- **Tests:** the API refuses non-players; the hook beats on an interval only while visible
  (fake timers).

### D. Notice worker

`apps/bot-games/src/notices/` (or next to `games/render.ts`), started with the render worker.

For each claimed row, in order:

1. Load the game and its players. If the game is out of scope or has no message, delete the
   live notice if any and drop the row.
2. **Live notice:** if the game isn't `playing`, or none of `live_seats` is still awaited,
   delete it (`deleteMessage`, errors ignored) and record that.
3. If the game isn't `playing`: drop the row. If `now < changed_at + 60 s`: reschedule to
   that time and stop.
4. Awaited human seats (`awaitingSeats`) that aren't watching (`seen_at` older than 40 s). For
   each one in its cooldown, compute when it ends; if every remaining seat is in its cooldown,
   reschedule to the earliest end and stop. No seats left: clear `not_before`.
5. `getChatMember` for each remaining seat; skip `left` and `kicked`.
6. Delete the previous live notice, send the new one (mention, thread, reply to the game's
   message, **Open game** button), then `notice_sent`.
7. Errors: 429 starts the chat's cooldown (shared with renders) and reschedules after
   `retry_after`, giving up after 3 attempts; 400/403 drops the row; anything else retries
   with the render queue's backoff.

While a chat is cooling down, its notices are rescheduled without calling Telegram, and renders
go first.

- Texts in `apps/bot-games/src/games/texts.ts`: turn, start of the game (the joiner's name),
  fleet setup, both seats.
- Mentions: `@username`, else a `text_mention` entity (or HTML `tg://user?id=` link) with the
  escaped first name.
- **Tests:** each check in point 5 of the ADR, with a fake Telegram API and a fixed clock:
  version changed, not playing, not awaited, watching, cooldown (delayed, then sent), left the
  group, both seats in fleet setup, deleting the previous notice, 429 and 403.

### F. Nudge towards commands

ADR 0018, point 12. Independent of the rest; texts in `apps/bot-games/src/games/texts.ts`.

- `/start` (`apps/bot-games/src/index.ts`): a line after the game list about starting games
  with their command in a group to get turn reminders.
- Inline results (`inlineResults` in `apps/bot-games/src/games/invitations.ts`): pass
  `inline_query.chat_type` down. For a Mini App game asked from a `group` or `supergroup`, the
  challenge result's description and the end of its invitation text carry the tip with the
  game's command. Other chat types and in-chat games keep today's texts.
- Mini App home screen (`App.tsx`): mention the reminders.
- **Tests:** inline results with and without a group `chat_type`; the `/start` text.

### E. Check in Telegram and release

With the test bot through the tunnel, two accounts, in a group with topics and in a basic one:

- [ ] Start of a game: the creator is away and gets the "joined" notice after about 60 s.
- [ ] Both players with the Mini App open: no notices at all during a whole game.
- [ ] One player closes the Mini App: notice after about 60 s, and the mention notifies them
      (also with the group muted).
- [ ] The notified player opens the game from the button and moves: the notice disappears.
- [ ] Fast back-and-forth with one player away: at most one notice every 5 minutes.
- [ ] Dots and boxes: closing a box doesn't notify anyone.
- [ ] Sink the Fleet setup: the player who hasn't placed is notified; both if neither has.
- [ ] End of the game: the live notice is deleted.
- [ ] A player without a username gets a working mention.
- [ ] Inline game and private chat: no notices.
- [ ] `@bot` in a group shows the tip in the result and the invitation; in a private chat it
      doesn't. `/start` shows the new line.
- [ ] iOS, macOS and, when there's a device, Android.

Then merge to `main`, deploy, and run the main items again in production.
