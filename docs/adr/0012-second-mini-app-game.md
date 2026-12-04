# ADR 0012: What Walls changes in the shared game code

- Status: accepted (2026-12-04; proposed 2026-12-03)
- Builds on: ADR 0005 (play vs bot), ADR 0007 (opening Mini Apps), ADR 0009 (Mini App sessions
  and Realtime)

## Context

Walls ([games/walls.md](../games/walls.md)) is the second Mini App game. Principle 4 says
abstractions wait for the second real case: Walls is that case for two things.

1. **`GameEngine`.** The overview says Walls settles the v1 contract. Walls has two kinds of move,
   a limited resource (walls left) and a win by reaching a row, and it ships without a bot at
   first.
2. **The Mini App game plumbing.** Everything between the chat and the board was written for
   Four in a row and names it:
   - `apps/bot-games/src/four-in-a-row/api.ts`: snapshot and move routes, and `playMove`, which
     only uses the engine interface.
   - `apps/bot-games/src/four-in-a-row/handlers.ts`: command, inline results, join, vs bot,
     levels and rematch, also only engine-driven apart from texts and keyboards.
   - `apps/miniapp-games/src/App.tsx`: every `startapp` game id opens the Four in a row screen;
     the Mini App can't tell which game an id is.
   - `apps/miniapp-games/src/four-in-a-row/useGame.ts`: snapshot, Realtime, optimistic moves and
     error texts, all generic except the engine and the URL.

Copying those files for Walls would mean two versions of the concurrency and reconnect logic
to keep in step.

## Decision

### `GameEngine` v2

- **Unchanged:** state with `turn`, `parseMove`, `encodeMove` as `Record<string, number>`
  (Walls encodes `{ to }`, `{ h }` or `{ v }`), `applyMove`, `outcome`, `legalMoves`.
  `Outcome.line` stays optional; Walls doesn't use it.
- **`chooseMove` becomes optional.** An engine without it has no bot: invitations don't offer
  "Play vs bot", and the server rejects `vs_bot` for that game type. Walls ships 2-player first
  (Phase 4a) and adds `chooseMove` in 4b.
- With this, the contract is considered settled for 2-player games. 4 players (Phase 6) will
  widen `Seat`; that is a separate decision.

### Shared game code in `apps/bot-games`

Tic-tac-toe and Four in a row already duplicate the invitation lifecycle and the turn logic, so
those are two real cases: they are extracted now, and Walls is the first game written against
them. The order and the checks are in [plans/phase-4-walls.md](../plans/phase-4-walls.md).

- `src/games/turns.ts`: `playTurn(engine, …)` applies a move, adds the bot reply vs bot, computes
  the result and saves once. Used by tic-tac-toe's move callback and the Mini App API.
- `src/games/miniapp-api.ts`: `miniAppGameApi(engine, …)` with `GET /:id` and `POST /:id/moves`,
  mounted once per game under the bot's API (`/api/games/<gameType>`, ADR 0004), so Four in a
  row's routes don't change.
- A generic `GET /api/games/lookup/:id` (any Mini App game type) returns the snapshot with its
  `gameType`, so the Mini App can pick the screen. Games played only in the chat are 404.
- `src/games/invitations.ts`: command, join, vs bot, level picker, inline first tap and rematch,
  for any game, from a `ChatGame` description (engine, command, callback prefix, texts, chat
  view, inline results). "Play vs bot" only appears when the engine has `chooseMove`. Callback
  formats don't change, so buttons already in chats keep working.
- `index.ts` builds the views map, inline results, registrations and `/start` text from the
  list of `ChatGame`s.
- The existing db tests must pass without changes to their assertions.

### Shared game code in `apps/miniapp-games`

- `App.tsx` loads the game by id from the lookup route and renders the screen registered for
  its `gameType`, lazily loaded. `startapp` keeps its format (32 hex chars, ADR 0007), so links
  already sent in chats keep working.
- `useGame(engine, gameId)` moves to `src/games/useGame.ts`, and the players header, status line,
  notices and end actions to `src/games/GameShell.tsx`. Each game keeps only its screen and
  board.
- The Mini App gets Vitest for its pure modules.

### Not in scope

- No new package: this stays inside `apps/bot-games` and `apps/miniapp-games` (one bot, one
  Mini App). The module SDK is still Phase 5, with the second bot.
- Tic-tac-toe keeps its own move callback; only it plays in the chat.

## Consequences

- A new game is an engine, a board (Mini App games), texts, a chat view and one entry in the
  bot's game list.
- Tic-tac-toe and Four in a row are refactored before Walls is wired in, and must still work end
  to end in Telegram after that step.
- One more request when the Mini App opens (the generic lookup). It replaces the first snapshot
  request, so the count stays the same.
