# Plan: Phase 4, Walls

How to get from today's code to Walls in Telegram: first the refactors that make a third game
cheap and safe, then Walls layer by layer. The game itself is in
[games/walls.md](../games/walls.md); the shared-code decisions are in
[ADR 0012](../adr/0012-second-mini-app-game.md).

Status: proposed (2026-12-03).

## Where the code stands

What makes Walls more than "copy Four in a row":

| Area                 | Today                                                                                                                                                                                                                                                                                                                     | Problem for a third game                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Invitation lifecycle | `tic-tac-toe/handlers.ts` (328 lines) and `four-in-a-row/handlers.ts` (293 lines) each implement command, join, vs bot, level, inline first tap and rematch. Same checks, same order, different prefixes and texts. Small drift already: a rematch tap on a running game says "stale" in one and "still on" in the other. | Walls would be a third copy of the trickiest code in the bot (versions, races, inline first taps). |
| Playing a turn       | "Apply the human move, add the bot reply, compute the result, save once" exists twice: the tic-tac-toe callback and `playMove` in `four-in-a-row/api.ts`.                                                                                                                                                                 | A third copy, with the vs-bot rule (ADR 0005) in three places.                                     |
| Mini App API         | `four-in-a-row/api.ts` only uses the engine interface but names Four in a row.                                                                                                                                                                                                                                            | Walls needs the same routes.                                                                       |
| Bot registration     | `index.ts` wires each game by hand: views map, inline results, register calls, `/start` text.                                                                                                                                                                                                                             | Every game touches four places in `index.ts`.                                                      |
| Tic-tac-toe store    | `tic-tac-toe/store.ts` wraps the shared store with its own types and its own `humanSeat`; Four in a row uses the shared store directly.                                                                                                                                                                                   | Two styles for the same thing.                                                                     |
| Mini App routing     | `App.tsx` sends every game id to the Four in a row screen.                                                                                                                                                                                                                                                                | The Mini App can't open any other game.                                                            |
| Mini App game state  | `useGame` (snapshot, Realtime, reconnect, optimistic moves, error texts) is generic in all but name: `play(column)`, the URL, the engine.                                                                                                                                                                                 | Would be copied, with the reconnect logic from Phase 3.                                            |
| Mini App screen      | `GameScreen` mixes the generic parts (players, status line, notices, offline note, end actions) with the board.                                                                                                                                                                                                           | Same copy problem.                                                                                 |
| Mini App tests       | None. Every other workspace has Vitest.                                                                                                                                                                                                                                                                                   | The refactor and the Walls drag geometry would be untested.                                        |
| Small duplicates     | Level names in `games/callback.ts` and `GameScreen.tsx`; `fromHex` in `games/callback.ts` and `App.tsx`; the UUID regex in `four-in-a-row/api.ts`.                                                                                                                                                                        | Minor; fixed in passing.                                                                           |
| Database             | `games.game_type` has a check listing the types.                                                                                                                                                                                                                                                                          | One migration per new game. Acceptable: it's one line and keeps bad data out.                      |
| Mini App bundle      | One 490 KB chunk (156 KB gzip).                                                                                                                                                                                                                                                                                           | Each game adds to the first load. Lazy loading each game's screen keeps it flat.                   |

What is already right and stays: the store and SQL functions (versioned saves, one transaction,
moves in `game_moves`), the render queue and expiry (ADR 0010), the Realtime trigger and policy,
`initData` auth and sessions. Walls needs no new tables, functions or Realtime changes.

## Principles for this plan

- **Refactor first, with no behaviour change, and prove it.** Each refactor PR keeps the
  existing tests' assertions as they are. Four in a row and tic-tac-toe are played again in
  Telegram (test bot) after the refactor and before Walls is wired in.
- **Extract from the two cases that exist.** Tic-tac-toe and Four in a row already share the
  invitation lifecycle and the turn logic: that's two real cases (principle 4), so they're
  extracted now. Walls is the first game written against the shared code, not the reason for it.
