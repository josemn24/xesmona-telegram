# xesmona-telegram: overview

## What it is

Monorepo (pnpm + Turborepo) for building **several Xesmona Telegram bots** that share game
engines, Mini Apps and common services. Each bot is a small app that combines the pieces it
needs. The first bot is a **games** bot: it starts with **Tic-tac-toe** played in the chat
itself (against a friend or against the bot), continues with **Four in a row** as the first Mini App, and then comes **Walls**, the
first game with a real engine of its own.

## Games

Per-game rules, bots and ideas live in [games/](games/README.md); this is the summary.

| Game                  | Where it's played         | What it's for                                                                                                                             |
| --------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Tic-tac-toe           | Chat: 3×3 inline keyboard | MVP, also playable vs bot. Validates the bot, persistence, move versioning and concurrency without a Mini App.                            |
| Four in a row         | Mini App                  | Trivial engine (7×6 with gravity): validates the full Mini App pipeline (`initData` → JWT → Realtime). First version of `GameEngine`.     |
| Walls                 | Mini App                  | Pawn race and wall placement. Non-trivial engine; settles `GameEngine`.                                                                   |
| Wall Race             | Mini App                  | Walls variant on a 9×11 board: both pawns start at the bottom and race to the top. Same engine, a second layout.                          |
| Rock, paper, scissors | Chat: inline keyboard     | First game with simultaneous, hidden moves (ADR 0014).                                                                                    |
| Dots and boxes        | Mini App                  | First game with extra turns (ADR 0015).                                                                                                   |
| Sink the Fleet        | Mini App                  | First game with hidden information in the Mini App: clients get per-seat views (ADR 0016).                                                |
| Cap Football          | Mini App                  | Physics and continuous moves, against a friend or the bot (ADR 0022), with formations and competitive mode (ADR 0023, 0024).              |
| Cap Sumo              | Mini App                  | Push the other player's caps off a shrinking platform. Against a friend or the bot, on the shared caps physics. No competitive mode yet.  |
| Cap Golf              | Mini App                  | A cap and a ball each: the first ball in the hole wins. Against a friend or the bot, on the shared caps physics. No competitive mode yet. |
| Chess                 | Mini App                  | Standard rules on `chess.js` (ADR 0026), against a friend or the bot, with resigning, draw offers and competitive mode.                   |
| Dice (planned)        | Mini App                  | Dice game with its own name and design (not "Barricade", a registered trademark). Not built yet: Phase 6.                                 |

**Walls** (own name and design; don't use "Quoridor", a registered trademark): 9×9 board; each
player moves their pawn to the opposite side or places two-square walls to slow down the
opponent. A wall can never cut off a player's last path to their goal (checked with a path
search on every placement). 2 players; 4 players have their own game, [Walls Four](games/walls-four.md).

## Play vs bot

All implemented games support a bot opponent in any chat, including
Saved Messages through inline mode. See
[ADR 0005](adr/0005-play-vs-bot.md).

- **Levels:** Easy (random moves), Normal (wins when it can, blocks your win, otherwise
  random), Hard (best possible play).
- **The bot is a player** of kind `bot` in the game, so vs-bot games go through the same
  validation, versioning and persistence as two-player games.
- **One edit per turn:** the human move and the bot's reply are saved together and the message
  is edited once.
- **No rankings:** vs-bot games don't count towards rankings.
- **Invitations:** the creator of an invitation can switch to "Play vs bot" if nobody joins.

Use generic or original game names: avoid trademarks such as "Connect Four", "Quoridor" or
"Barricade".

## Stack

| Layer     | Technology                                                                 |
| --------- | -------------------------------------------------------------------------- |
| Language  | Strict TypeScript, Node 24 LTS                                             |
| Bots      | grammY (webhook in production, long polling locally)                       |
| API       | Hono, in the same Node process as the bots                                 |
| Mini Apps | Vite + React (SPA), Tailwind, Motion + SVG for boards, `@tma.js/sdk-react` |
| Data      | Supabase Postgres, SQL migrations, Zod                                     |
| Realtime  | Supabase Realtime (private channels; events emitted from Postgres)         |
| Jobs      | Postgres tables + a worker in the server process (ADR 0010)                |
| Hosting   | Railway (one Node service + static Mini Apps) and Supabase Cloud (EU)      |
| Quality   | ESLint, Prettier, Vitest, Playwright (Phase 2), GitHub Actions             |

## Principles

1. **The server is the authority.** The client only shows optimistic state; every move is
   validated, versioned and persisted in a transaction.
2. **Pure engines.** A game's rules don't depend on React, grammY or Supabase.
3. **Verified identity.** In the Mini App, always validate the original `initData` with the
   token of the bot that opened it; never `initDataUnsafe`. In the chat, identity is the `from`
   of the callback query Telegram sends.
