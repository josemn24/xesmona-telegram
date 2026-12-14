# ADR 0020: Admin metrics in a private Mini App

- Status: accepted (2026-12-10); built and merged to `main`
- Builds on: ADR 0001 (monorepo), ADR 0003 (Vite for Mini Apps), ADR 0007 (opening Mini Apps),
  ADR 0009 (Mini App sessions)
- Plan: [plans/admin-metrics.md](../plans/admin-metrics.md)

## Context

To decide what to build next we need a few numbers: which games are played, how many people and
groups play each week, whether players use `@bot` or the commands, how many invitations nobody
answers and how many games are abandoned. Today the only way to get them is to write SQL in the
Supabase dashboard, which is slow and easy to get wrong.

The database already holds what's needed, and no row is ever deleted (expired games keep their
row):

- `games`: game type, where it was started (`inline_message_id` for `@bot`, `chat_id` < 0 for a
  command in a group, > 0 in a private chat), mode and bot level, status, rematches (`round`),
  competitive mode (`time_control`, `end_reason`) and dates.
- `game_players` and `game_moves`: who played and when they moved.
- `telegram_users`: `language_code`, first and last seen.

We want a simple, visual panel that only the project's owner can open, without logging into
Supabase.

## Decision

1. **A Mini App of its own,** `apps/miniapp-admin` (Vite, React, Tailwind and
   `@tma.js/sdk-react`, like `miniapp-games`), served by the same server at `/apps/admin/`. No
   new process, service or deploy.
2. **Opened from the games bot** with a `/admin` command that only works for admins and only in
   a private chat. It answers with a `web_app` button (allowed in private chats) pointing at
   the panel's URL, so the Mini App gets `initData` signed with the games bot's token. No
   BotFather `/newapp` is needed. For anyone else `/admin` behaves as an unknown command and the
   command is not in the commands menu.
3. **Access by Telegram user id.** `BOT_GAMES_ADMIN_IDS` holds a comma-separated list of numeric
   user ids. For now it has a single id, the owner's. Ids, not usernames: a username can change
   or be taken by someone else, and the id is what `initData` proves. The list is set only in the
   server's environment, never in git.
4. **The server is the authority** (CLAUDE.md). `GET /api/games/admin/metrics` validates
   `initData` with the existing `tmaAuth` middleware, then checks the user id against the list:
   401 without valid `initData`, 403 for anyone not in it. The client's `initDataUnsafe` is never
   used.
5. **Aggregates only.** The API returns counts and rates, never names, usernames or user ids.
6. **Metrics are computed in Postgres** by one function, `admin_metrics(p_days integer)`, that
   returns a single JSON document. It is revoked from `public`, `anon` and `authenticated` in a
   hand-written migration, so only the server's service role can call it. **No views in the
   `public` schema:** PostgREST would expose them, and a view ignores the RLS of the tables it
   reads by default.
7. **A first set of metrics,** for a period of 7, 30 or 90 days, compared with the previous
   period of the same length:
   - Active players and active groups (who moved in the period, from `game_moves`).
   - Games started, per game type.
   - Where games start: `@bot`, a command in a group, a command in a private chat.
   - Against a person or against the bot, and the bot level.
   - Invitations by command that nobody joined, and started games that expired unfinished.
   - Competitive games and how they ended.
   - Players' languages.
   - Weekly active players over the last 12 weeks.

   Weeks and days are counted in UTC.

## Consequences

- The panel works on a phone and on Telegram Desktop, with no new login to manage. Adding an
  admin is a change to one variable and a restart.
- The server builds and serves a second Mini App: the Dockerfile and the server's list of Mini
  Apps grow by one entry.
- Some numbers can't be measured with today's data, and the panel won't show them:
  - Inline invitations that nobody tapped: the game row is created on the first tap (ADR 0006).
    Counting sent invitations would need `chosen_inline_result`.
  - The winner of each round of a rematch: `result` and `winner_seat` only keep the last round.
  - Uses of `/start` and `/help`, and the bot being added to groups.

  We'll record new events only when a decision depends on one.

- `telegram_users` also counts people who only opened `@bot`. Active players are therefore
  counted from moves, not from that table.

## Alternatives considered

- **Metabase or Grafana connected to Supabase:** powerful, but another service to deploy and
  maintain and another database credential, for a handful of numbers.
- **A web page with its own login** (Telegram Login Widget or a password): more work for the
  same result, and another way in to protect.
- **A `/stats` command that answers in text:** the fastest option, but not visual. It stays an
  option if the panel is delayed.
- **The Supabase dashboard:** what we want to avoid.
