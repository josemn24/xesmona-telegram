# ADR 0018: Turn notifications in groups

- Status: accepted (2026-12-07)
- Builds on: ADR 0007 (opening Mini Apps), ADR 0008 (rate limits), ADR 0009 (Mini App sessions
  and Realtime), ADR 0010 (render queue and worker), ADR 0016 (per-seat views)

## Context

Games are asynchronous: a player can answer a move minutes or days later, and that flexibility
stays. But a game that drags loses its pull: nobody tells the player that it's their turn.
Telegram doesn't notify anyone when a message is edited, and a Mini App can't send push
notifications, so today a player only finds out by opening the chat and looking. Games that both
players would have finished live turn into games that wait for days and often expire.

We want to nudge players back into the game while it's hot, without spamming the chat or the
players who are already playing live. Chess-style clocks were considered and set aside: they
break the asynchronous play we want to keep, there are no rankings yet to make a loss on time
matter, and an in-chat countdown is impossible under Telegram's edit limits (ADR 0008).

## Decision

### Scope

1. **Mini App games only,** two-player (`mode = 'pvp'`), while the game is `playing`. In-chat
   games (tic-tac-toe, rock paper scissors) and vs-bot games never get notices: the bot replies
   in the same save as the human (ADR 0005).
2. **Groups only:** games whose message is a chat message in a group (`chat_id < 0`). Private
   chats are left out on purpose. Inline games are left out because they can't be reached: they
   have only an `inline_message_id`, the bot doesn't know which chat they are in and may not be
   a member of it, so it can't post there. A game started with `/four`, `/walls`… in a group is
   in scope; the same game started through `@bot` inline is not.

### When a notice is due

3. **Who is awaited comes from the engine.** A new optional, pure engine function
   `awaiting(state): Seat[]` returns the seats the game is waiting on. Without it the default is
   `[state.turn]` while the game has no outcome. Sink the Fleet defines it for its setup phase,
   where both seats may still have to place their fleet and `turn` only names one of them
   (`fleets[seat] === null`). Extra turns (Dots and boxes, ADR 0015) need nothing special: the
   player who closed a box is still awaited and is present, so nobody is notified.
4. **Scheduled on every change, decided at send time.** A trigger on `games` schedules a notice
   whenever `version` changes on an in-scope game, in the same transaction as the change, so no
   code path can forget it. This covers every move, from either seat, and the **start of the
   game**: when the second player joins, the creator may have left the chat long ago, and that
   is the notice that matters most. The trigger knows nothing about games: it only records "this
   game changed at this version, look again in 60 s". Everything else is checked by the worker
   when the delay is over.
5. **The delay is 60 s** after the change (a constant, easy to tune). At that moment the worker
   sends a notice to an awaited human seat only if all of these hold:
   - the game's `version` is still the one scheduled: if anyone moved since, the notice is
     dropped, and the newer change has its own schedule;
   - the game is still `playing`;
   - the seat is still awaited (`awaiting(state)`);
   - the player is **not watching** the game (below);
   - the player hasn't been notified **in this game in the last 5 minutes**. If they have, the
     notice is moved to when the 5 minutes end, and the same checks run again then: it's
     delayed, not dropped, so a turn never goes without a notice because of the cooldown;
   - the player is still a member of the group (`getChatMember`; left or kicked: skip).

   A seat gets at most one notice per change. A player who never comes back gets one notice
   for that turn: no second reminder, not even before the game expires (7 days, ADR 0010).
   Revisit if games still expire unanswered.

### Presence

6. **Heartbeat to the API, not Realtime presence.** While a game screen is visible, the Mini App
   calls `POST /api/games/presence/:id` every 20 s (authenticated with `initData` like every
   other call, ADR 0009), and once when it becomes visible again. An accepted move also counts
   as a heartbeat. The server stores `seen_at` per game and player.
   - A player is **watching** if their `seen_at` is less than 40 s old (two missed beats).
   - Going hidden may send a last call that clears `seen_at`, but nothing relies on it: iOS may
     freeze the page before it runs, and the age of the last beat decides.
   - Realtime presence was rejected: the server would have to join every game's channel to read
     it, and clients would need an insert policy on `realtime.messages`, which today has none
     on purpose (ADR 0009).
   - Presence is checked when the notice is due, not when it's scheduled, so a player who was
     watching at the move and left during the delay is still notified.

