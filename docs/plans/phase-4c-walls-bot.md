# Plan: Phase 4c, the bot for Walls and Wall Race

How to get from 2-player Walls and Wall Race in production to both games playable vs bot at
Easy, Normal and Hard. The levels are in [games/walls.md](../games/walls.md#bot); Wall Race uses
the same bot ([games/wall-race.md](../games/wall-race.md#bot)).

Status: code done (2026-12-04) on `feature/walls-bot`, check in Telegram and release pending.

## Why it is small

The vs-bot flow is already generic and switches on `engine.chooseMove` (ADR 0012): the
invitation's "Play vs bot" and level picker (`hasBot` in
[games/invitations.ts](../../apps/bot-games/src/games/invitations.ts)), the inline "vs the bot"
results, the bot's reply saved with the human move (`nextTurn` in
[games/turns.ts](../../apps/bot-games/src/games/turns.ts)), the chat texts ("Bot (Hard)", "The
bot wins! 🤖") and the Mini App's player bars. Adding `chooseMove` in `wallsVariant()` turns on all
of it for both games. No database change, no new UI.

## Principles

- **Same as Phases 4 and 4b:** an integration branch, `feature/walls-bot`; nothing reaches
  players before the merge to `main`; checks in Telegram with the test bot first.
- **One bot for every board.** `ai.ts` uses only the board and the rules, never Walls' sizes;
  every test runs on both boards.
- **Deterministic tests.** The random source is injected; Hard's tests use a fixed search depth,
  not the clock.

## Steps

### A. Bot core, Easy and Normal

`packages/games/src/walls/ai.ts`: `createAi(board, rules)` returns `chooseMove` and, for tests,
`searchMove`. The score, candidate walls and levels are described in
[walls.md](../games/walls.md#bot).

### B. Hard

Iterative-deepening negamax with alpha-beta in the same file; `HARD_BUDGET_MS` = 250 ms, depth 2
always finished. Measured locally: depth 4 in the budget on both boards, the slowest move
251–258 ms, and 5 of 6 (Walls) and 4 of 6 (Wall Race) games won against Normal. The immutable
rules are fast enough: no mutable board was needed.

**Tests** (`ai.test.ts`, both boards): legal moves in bot-vs-bot games for every pair of levels
and starting seat; a one-step win taken at every level; Normal and Hard wall an opponent one step
from its goal; Easy without walls only moves; Normal never places a wall that slows itself more
than the opponent; Hard (depth 2) wins at least 7 of 8 against Easy and 4 of 8 against Normal;
Hard on a crowded board stays within the budget (loose bound).

### C. Wire up

- `walls/index.ts`: `chooseMove: createAi(board, rules).chooseMove` in `wallsVariant()`, so
  `walls` and `wallRace` both have it; `HARD_BUDGET_MS` exported.
- Bot tests: invitations offer "Join" and "Play vs bot" for `wl` and `wr`, inline results include
  "Play Walls vs the bot" and "Play Wall Race vs the bot", a vs-bot turn saves both moves on both
  games, and the API db test plays a Walls move vs the Hard bot (two versions, two saved moves).

### D. Check and release

- **Check in Telegram with the test bot (tunnel):** "Play vs bot" on a `/walls` and a
  `/wallsrace` invitation and from inline mode; the level picker; a full game at each level in
  both games; a bot win and a human win in the chat message; rematch.
- **Release:** merge `feature/walls-bot` to `main` (Railway deploys). No migration and no new
  command, so no `db push` or BotFather change. Then check again in production and watch the
  response times of `/api/games/*/moves` for Hard games in the Railway logs.
- Update the catalogue's bot levels (drop "Phase 4c"), the roadmap and both game pages.

## Risks

- **Hard blocks the event loop** for up to the budget, in the process that also serves webhooks.
  If production logs show slow webhooks, lower `HARD_BUDGET_MS` first; moving the search to a
  worker would need an ADR.
- **Strength:** tune in the Telegram check. A change of behaviour is a change to walls.md too.
- **Last-move highlight:** vs bot, the Mini App highlights only the bot's reply (`state.last`),
  as in Four in a row. Accepted for now.
