# Deploying

One production environment (ADR 0002): a single Railway service running `apps/server` (API,
webhooks, workers and the Mini Apps' static files) and a Supabase Cloud project in the EU.
Local development stays on long polling with a test bot (see the README and `.env.example`).

## First-time setup

### 1. Supabase Cloud

1. Create a project in an EU region. Keep the database password in a password manager.
2. Link and apply the migrations from the repo root:

   ```bash
   supabase login
   supabase link --project-ref <project-ref>
   supabase db push
   ```

   `db push` never runs `seed.sql`. Data every environment needs (the `games` bot row) is in a
   hand-written migration.

   `supabase link` writes the cloud project's service versions to `supabase/.temp/`, and
   `pnpm db:start` then uses them. If it fails to pull one of those images (seen with CLI 2.84.2
   and `postgrest:v17.1`), move the matching file aside (`supabase/.temp/rest-version`) and start
   again.

3. From the dashboard (Project Settings → API keys / JWT), collect:
   - the project URL → `SUPABASE_URL`
   - a secret key (or the legacy `service_role` key) → `SUPABASE_SECRET_KEY`
   - the publishable key → `SUPABASE_PUBLISHABLE_KEY`
   - the **legacy JWT secret** → `SUPABASE_JWT_SECRET`

   **Check this first:** ADR 0009 signs Mini App players' Realtime tokens with the HS256 JWT
   secret. Projects created with asymmetric JWT signing keys must still have the legacy secret
   available and trusted by Realtime. If they don't, Mini App games can't connect; amend ADR 0009
   before going further.

### 2. Production bot

Use a different bot from the local test bot.

1. In @BotFather, `/newbot`, then `/setinline` and `/setinlinefeedback` (enabled). Leave privacy
   mode on. Don't use `/setcommands`: the server publishes the commands menu (private chats and
   groups) from the games list every time it starts, and would replace it.
2. After the first Railway deploy (you need its domain), `/newapp` with the URL
   `https://<railway-domain>/apps/games/`. The direct link it gives, `https://t.me/<bot>/<app>`, is
   `BOT_GAMES_MINIAPP_URL`.

### 3. Railway

1. Create a project from this GitHub repository. `railway.json` selects the `Dockerfile` build,
   the `/health` healthcheck and one replica.
2. Keep **one service**. Railway detects the monorepo and may propose one per package: keep
   `@xesmona/server` and delete the others (the server loads the bots and serves the Mini Apps).
   In its settings, before the first deploy:
   - Root Directory: the repository root.
   - Custom Build Command, Custom Start Command and Watch Paths: empty. The detected `pnpm`
     start command fails (``The executable `pnpm` could not be found``) because the final image
     runs `node` directly, and a watch path of `apps/server` would skip changes elsewhere.
   - Region: EU West, close to the database.
   - Serverless: off, because the server runs background workers.
3. Generate a public domain for the service.
4. Set the variables and apply the changes:

   | Variable                   | Value                                                         |
   | -------------------------- | ------------------------------------------------------------- |
   | `NODE_ENV`                 | `production`                                                  |
   | `BOT_MODE`                 | `webhook`                                                     |
   | `PUBLIC_URL`               | `https://<railway-domain>`                                    |
   | `SUPABASE_URL`             | from step 1                                                   |
   | `SUPABASE_SECRET_KEY`      | from step 1                                                   |
   | `SUPABASE_PUBLISHABLE_KEY` | from step 1                                                   |
   | `SUPABASE_JWT_SECRET`      | from step 1                                                   |
   | `BOT_GAMES_TOKEN`          | production bot token                                          |
   | `BOT_GAMES_WEBHOOK_SECRET` | random, 16–256 chars `[A-Za-z0-9_-]` (`openssl rand -hex 32`) |
   | `BOT_GAMES_MINIAPP_URL`    | direct link from step 2                                       |
   | `BOT_GAMES_ADMIN_IDS`      | admins' numeric Telegram ids, comma-separated (step 4)        |
   | `BOT_GAMES_ADMIN_URL`      | `https://<railway-domain>/apps/admin/`                        |
   | `BOT_GAMES_ANNOUNCED`      | optional: games shown in public, e.g. `rps,three` (step 6)    |

   Railway sets `PORT`. On start the server registers each bot's webhook at
   `PUBLIC_URL/webhook/<id>`.