- **Nothing new in `packages/`.** Shared bot code stays in `apps/bot-games/src/games/`, shared
  Mini App code in `apps/miniapp-games/src/games/`. The module SDK is still Phase 5.
- **Small PRs into one integration branch, `feature/walls`.** Each step (B, C1, C2…) is its
  own branch and PR into `feature/walls`, which is merged to `main` once, when Phase 4a is done.
  Railway deploys on push to `main` ([deploy.md](../deploy.md)), so production keeps today's
  code until then. Checks in Telegram during the phase run against the **test bot** through a
  tunnel (as for the drag spike), with a local database. `main` is merged into
  `feature/walls` whenever it moves, so the final merge stays small.
- **Nothing half-built is reachable.** Walls only becomes visible to users (the `/walls`
  command and the inline entry) in the last PR of Phase 4a, so no feature flag is needed.

## Phases

```
A  Baseline and drag spike
B  Engine contract and shared helpers   (packages/games)
C  Bot: shared game core                (apps/bot-games)       needs B
D  Mini App: shared game shell          (apps/miniapp-games)   needs B; C for the lookup route
   → replay tic-tac-toe and Four in a row in Telegram (test bot)
E  Walls engine                         (packages/games)       needs B only: can run alongside C and D
F  Walls backend and database           (supabase, bot-games)  needs C, E
G  Walls Mini App and release           (miniapp-games)        needs D, F
   → merge feature/walls to main and deploy; Phase 4a done: 2-player Walls in production
H  Walls vs bot                         (packages/games)       needs G
   → Phase 4c done (Wall Race, Phase 4b, comes first: plans/phase-4b-wall-race.md)
```

### A. Baseline and drag spike

**Why first:** a refactor is only "no behaviour change" if there's a known-good baseline, and
drag and drop inside Telegram's webview is the one technical unknown in Walls.

- **Finish the open Phase 3 checks in production** for the current games: `/play` and `/four`
  in a group, the 429 check in a real group, the reconnect check on devices, Android. Record
  results in the roadmap. Anything found is fixed before B.
- **Spike: drag in the Mini App.** A throwaway screen behind the existing `start_param` dev
  path: drag a bar over a 9×9 grid with pointer events, snapping, an offset ghost and haptics.
  Try it on iOS, Android, macOS and Desktop. Questions to answer:
  - Do `setPointerCapture` and `pointercancel` behave in each webview?
  - Does a drag ever close or scroll the Mini App with vertical swipes disabled?
  - Is a 40 px ghost offset right for a thumb?
  - Results go to `docs/spikes/`, and `walls.md` is updated if the interaction changes. The
    spike code is not merged.
  - _Done (2026-12-04): [spikes/walls-drag-results.md](../spikes/walls-drag-results.md). All
    three answered yes on iOS, macOS and Telegram Desktop; the interaction stands. Android and
    Windows not tested (no device)._

**Done when:** the Phase 3 checklist is complete or its gaps are written down, and the spike
answers are recorded.

### B. Engine contract and shared helpers

`packages/games` only. One PR.

- `GameEngine.chooseMove` becomes optional (ADR 0012). Tic-tac-toe and Four in a row keep
  theirs.
- `BOT_LEVEL_NAMES` (Easy, Normal, Hard) moves to `engine.ts`; the bot's `LEVEL_NAMES` and the
  Mini App's copy use it.
- `gameIdToHex` / `gameIdFromHex` and the UUID pattern move to `api.ts` (types-only module today;
  these are tiny pure functions). The bot's `callback.ts` and the Mini App's `App.tsx` use them.
- `api.ts` gains `GameLookup` (snapshot plus `gameType`) for the route in C.

**Tests:** existing engine tests unchanged; small tests for the hex helpers.

_Done (2026-12-04): `chooseMove` is optional and the engines use `satisfies GameEngine`, so their
own `chooseMove` stays required. `BOT_LEVEL_NAMES`, `gameIdToHex`, `gameIdFromHex`, `isGameId`
and `isGameIdHex` are shared. `GameLookup` is an alias of `GameSnapshot<unknown>`, which already
carries `gameType`._

