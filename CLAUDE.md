# xesmona-telegram

Monorepo of Xesmona Telegram bots and Mini Apps. Vision, stack and roadmap in
[docs/project-overview.md](docs/project-overview.md); games (implemented and planned) in
[docs/games/](docs/games/README.md); decisions in [docs/adr/](docs/adr/).

## Commands

- Node 24 (`.nvmrc`) and pnpm via corepack (`packageManager` in package.json).
- `pnpm dev`: server (Hono + bots in long polling, :3000) and Mini App (Vite, :5173/apps/games/).
- `pnpm check`: lint + typecheck + test + build (same as CI).
- `pnpm --filter <package> <script>`: a single workspace, e.g. `pnpm --filter @xesmona/telegram-auth test`.
- `pnpm db:start | db:reset | db:types`: local Supabase (requires Docker).
- `pnpm db:diff <name>`: generate a migration from `supabase/schemas/` (declarative schemas).
- `pnpm format`: Prettier.

## Structure

- `apps/server`: the only Node process. Hono API, `/webhook/<botId>` webhooks, each bot's
  Mini App API at `/api/<botId>`, bot registry (`src/bots.ts`), Mini App static files at
  `/apps/<name>/`.
- `apps/bot-<id>`: each bot's definition (`defineBot`); starts no processes.
- `apps/miniapp-<name>`: Vite + React + Tailwind + `@tma.js/sdk-react` SPA.
- `apps/video-capture`: records clips of the games and the tournament site for the tournament's
  video, locally: the real Mini App over a stand-in backend. Also the drag test and the games' Lab (`lab`).
  Not deployed.
- `apps/tournament-video`: edits that video in code, with Remotion, from the clips, the artwork in
  `docs/tournament/video/` and the voice. Not deployed.
- `packages/games`: pure game engines (`GameEngine`: tic-tac-toe, Four in a row, Five in a
  row, Walls and Wall Race, rock paper scissors, Dots and boxes, Sink the Fleet, Cap Football, Cap Sumo, Cap Golf, Chess) and the games API types, shared by
  the server and the Mini Apps. Games with hidden information define `viewFor`: clients get
  only views (ADR 0016). `src/discs` holds the physics any caps game can
  use (ADR 0022).
- `packages/contracts`: Zod env schemas, `BotDefinition` and shared contracts.
- `packages/telegram-auth`: `initData` validation (+ `./testing` with `signInitData`).
- `packages/config`: shared tsconfigs.
- `supabase/schemas/`: declarative schema, the source of truth for the database.
- `supabase/migrations/`: migrations generated from it; `supabase/seed.sql`: seed data.

## Rules

- The server is the authority: never trust the client or `initDataUnsafe`.
- Game engines are pure functions with no dependency on React, grammY or Supabase.
- In groups, the Mini App opens with `url` buttons + direct link, not `web_app` buttons.
- Bot variables use the `BOT_<ID>_` prefix; document any new variable in `.env.example`.
- Secrets only on the server and never in git.
- Database changes: edit `supabase/schemas/`, run `pnpm db:diff <name>`, review the SQL, then
  `pnpm db:reset` and `pnpm db:types`. Don't hand-edit generated migrations; what `db diff`
  can't express (e.g. function privileges) goes in a hand-written migration that says why.
- CI has no browser tests. Before merging a change to how a cap is pulled (`slingshot/`,
  `caps/Pitch.tsx`, `caps/aim.ts`, `cap-sumo/Platform.tsx`, `cap-golf/Course.tsx` or `cap-golf/aim.ts` in
  `apps/miniapp-games/src`), run the drag test in Chromium and
  WebKit ([how](apps/video-capture/README.md#the-drag-test)).
- Relative imports without extension; internal packages as `@xesmona/<name>`.
- Code, comments, logs and docs in English.
- User-facing texts in English for now; when i18n arrives, use Telegram's `language_code`.
  Exception: the tournament site (`apps/tournament`) is in Spanish, for its one group (ADR 0021).