### 4. Admin metrics panel

The panel (ADR 0020) opens with `/admin`, sent to the bot in a private chat. It answers only the
ids in `BOT_GAMES_ADMIN_IDS`; for anyone else `/admin` is an unknown command. Ids, not usernames.

1. From the admin's account, start a game with the production bot once (`/three` in a private
   chat, or `@bot` in any chat), so it has a row. `/start` and `/help` don't record anyone.
2. In the Supabase SQL editor, find the id:
   `select id from telegram_users where username = '<username>';`
3. Set `BOT_GAMES_ADMIN_IDS` to it (more admins: comma-separated) and `BOT_GAMES_ADMIN_URL` to
   `https://<railway-domain>/apps/admin/`, and apply the changes.
4. Send `/admin` to the bot in private: the answer has an "Open metrics" button. No BotFather
   `/newapp` is needed.

### 5. Friends' tournament site

The tournament page (ADR 0021) is served by the same service at
`https://<railway-domain>/apps/tournament/`: public to anyone with the link, marked `noindex`,
and with nothing to configure. Its data is the file `apps/tournament/src/data/tournament.ts`:
every result or date change is a commit to `main`, deployed like any other change (below).
`pnpm check` validates the data file first. How to edit it: `apps/tournament/README.md`.

### 6. Revealing games one at a time

`BOT_GAMES_ANNOUNCED` (ADR 0025) lists the commands of the games the bot shows in public: the
commands menu, `/start`, `/help`, the group welcome and `@bot`. The others still work for anyone
who sends their command, or types it exactly after `@bot`. Unset or empty shows every game.

1. In Railway, set it to the games revealed so far, e.g. `rps`, then `rps,three`, then
   `rps,three,four`. Commands: `three`, `four`, `walls`, `wallsrace`, `rps`, `boxes`, `fleet`,
   `caps`, `sumo`, `golf`, `chess`, `five`. An unknown one stops the new deploy at start; the previous one keeps running.
2. Apply the change: the service restarts and publishes the new commands menu.
3. Check the menu Telegram has (it may take a while to show in the apps; reopen the chat):

   ```bash
   curl -s "https://api.telegram.org/bot$BOT_GAMES_TOKEN/getMyCommands" \
     --data-urlencode 'scope={"type":"all_group_chats"}'
   ```

4. When every game is revealed, delete the variable.

## Deploying a change

1. If the change has a migration, run `supabase db push` **before** the code that needs it goes
   live. Migrations must stay compatible with the running code for the few minutes of a deploy.
2. Push to `main`. Railway builds the image, waits for `/health` and switches traffic.

## Checking it works

- `https://<railway-domain>/health` answers `{"ok":true,"mode":"webhook","bots":["games"]}`.
- Webhook status (no `last_error_message`, `pending_update_count` near 0):

  ```bash
  curl -s "https://api.telegram.org/bot$BOT_GAMES_TOKEN/getWebhookInfo"
  ```

- Railway logs: `[bot:games] webhook registered at …` on start; `[bot:games] update took over …`
  means a handler is too slow (the update was answered with 200 and not redelivered).

## Rotating secrets

- **Webhook secret:** change `BOT_GAMES_WEBHOOK_SECRET` in Railway. The redeploy registers the
  webhook with the new secret.
- **Bot token:** `/revoke` in @BotFather, then update `BOT_GAMES_TOKEN`. Open Mini Apps fail
  validation until reopened, because initData is signed with the token.
- **Supabase JWT secret:** rotating it invalidates every player's Realtime token. The Mini Apps
  fetch a new one on their next session refresh.