### C. Bot: shared game core

`apps/bot-games` only, no database changes. Three PRs in this order, each keeping
`handlers.db.test.ts`, `api.db.test.ts`, `render.db.test.ts` and `store.db.test.ts` passing
without changed assertions.

1. **Turn logic.** `games/turns.ts`: `playTurn(engine, game, seat, move, rng)` applies the move,
   adds the bot reply when `mode === 'vs_bot'` and the engine has `chooseMove`, computes the
   result and saves once. Returns the saved game or a typed error (`stale`, `not_playing`,
   `not_your_turn`, `invalid_move`). Used by the tic-tac-toe move callback and the Mini App API.
   The tic-tac-toe store wrapper (`tic-tac-toe/store.ts`) goes away; tic-tac-toe uses the shared
   store like Four in a row.

   _Done (2026-12-04): `games/turns.ts` has a pure `nextTurn` (refusal or the save to make,
   tested without a database) and `playTurn`, which saves it. The version check stays in the
   callers: in the chat an old version also queues a redraw, while a lost save race only
   answers "stale". Refusals carry the engine's reason, so tic-tac-toe keeps its toasts._

2. **Mini App API.** `games/miniapp-api.ts`: `miniAppGameApi(engine, views)` with `GET /:id` and
   `POST /:id/moves`, built on `playTurn`; mounted per game at `/api/games/<type>` so Four in a
   row's URLs don't change. Plus `GET /api/games/lookup/:id` for any game type, returning a
   `GameLookup`. `four-in-a-row/api.ts` is deleted.

   _Done (2026-12-04): `miniAppGameApi(db, api, engine, view)` and `gameLookupApi(db, types)` in
   `games/miniapp-api.ts`. `src/catalog.ts` holds the chat views (shared with the render
   worker) and `MINIAPP_GAMES`, the engines that get routes; the lookup only finds games of
   those types, so a tic-tac-toe id is 404._

3. **Invitation lifecycle and registry.** `games/invitations.ts`:
   `registerInvitations(bot, db, botId, game)` handles the command, join, vs bot, level picker,
   inline first tap and rematch for any game, from a description of the game:

   ```ts
   interface ChatGame<State> {
     engine: GameEngine<State, unknown, string>;
     command: string; // 'play', 'four', 'walls'
     prefix: string; // 'tt', 'c4', 'wl' (callback_data)
     texts: InvitationTexts; // invitation, level picker, expired, errors
     view(game: Game<State>): GameView; // the chat message for any status
     inlineResults(name: string, userId: number): InlineQueryResult[];
     needsMiniApp: boolean;
   }
   ```

   The "Play vs bot" button and level picker only appear when `engine.chooseMove` exists.
   Callback formats stay exactly as they are (`ttj:…`, `c4j:…`), so buttons on messages already
   in chats keep working. Tic-tac-toe keeps its own move callback (`ttt:…`), which only it has.
   `index.ts` becomes a list of `ChatGame`s: the views map, inline results, registrations and
   the `/start` text are built from it. Shared texts (`notPlayer`, `stale`, `gone`…) live once
   in `games/texts.ts`; the rematch-while-running answer is unified.

**Tests:** the existing db tests are the safety net. Add a test that callback data built for each
registered game stays under 64 bytes at the largest version, and a test for the lookup route.

_C3 done (2026-12-04): `games/invitations.ts` (`ChatGame`, keyboards, `chatView`,
`inlineResults`, `registerInvitations`) and `games/texts.ts`; each game keeps its started-game
message in `<game>/game.ts`, and tic-tac-toe its move callback. `src/catalog.ts` lists the
games (`CHAT_GAMES`) and `index.ts` is built from it. Three deliberate changes: a rematch tap
on a running game checks the version first, then answers "The game is still on." in both
games; stale taps on invitation buttons say "The game changed" (tic-tac-toe's move buttons keep
"The board changed"); tic-tac-toe's inline result ids are `tt-challenge` and `tt-vs-bot`._

