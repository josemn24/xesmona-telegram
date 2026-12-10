# Plan: admin metrics panel

How to build the private metrics panel decided in
[ADR 0020](../adr/0020-admin-metrics-mini-app.md): a Mini App, opened with `/admin` from the
games bot, that shows a few aggregate metrics to the admins listed in `BOT_GAMES_ADMIN_IDS`.

Status: A–D built (2026-12-10) on `feature/admin-metrics`; E (the check in Telegram) is next. The
only admin for now is the project's owner.

Decided while building:

- The `AdminMetrics` type landed with A, since A's DB tests read it.
- `activeGroups` counts only games with a `chat_id`: `@bot` games don't say their chat. The panel
  says so in a footnote.
- The panel's dev mode: `?sample` shows sample metrics with no server, `?theme=light` switches
  the mocked theme, and `?devInitData=` calls the local server as a real user. The
  `@tma.js/sdk-react` mock needs a `signature` field in that initData, which `signInitData`
  doesn't add yet: add `signature` before computing the hash.

## Principles

- **Small PRs** (A, B, C…) into an integration branch, `feature/admin-metrics`, merged to `main`
  once, after the check in Telegram with the test bot.
- **Nothing reaches players.** Every new path is closed unless the user is an admin: the API
  answers 403 and `/admin` behaves as an unknown command.
- **Aggregates only.** No step returns names, usernames or user ids to the client.
- **Postgres does the counting;** the server checks access and passes the JSON through.

## Phases

```
A  Database: admin_metrics()                  (supabase)
B  Admin API: GET /api/games/admin/metrics    (bot-games, contracts)       needs A
C  The panel                                  (apps/miniapp-admin)         needs B's types
D  /admin command, serving and deploy         (bot-games, server, Docker)  needs C
E  Check in Telegram and release                                           needs D
```

### A. Database: `admin_metrics`

New file `supabase/schemas/80_admin_metrics.sql`, then `pnpm db:diff admin_metrics`, a
hand-written privileges migration, `pnpm db:reset` and `pnpm db:types`.

- `admin_metrics(p_days integer) returns jsonb`, `stable`, `security invoker`. It rejects
  `p_days` outside 1–366. The period is `[now() - p_days, now())` and the previous period is the
  same length just before it. Times are in UTC.
- The JSON it returns (field names are the API's, in camelCase):
  - `period`: `{ days, from, to }`.
  - `totals`, each as `{ current, previous }`:
    - `activePlayers`: distinct human `telegram_user_id` with a move in the period
      (`game_moves` joined with `game_players` on game and seat).
    - `activeGroups`: distinct `games.chat_id` < 0 with a move in the period.
    - `gamesStarted`: games created in the period with `mode` set.
    - `newUsers`: `telegram_users` created in the period.
  - `byGame`: per `game_type`, games started in the period, split into `pvp` and `vsBot`.
  - `origin`: games started in the period by `@bot` (`inline_message_id`), a command in a group
    (`chat_id` < 0) and a command in a private chat (`chat_id` > 0).
  - `botLevels`: vs-bot games started in the period per `bot_level`.
  - `invitations`: command invitations created in the period (`inline_message_id` is null):
    `total`, `joined` (`pvp`), `vsBot`, `unanswered` (`mode` null and `status = 'expired'`) and
    `waiting` (still open).
  - `completion`: games started in the period by status: `finished`, `expired`, `playing` (with
    `lobby` counted as playing).
  - `competitive`: games with `time_control` started in the period, by `end_reason`.
  - `languages`: `telegram_users` by `language_code` (null as `unknown`), all time.
  - `weeklyPlayers`: the last 12 ISO weeks, each `{ week, players }`, weeks without moves
    included with 0.
- **Privileges** (hand-written migration, as for the render queue): revoke `execute` from
  `public`, `anon` and `authenticated`; grant it to `service_role`.
- **Indexes:** none at first. The tables are small; if `explain analyze` shows a slow scan on
  `game_moves.created_at` or `games.created_at`, add an index in its own migration.
- **Tests** (`apps/bot-games/src/api/admin.db.test.ts`, against the local database): seed a few
  games of known origin, mode and status, with moves inside and outside the period, and check
  every field; the previous period; weeks with no moves; `p_days` 0 and 367 are rejected; `anon`
  can't execute the function.

**Done when:** the DB tests pass and `pnpm db:types` includes the function.

### B. Admin API

- `packages/contracts`: two optional fields in `botEnvSchema`, read with the bot's prefix like
  the others. `ADMIN_IDS` (`BOT_GAMES_ADMIN_IDS`) is parsed into a set of positive integers; a
  malformed list fails at start, like any other variable. `ADMIN_URL` (`BOT_GAMES_ADMIN_URL`) is
  the panel's https URL. Both documented in `.env.example`.
- `packages/games/src/api`: the `AdminMetrics` response type, shared by the server and the
  panel, like the games API types.
- `apps/bot-games/src/api/admin.ts`: `GET /admin/metrics?days=7|30|90`, mounted by `gamesApi`
  behind the existing `tmaAuth`. 403 `{ code: 'not_admin' }` when the user id isn't in the
  list (or the list is empty), 400 for any other `days`. It calls `admin_metrics` and returns
  its JSON. `Cache-Control: no-store`.
- **Tests:** no `initData` → 401; a valid one from a non-admin → 403; from an admin → 200 with
  the function's result (database stubbed); `days=8` → 400; no admin list → 403 for everyone.

**Done when:** `pnpm check` passes.

### C. The panel

New `apps/miniapp-admin`, copied from `miniapp-games`'s setup (Vite with `base: '/apps/admin/'`,
React, Tailwind, `@tma.js/sdk-react`, the same proxy to the server, port 5174).

