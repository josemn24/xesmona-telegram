# Plan: Phase 4b, Wall Race

How to get from 2-player Walls in production to Wall Race in Telegram. The game is in
[games/wall-race.md](../games/wall-race.md); the engine decision in
[ADR 0013](../adr/0013-walls-board-layouts.md).

Status: released (2026-12-04), production checklist pending. Built before the Walls bot, which becomes Phase 4c and covers both
games.

## Principles

- **Same as Phase 4** ([plans/phase-4-walls.md](phase-4-walls.md#principles-for-this-plan)):
  small PRs (A, B, C…) into an integration branch, `feature/wall-race`, merged to `main` once;
  checks in Telegram with the test bot through a tunnel before the merge; nothing half-built is
  reachable until the last PR.
- **Walls must not change.** The layout refactor keeps every Walls test's assertions as they
  are, and Walls is played again in Telegram before Wall Race is offered.
- **Data, not copies.** Wall Race adds a layout, a `ChatGame` and a screen entry. If a step
  seems to need a copy of Walls code, the shared code takes a parameter instead.

## Phases

```
0  Finish the Walls release checklist (Android, macOS, the rest)   production
A  Layout refactor, no behaviour change       (packages/games)
B  Wall Race engine                           (packages/games)          needs A
C  Mini App: layout-aware board               (miniapp-games)           needs A; can run alongside B
D  Backend and database                       (supabase, bot-games)     needs B
E  Wall Race screen and release               (miniapp-games, bot)      needs C, D
   → merge feature/wall-race to main and deploy; Phase 4b done
```

### 0. Walls release checklist

**Why first:** Wall Race reuses the Walls board and drag, so a device bug there would ship twice.
Run the remaining items of
[the Walls checklist](phase-4-walls.md#g-walls-mini-app-and-release) on iOS, Android and macOS
in production. Anything found is fixed on `main` before A.

### A. Layout refactor (no behaviour change)

`packages/games/src/walls/`.

- `paths.ts`: a `Layout` type (`columns`, `rows`, `starts`, `goalRows`) and the
  `WALLS` layout with today's values. `square`, `rowOf`, `columnOf`, anchors, `goalRow`,
  `blockedMask`, `step`, `neighbours` and the path search read sizes from it. Precompute what the
  hot path needs (square count, anchor columns) once per layout, not per call.
- `engine.ts`: `initialState`, `outcome`, `applyMove`, `legalMoves` and the jump and overlap
  helpers take the layout; `START` becomes a layout field; `WALLS_PER_PLAYER` stays
  a constant shared by both games.
- `notation.ts`: rows counted from the layout's height.
- `index.ts`: a factory `wallsEngine(type, layout)` builds the `GameEngine` (move schema ranges
  included); `walls = wallsEngine('walls', WALLS)`.
- Callers outside the package (the Mini App's `geometry.ts`, `placement.ts`, `WallsScreen.tsx`,
  the bot's Walls code) import `WALLS` values instead of the removed constants, with no change
  in what they do.

**Done when:** `pnpm check` passes with every existing Walls test unchanged, the 300 seeded
playouts included.

### B. Wall Race engine

- `WALL_RACE` layout: 9 × 11, starts 92 and 96 (`c1`, `g1`), goal row 0 for both.
- `wallRace = wallsEngine('wall-race', WALL_RACE)`, exported from `@xesmona/games/walls`. No
  `chooseMove` (ADR 0012): no "Play vs bot" until 4c.
- **Tests** as listed in [wall-race.md](../games/wall-race.md#engine): starts, the shared goal,
  the path check for both pawns to row 0, a wall that only blocks its owner, the two-row jump
  behind the leader, a win on the top row for each seat, `legalMoves` against `applyMove`, and
  seeded playouts on 9×11 (fewer games than Walls' 300 if the suite gets slow: the Walls playouts
  already take about 5 s).

### C. Mini App: layout-aware board

`apps/miniapp-games/src/walls/`.

- `geometry.ts`: board width and height from the layout (`columns * CELL`, `rows * CELL`);
  snapping and clamping to the layout's anchors. Tests for a 9×11 board next to the 9×9 ones.
- `Board.tsx`: takes the layout and a `turns` flag (Walls: seat 1 sees the board turned 180°;
  Wall Race: never). The goal markers come from the layout's goal rows: one finish line in the
  accent colour when both seats share it.
- `useWallDrag.ts`, `WallTray.tsx`, `placement.ts`: take the engine and layout instead of the
  Walls constants.
- The board is sized by the tighter of the width and the height left after the player bars and
  the tray, so a tall board never scrolls the page.

**Done when:** Walls looks and behaves as today (local browser, mocked Telegram, 375 × 812 and
375 × 640), and a test page or story renders an empty 9×11 board.

### D. Backend and database

- `supabase/schemas/10_games.sql`: add `'wall-race'` to the `game_type` check; `pnpm db:diff
wall_race_game_type`, review the SQL, `pnpm db:reset`, `pnpm db:types`.
- `apps/bot-games/src/wall-race/`: `game.ts` (`ChatGame` with `wallRace`, name "Wall Race",
  command `wallsrace`, prefix `wr`), `keyboard.ts`. Texts reuse Walls' `gameText` with the game's name
  and result line passed in, rather than a copy.
- Add Wall Race to `CHAT_GAMES` directly: nothing on `feature/wall-race` reaches production
  before the merge, so the unreleased list Walls used in its step F isn't needed.
- **Tests:** the db tests Walls has for its API (moves, malformed moves, stale version,
  outsider, a win that edits the message once, lookup), `wr*` callback data under 64 bytes.

_Code done (2026-12-04), steps A–D and E's screen: the layout refactor (Walls' tests unchanged),
the `WALL_RACE` engine, the layout-aware board, the `wall-race` game type, `/wallsrace` and the
`WallRaceScreen`. Checked in the local browser; see [wall-race.md](../games/wall-race.md#verified-and-pending).
Still to do: the release below._

### E. Wall Race screen and release

- `WallRaceScreen.tsx`: `GameShell` with the walls-left bars, the board with `WALL_RACE` and no
  turn. Registered as `'wall-race'` in `SCREENS` (its own chunk).
- **Release PR** (into `feature/wall-race`): move Wall Race into `CHAT_GAMES` (command, inline
  entry, `/start` line).
- **Check in Telegram with the test bot**, then release in this order: `supabase db push`
  (the `game_type` migration) **before** the merge, then merge `feature/wall-race` to `main`,
  BotFather `/setcommands` with `/wallsrace`, and check again in production. Walls' first release
  failed because the migration went after the code.
- **Checklist**, with two accounts: inline in a private chat and in a group, `/wallsrace` in a group,
  a full race to a win, an illegal wall, the two-row jump behind the leader, rematch (the other
  player starts), reconnect after backgrounding, on iOS, Android and macOS; and one Walls game,
  to confirm it's unchanged.

_Released (2026-12-04): `feature/wall-race` merged to `main` (PR #5) and `supabase db push`
applied `20261204151526_wall_race_game_type.sql` to production. This time the merge landed
before the migration was pushed, against the order above. Still to do: BotFather
`/setcommands` and the checklist in production._

**Done when:** that checklist passes in production. Update the roadmap, the catalogue (Wall Race:
implemented) and ADR 0013 (accepted).

## Changes by layer

| Layer                | A                             | B            | C                                 | D                              | E                            |
| -------------------- | ----------------------------- | ------------ | --------------------------------- | ------------------------------ | ---------------------------- |
| `packages/games`     | `Layout`, layout-aware engine | `WALL_RACE`  |                                   |                                |                              |
| `apps/bot-games`     | imports `WALLS` values        |              |                                   | `wall-race/`, API mount, texts | registry entry               |
| `apps/miniapp-games` | imports `WALLS` values        |              | geometry, board, drag take layout |                                | `WallRaceScreen`, `SCREENS`  |
| `apps/server`        |                               |              |                                   |                                |                              |
| `supabase/`          |                               |              |                                   | `game_type` check + migration  |                              |
| Telegram (BotFather) |                               |              |                                   |                                | `/setcommands`               |
| Docs                 |                               | wall-race.md |                                   |                                | roadmap, catalogue, ADR 0013 |

`apps/server` needs no change, and there are no new environment variables.

## Risks

- **The refactor breaks Walls in production.** Mitigation: A changes no assertion, the seeded
  playouts cover the rules, and Walls is replayed in Telegram before release.
- **A tall board is cramped on short screens.** The first 9 × 13 board gave 26 px squares at
  375 × 640, so the board was cut to 9 × 11 (2026-12-04): about 31 px there, 38 px at
  375 × 812. Still below the 44 px touch guideline, but pawn targets are whole squares and walls
  snap; check it on a real phone before release.
- **The race is decided by who moves first,** or following the leader is too strong. The rules
  stay Walls' on purpose (alternating starts, the same jumps); if playing shows a problem, it
  becomes its own decision, after the release.
- **The migration is forgotten again.** Mitigation: the release order in E. Running migrations
  as part of the deploy is worth its own change in Phase 3.

## Then: Phase 4c, the bot

Phase 4's step H ([plans/phase-4-walls.md](phase-4-walls.md#h-walls-vs-bot-phase-4c)) with one
addition: `ai.ts` uses only the engine and the layout, so `chooseMove` goes on both engines, and
its tests and time budget run on both boards.