### D. Mini App: shared game shell

`apps/miniapp-games` only. One or two PRs.

- **Test setup:** Vitest in the Mini App (`environment: 'node'` for pure modules), so
  `pnpm check` covers it. Pure logic (status line, colours, later the Walls geometry) lives in
  `.ts` modules that are tested without a DOM.
- `games/useGame.ts`: `useGame(engine, gameId)`, generic over state and move, with
  `play(move)`. Same reconnect and refresh behaviour as today (Realtime rejoin, visibility,
  `online`, Telegram `visibility_changed`).
- `games/GameShell.tsx`: players header, status line, notices, the offline note and the end
  actions, with the board as a child. The status text comes from a pure `statusText(snapshot,
outcome)` with tests.
- `App.tsx`: reads `startapp`, calls the lookup route, and renders the screen registered for
  `gameType`. Screens load with `React.lazy`, so each game is its own chunk. The `startapp`
  format doesn't change.
- `four-in-a-row/` keeps only `Board.tsx` and a thin `FourInARowScreen.tsx`.

_D done (2026-12-04): Vitest covers `games/errors.ts` and `games/status.ts` (`playerName`,
`isMyTurn`, `statusText`, `applyBroadcast`); `games/useGame.ts` and `games/GameShell.tsx` hold
what every screen shares. Two changes from the outline above: the hook is
`useGame(engine, snapshot)`, seeded with the lookup's snapshot so opening a game still makes two
GETs (the lookup, then the refresh when Realtime goes live); and `games/screens.ts` loads each
screen with a plain `import()` rather than `React.lazy`, so a chunk that fails to load shows the
same message as a failed lookup, with no error boundary. Texts and layout are unchanged._

**Then:** with B–D merged into `feature/walls`, replay tic-tac-toe and Four in a row in
Telegram with the test bot (two players inline and in a group, vs bot, rematch, reconnect).
This is the gate before any Walls code is wired in. Production replays them again after the
final merge.

### E. Walls engine

`packages/games/src/walls/`, exported as `@xesmona/games/walls`. Can start right after B and run
alongside C and D. Rules, coordinates, state and moves as in [walls.md](../games/walls.md).

- `paths.ts`: BFS distance to a goal row, `hasPath`, and the shortest path (for the bot later and
  for tests).