4. **Telegram in groups:** `web_app` buttons are not allowed in groups; use `url` buttons with
   a direct link (`https://t.me/<bot>/<app>?startapp=<param>`). Inline mode allows inviting from
   any chat.

## Flows

### Tic-tac-toe in the chat (MVP)

1. `@bot` in any chat (inline mode) or `/three` (alias `/play`) in a group.
2. The bot posts the invitation; a second player taps "Join".
3. The board is a 3×3 inline keyboard. Each button carries `ttt:<game>:<cell>:<version>` in
   `callback_data` (max 64 bytes).
4. The server checks that the player whose turn it is made the move and that the version
   matches, saves the move in a transaction and edits the message. Anyone not playing gets an
   alert.
5. When the game ends, the message shows the result and a rematch button. In inline mode,
   callbacks arrive with `inline_message_id` and the bot doesn't need to be in the chat.

Vs bot: the creator taps "Play vs bot" on the invitation, chooses a level, and the board
appears. After each move the server computes the bot's reply and saves both moves before editing
the message once.

### Mini App games (Four in a row, Walls)

1. `@bot` in any chat (inline mode) or the game's command (`/four`, `/walls`) in a group.
2. The bot posts the invitation with a direct link to the Mini App.
3. A second player joins; both open the Mini App, the backend validates their identity and
   grants them access to the game's private channel.
4. Every move is validated on the server and saved with its version; the Realtime event is
   emitted from the database.
5. When the game ends, the server edits the invitation with the result and a rematch button
   (queued and retried if Telegram rate-limits the chat, ADR 0010).

## Roadmap

0. **Technical tests:** inline keyboards and message edits in groups and in inline mode; direct
   link to the Mini App in groups. Outcome: ADRs. _Mostly done: in-chat games (ADR 0006),
   opening Mini Apps (ADR 0007) and rate limits (ADR 0008). Still open: G6, I4,
   Android._
1. **Tic-tac-toe in the chat, end to end:** `/play`, inline mode, moves persisted with
   versions, rematch, and play vs bot (3 levels). _Done (2026-11-15): two-player games,
   outsider and simultaneous taps confirmed with two accounts (ADR 0006)._
2. **Four in a row as a Mini App:** full pipeline (`initData` → JWT → private channel with RLS
   → Realtime), result posted in the group, and play vs bot (simple search). First version of
   `GameEngine`. _Built (2026-11-15, ADR 0009): `/four` and inline invitations, the Mini App
   board, live updates, vs bot at 3 levels. Played in Telegram with two accounts (inline
   invitation, live updates on iOS and macOS, one result edit, rematch) and vs the Normal
   bot. Still to try: Easy and Hard, a two-player `/four` in a group, Android._
3. **Reliability:** Telegram limits when editing messages, simultaneous taps, reconnection in
   the Mini App, abandoned and expired games, queues. Starts with the first deploy (Railway +
   Supabase Cloud, production only, [deploy.md](deploy.md)) so it's tested against real
   webhooks. _In progress: Docker/Railway setup, webhook timeout, render queue, game expiry
   ([ADR 0010](adr/0010-message-renders-and-expiry.md)) and Mini App reconnect (rejoin with
   backoff, refresh on resume) built. First deploy done (2026-12-03): webhook healthy, and
   tic-tac-toe and Four in a row played in a private chat against the Normal bot. Then both
   games played two-player through inline mode, in a private chat with a friend and in a
   group. Still to do in production: `/play` and `/four` in a group, the 429 check in a real
   group, the reconnect check on devices._
4. **Walls for 2 players:** wall placement, path validation, jumps. Settles `GameEngine`.
   Walls vs bot comes after the 2-player version works. _Designed (2026-12-03):
   [games/walls.md](games/walls.md) and [ADR 0012](adr/0012-second-mini-app-game.md); plan in
   [plans/phase-4-walls.md](plans/phase-4-walls.md). Released (2026-12-04): 2-player Walls in
   production, played in a group with two accounts on iOS. Still to try: the rest of the
   release checklist, Android and macOS. **4b, Wall Race**, a variant on a 9×11 board where both
   pawns start at the bottom and race to the top
   ([games/wall-race.md](games/wall-race.md), [ADR 0013](adr/0013-walls-board-layouts.md), plan in
   [plans/phase-4b-wall-race.md](plans/phase-4b-wall-race.md)): released (2026-12-04), merged
   to `main` with its migration pushed; still to do: the checklist in
   production (the commands menu is now published by the server). **4c, the bot** for both games
   ([plans/phase-4c-walls-bot.md](plans/phase-4c-walls-bot.md)): Easy, Normal and Hard for Walls
   and Wall Race, built (2026-12-04) and merged to `main`._