- Sends the raw `initData` as `Authorization: tma <initData>`, as the games Mini App does.
- One screen:
  - A period selector: 7, 30 and 90 days.
  - Tiles: active players, active groups, games started and new users, each with the change
    from the previous period.
  - Bars: games started per game, split into against a person and against the bot.
  - A line: weekly active players over 12 weeks.
  - Shares: where games start; invitations answered, played vs bot and unanswered; games
    finished and abandoned.
  - Lists: bot levels, competitive endings and languages.
- Telegram's theme colours, so it reads well in light and dark mode. Charts in plain SVG or a
  small library, decided when building; no chart library if SVG is enough.
- States for loading, an error, 403 ("This panel is only for admins") and a period with no
  games.
- **Tests:** the formatting helpers (changes, percentages, empty data) with Vitest.

**Done when:** `pnpm check` passes and the panel renders with sample data in the browser.

### D. `/admin`, serving and deploy

- `apps/bot-games/src/index.ts`: `bot.chatType('private').command('admin', …)` registered before
  the private fallback. For an admin with `BOT_GAMES_ADMIN_URL` set, it answers with a
  `web_app` button that opens the panel. For anyone else, or without the URL, it calls `next()`,
  so the fallback answers as for any unknown command. Not added to the commands menu.
- `apps/server/src/index.ts`: `admin: '../../miniapp-admin/dist'` in the list of Mini Apps.
- `Dockerfile`: build `@xesmona/miniapp-admin` and copy its `dist`, like `miniapp-games`.
- `docs/deploy.md`: the two variables. The owner's numeric id is found once in production
  with `select id from telegram_users where username = '<username>'`, after they have used
  the bot at least once.
- **Tests:** `/admin` from an admin in private sends the button; from a non-admin, in a group or
  without the URL it gets the private fallback or nothing.

**Done when:** `pnpm check` passes and the Docker image serves `/apps/admin/`.

### E. Check in Telegram and release

With the test bot and a tunnel, as for the games Mini App:

- `/admin` from the owner opens the panel; from another account it gets the fallback.
- The numbers match the SQL queries run by hand on the same database.
- The panel on iOS, Android and Telegram Desktop, in light and dark mode.

Then merge to `main`, `supabase db push`, set `BOT_GAMES_ADMIN_IDS` and `BOT_GAMES_ADMIN_URL` in
Railway, and repeat the first check in production.

## Not in this plan

- Recording events the database doesn't have (inline invitations sent, `/start` and `/help`
  uses, the bot added to groups, each rematch round's winner): only when a decision needs one
  (ADR 0020).
- Per-user or per-group detail, exports and alerts.
- More admins: one more id in `BOT_GAMES_ADMIN_IDS`.