### One live notice per game

7. **The notice** is a new message in the game's chat, in the game's forum topic
   (`message_thread_id`), sent as a reply to the game's message (`reply_parameters` with
   `allow_sending_without_reply`), with an **Open game** `url` button to the direct link
   (`startapp=<game id>`, ADR 0007). Texts are in English, for example:
   - "@ana, it's your turn in Walls."
   - "@ana, Bruno joined: it's your turn in Four in a row." (start of the game)
   - "@ana, place your fleet in Sink the Fleet." (setup phase)

   When both seats are awaited (Sink the Fleet setup), one message mentions both.

8. **A real mention:** `@username` when the player has one, otherwise a `text_mention`
   (`tg://user?id=…`) with their first name, from `telegram_users`. Names are escaped.
9. **At most one live notice per game.** Its `message_id` is stored. It is deleted:
   - when a new notice for the same game is sent (the old one goes first);
   - when the notified seat is no longer awaited (they moved), as soon as the change happens,
     not after the delay;
   - when the game finishes or expires.

   A failed delete (older than 48 h, already deleted by someone) is ignored.

### Delivery

10. **State in the database,** like the render queue (ADR 0010). A `game_notices` table with
    one row per game holds the scheduled version and change time, the due time used as a
    lease, the attempts, the live notice (`message_id` and seats), and the last notice time per
    seat. The worker that drains `message_renders` also claims due notices
    (`for update skip locked`, leased), so restarts lose nothing and two instances are safe.
11. **Rate limits:** notices respect the same per-chat cooldown as renders (`chat:<chat_id>`,
    ADR 0010) and go after renders, which show the game itself. On a 429 the notice waits for
    `retry_after` and is tried again at most twice; every try re-runs the checks in point 5.
    On 400 or 403 (bot removed, can't write) the notice is dropped.
12. **Nudge towards commands.** Since inline games can't get notices (point 2), the bot
    steers players in groups towards the game commands wherever it can:
    - `/start` adds a line: "In a group, start a game with its command (/walls, /four…) and
      I'll tell players when it's their turn."
    - Inline results know where they're asked from (`inline_query.chat_type`). From a `group`
      or `supergroup`, a Mini App game's challenge result says so in its description, for
      example "Tip: send /walls in this group to get turn reminders", and the invitation it
      posts ends with the same tip. From other chats nothing changes.
    - The Mini App's home screen (opened without a game) mentions the reminders next to its
      advice to send a command in a group.
13. **Privileges:** the new tables have RLS and no policies, and the new functions are
    revoked from `public`, `anon` and `authenticated`, in a hand-written migration as for the
    render queue (CLAUDE.md).

## Consequences

- Players who are already playing live see and hear nothing new: the delay and the presence
  check keep notices for players who left.
- Each in-scope move may cost one extra message and one delete in the group, within the ~20
  messages per minute per group (ADR 0008). Two players moving every minute hit the 5-minute
  cooldown, so a busy game adds at most about one notice per player every 5 minutes.
- Inline games (`@bot` from a group) still go without notices; the tips in point 12 are the
  only answer for now. Reaching them would need a
  private message from the bot, which needs the user's permission (`allows_write_to_pm`,
  `requestWriteAccess`); that is left for later, together with private chats.
- The heartbeat adds one small authenticated request every 20 s per open game screen, and a
  `seen_at` row per game and player (deleted with the game).
- Engines may implement `awaiting`; the default covers every game except Sink the Fleet. A new
  game with a phase where `turn` doesn't name the awaited seats must define it.
- Not in this decision: a per-user opt-out (`/notifications off`), quiet hours (we don't know
  the user's time zone), notices in private chats and inline games, and turn timers.