5. **Second bot or module (e.g. polls, or single-player puzzles in their own bot,
   [ADR 0011](adr/0011-separate-bot-for-single-player-games.md)):** the module SDK is
   extracted.
6. **Walls for 4 players, original dice game and rankings.** _[Walls Four](games/walls-four.md) is designed
   (2026-12-31), not built: [ADR 0027](adr/0027-four-player-games.md), plan in
   [plans/walls-four.md](plans/walls-four.md)._

**Outside the phases:** rock, paper, scissors in the chat (built 2026-12-04, in production),
the first game with simultaneous, hidden moves ([games/rock-paper-scissors.md](games/rock-paper-scissors.md),
[ADR 0014](adr/0014-simultaneous-hidden-moves.md)). Dots and boxes in the Mini App on 4×5 dots
(built 2026-12-05, in production), the first game with extra turns
([games/dots-and-boxes.md](games/dots-and-boxes.md), [ADR 0015](adr/0015-extra-turns.md)).
Sink the Fleet, a Battleship-style game in the Mini App (two players and vs bot, built
2026-12-05, in production), the first game with hidden information in
the Mini App ([games/sink-the-fleet.md](games/sink-the-fleet.md),
[ADR 0016](adr/0016-per-seat-views.md)). Turn notifications: a mention in the group when it's
a player's turn in a Mini App game and they aren't watching (designed 2026-12-07,
[ADR 0018](adr/0018-turn-notifications.md), plan in
[plans/turn-notifications.md](plans/turn-notifications.md)). Competitive mode: an optional
mode for two-player Mini App games started by command in a group, with a chess clock per
player (one preset per game), a 2-minute "Ready" lobby and a loss on time; casual games stay
the default (designed and built 2026-12-09, checked in Telegram with the test bot, in production;
presets Dots and boxes and Sink the Fleet 2+2, Four in a row, Walls and Wall Race 3+2, Cap
Football 3+2, Chess 5+3, Five in a row 3+2,
[ADR 0019](adr/0019-competitive-mode.md), plan in
[plans/competitive-mode.md](plans/competitive-mode.md)). Admin metrics: a private Mini App,
opened with `/admin` from the games bot and limited to the Telegram ids in
`BOT_GAMES_ADMIN_IDS` (only the owner for now), that shows aggregate metrics from the database:
active players and groups, games per game, `@bot` vs commands, unanswered invitations and
abandoned games (designed and built 2026-12-10, merged to `main`,
[ADR 0020](adr/0020-admin-metrics-mini-app.md), plan in
[plans/admin-metrics.md](plans/admin-metrics.md)). Friends' tournament: a one-off for one group
of 12 friends, a 6-round league with one table and single-game knockouts for the top 8,
competitive by default, followed on a public, read-only site (`apps/tournament`) whose data is a
file edited by hand, with nothing in the bot (designed 2026-12-10; site merged to
`main`, served by the server at `/apps/tournament/`; 12 players, drawn 2026-12-27, under way
since that day,
[ADR 0021](adr/0021-friends-tournament-site.md), plan in
[plans/friends-tournament.md](plans/friends-tournament.md)).

[Cap Football](games/cap-football.md) is in production: casual matches against a person or the
bot at three levels, formations ([ADR 0023](adr/0023-cap-football-formations.md)) and
competitive mode ([ADR 0024](adr/0024-cap-football-competitive-mode.md)). It uses
the same physics on the server and in the Mini App ([ADR 0022](adr/0022-deterministic-physics.md)).
[Validation](spikes/cap-football-results.md) includes balance checks and tracks testing on
iPhone and Mac.

[Cap Sumo](games/cap-sumo.md), the second caps game, is in production (2026-12-29): casual
matches between two people or against the bot, on the physics and the slingshot it shares with Cap Football
([plan](plans/cap-sumo.md)).

[Cap Golf](games/cap-golf.md), the third, is in production (2026-12-30), for two people or against the bot with `/golf`: a cap and a ball each, and the
first ball in the hole wins. What is left to check with people is in its [plan](plans/cap-golf.md).

[Chess](games/chess.md) is built and merged to `main` (2026-12-30): `/chess`, for two people or against the bot at three
levels, with resigning, draw offers and competitive mode (5+3). The checks still without a recorded result are in its
[plan](plans/chess.md).

[Five in a row](games/five-in-a-row.md) is built but not released (2026-12-30): `/five`, on an 11×11
board, for two people or against the bot at three levels, with competitive mode (3+2). Trying it in Telegram and on phones is
left ([plan](plans/five-in-a-row.md)).