- `engine.ts`: `initialState`, `applyMove` with every error, `outcome`, `legalMoves`,
  `pawnTargets` (the Mini App highlights them), `canPlaceWall` (the Mini App's drag preview).
- `notation.ts`: `squareName`, `toNotation`.
- `index.ts`: the `GameEngine` object (`type: 'walls'`), with no `chooseMove`.
- Performance: the wall check runs one BFS per pawn; `legalMoves` up to ~130 checks. Measure it
  in a test with a crowded board; it should stay well under a millisecond per check.

**Tests:** every rule in walls.md, plus random playouts (thousands of random legal games from a
seeded `rng`): every game ends, `legalMoves` always agrees with `applyMove`, walls never overlap,
both pawns always have a path, wall counts never go negative.

_Done (2026-12-04): `@xesmona/games/walls` with `paths.ts` (blocked-direction mask per square,
BFS, `shortestPath`), `engine.ts` (`pawnTargets`, `wallError` / `canPlaceWall`, `legalMoves`,
`applyMove`), `notation.ts` and the `walls` engine object without `chooseMove`. Two changes from
the outline above: there is no turn pass, because a pawn can never be left without a move (proof
in walls.md, and asserted on every ply of the playouts); and the playouts are 300 seeded games
(half random legal moves, half shortest-path steps, so they end) with a full
`legalMoves`/`applyMove` comparison over all 81 squares and 128 walls on every ply of the first
40, since thousands of fully checked games took too long for `pnpm check`. A crowded board
(18 walls) measures about 0.6 ms for `legalMoves` plus 128 wall checks, a few µs per check._

### F. Walls backend and database

- **Database:** add `'walls'` to the `game_type` check in `supabase/schemas/10_games.sql`,
  `pnpm db:diff walls_game_type`, review the SQL, `pnpm db:reset`, `pnpm db:types`. Nothing
  else: state is JSONB, moves fit `game_moves.move`, seats are still 0 and 1, Realtime is
  untouched.
- **Bot:** `apps/bot-games/src/walls/` with texts (invitation, result with move count) and the
  `view` for the chat message. A `ChatGame` with `command: 'walls'`, `prefix: 'wl'`,
  `needsMiniApp: true`. Mount `miniAppGameApi(walls)` at `/api/games/walls`.
- **Not yet in the registry list**, so no command or inline entry reaches users. The API route is
  mounted but only reachable with a game id, and no Walls game can be created yet.
- **Tests:** db tests like `api.db.test.ts` for Walls: a pawn move, a wall, an illegal wall
  (`invalid_move`), a stale version (409), a win that queues exactly one render of the
  invitation.

_Done (2026-12-04): migration `walls_game_type` (only the `game_type` check changes; the
generated types don't). `apps/bot-games/src/walls/` has the prefix, texts and `wallsGame`.
`src/catalog.ts` now has `CHAT_GAMES` (offered in chats) and `UNRELEASED_GAMES` (Walls), joined
in `ALL_GAMES`, which feeds `MINIAPP_GAMES` and the render worker's views: the API serves
`/api/games/walls/*` and the lookup finds Walls games, while `/walls`, the inline entry and the
`/start` line wait for G, which moves Walls into `CHAT_GAMES`. Four in a row's started-game
keyboard and Mini App link became `miniAppGameKeyboard` and `miniAppGameLink` in
`games/invitations.ts`, shared with Walls. The result text has no move count ("🏁 Ana wins!"):
the chat view can't count a round's moves. Tests: Walls API db tests (pawn, wall, illegal and
malformed moves, stale version, outsider, a win that edits the message once, lookup), Walls
texts and buttons, `wl*` callback data under 64 bytes, and a guard that Walls isn't in
`CHAT_GAMES` yet._

### G. Walls Mini App and release

`apps/miniapp-games/src/walls/`. Interaction as in [walls.md](../games/walls.md), adjusted by the
spike in A.

- `geometry.ts` (pure, tested): board ↔ screen coordinates, the 180° turn for seat 1, snapping a
  pointer to the nearest anchor, clamping, the ghost offset.
- `Board.tsx`: SVG squares, grooves, walls, pawns, outlined pawn targets, last-move highlight;
  Motion for the pawn move and the wall drop.
- `WallTray.tsx` and `useWallDrag.ts`: the two pieces, pointer handling, the ghost (legal or
  not, from `canPlaceWall`), haptics, drop or cancel.
- `WallsScreen.tsx`: `GameShell` with walls-left bars in the player headers.
- Register the screen for `'walls'` in `App.tsx`.
- **Release PR** (into `feature/walls`): add Walls to the bot's game list (command, inline
  entry, `/start` text).
- **Check in Telegram with the test bot**, then **merge `feature/walls` to `main`** (the
  `game_type` migration from F reaches production with it), update BotFather's command list
  (`/setcommands`) with `/walls`, and check again in production. The checklist, with two
  accounts: inline in a private chat and in a group, `/walls` in
  a group, a full game to a win, an illegal wall attempt, a jump, rematch, reconnect after
  backgrounding, on iOS, Android and macOS.

**Done when:** that checklist passes in production. Phase 4a is done; update the roadmap, the
catalogue (Walls: implemented, 2 players) and ADR 0012 (accepted).

_Code done (2026-12-04), Telegram checks still to do: `apps/miniapp-games/src/walls/` has
`geometry.ts` and `placement.ts` (pure, tested), `useWallDrag.ts` (the spike's pointer handling),
`Board.tsx`, `WallTray.tsx` and `WallsScreen.tsx`, a chunk of its own (≈10 KB). `GameShell`
gained an optional `seatDetail` for the walls left. Pawn colours are light for seat 0 and dark
for seat 1, matching the chat's ⚪/⚫. The release commit moves Walls into `CHAT_GAMES` and drops
`UNRELEASED_GAMES`. Checked in the local browser (mouse, mocked Telegram, signed dev sessions):
pawn taps, a wall dragged and saved, a crossing wall refused with its notice, seat 1's turned
board, and no page scroll at 375×812 and 375×640. Not yet checked: the test bot in Telegram on
devices (the checklist above), the merge to `main`, BotFather `/setcommands`._

_Released (2026-12-04): `feature/walls` merged to `main`. The first games in production failed
with "Something went wrong" because the `game_type` migration hadn't been pushed (deploy step 1
in [deploy.md](../deploy.md) was skipped); after `supabase db push`, Walls was played in a group
with two accounts on iOS and works. Still to check from the checklist: the remaining items one
by one, Android and macOS._

### H. Walls vs bot (Phase 4c)

_Superseded by [plans/phase-4c-walls-bot.md](phase-4c-walls-bot.md), which covers Walls and
Wall Race together. Kept as first written._

- `packages/games/src/walls/ai.ts`: Easy, Normal and Hard as in [walls.md](../games/walls.md);
  `chooseMove` added to the engine object. That alone makes the bot show "Play vs bot" and the
  level picker for Walls (from C).
- **Tests:** each level always returns a legal move; Normal takes an immediate win and blocks an
  opponent one step from goal when it has walls; Hard beats Easy in most seeded games and stays
  within `HARD_BUDGET_MS` on a crowded board.
- The bot's reply runs inside the move request; check response times in production logs after
  release.
- **Check in Telegram:** a full game at each level.

## Changes by layer

| Layer                | B                 | C                                                        | D                                       | E                  | F                             | G                             | H       |
| -------------------- | ----------------- | -------------------------------------------------------- | --------------------------------------- | ------------------ | ----------------------------- | ----------------------------- | ------- |
| `packages/games`     | contract, helpers |                                                          |                                         | Walls engine       |                               |                               | `ai.ts` |
| `apps/bot-games`     | uses helpers      | `turns.ts`, `miniapp-api.ts`, `invitations.ts`, registry |                                         |                    | `walls/`, API mount           | registry entry                |         |
| `apps/miniapp-games` | uses helpers      |                                                          | Vitest, `useGame`, `GameShell`, routing |                    |                               | `walls/`, screen registration |         |
| `apps/server`        |                   |                                                          |                                         |                    |                               |                               |         |
| `supabase/`          |                   |                                                          |                                         |                    | `game_type` check + migration |                               |         |
| Telegram (BotFather) |                   |                                                          |                                         |                    |                               | `/setcommands`                |         |
| Docs                 | ADR 0012          | ADR 0012                                                 |                                         | walls.md if needed | deploy.md not affected        | roadmap, catalogue, ADR 0012  | roadmap |

`apps/server` needs no change: it mounts the bot's API and serves the Mini App as today. No new
environment variables.

## Risks

- **Refactoring the invitation lifecycle breaks live buttons.** Mitigation: callback formats
  don't change, the db tests stay as they are, and D ends with replaying both games in Telegram.
- **Drag and drop behaves differently per webview.** Mitigation: the spike in A, pointer events
  only, `touch-action: none`.
- **The path check is slow on a crowded board.** Unlikely (81 squares), measured in E.
- **Hard bot too slow in the request.** Time budget with iterative deepening; checked in H.
- **Scope creep.** The move list, live updates for spectators and 4 players are out of Phase 4
  (below).

## After Phase 4

- **Move list** above the board, as in the reference screenshots: the API returns the round's
  moves from `game_moves`; notation from `notation.ts`.
- **Live updates for spectators:** today only players receive Realtime broadcasts, so a
  spectator's board only changes on refresh. Needs a policy decision for group games.
- **4 players** (Phase 6): wider `Seat`, `seat` checks in the database, a 4-player invitation.
