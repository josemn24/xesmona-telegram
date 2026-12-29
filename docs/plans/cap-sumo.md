# Plan: Cap Sumo

Status: built (2026-12-28) on `feature/cap-sumo`. Still to do: the check in Telegram on phones and the
release. Step 4 of 4, after the
[safety net](cap-football-safety-net.md), the [shared physics](caps-shared-physics.md) and the
[shared slingshot](caps-shared-slingshot.md).

## Context

The rules, the numbers and how they were chosen are in [cap-sumo.md](../games/cap-sumo.md). This plan
says how to build the first version: two people, casual.

**The main risk is that it isn't fun,** and simulated games can't tell. So the engine and a playable
board come first, and the bot, the database and the final look wait until two people have played it.

```
A  Engine                         packages/games
B  Playable board in the Lab      apps/miniapp-games      needs A
   Play test: go on, tune or stop
C  Replay and match screen        apps/miniapp-games      needs B
D  Bot command and database       apps/bot-games, supabase  needs A
E  Checks, docs and release       all                     needs C, D
```

## Before starting

- [ ] The [slingshot's check by hand](caps-shared-slingshot.md#check-by-hand-before-the-merge) on an
      iPhone and an Android phone. It is still unticked, and Cap Sumo uses the same code.
- [x] Bring in the ideas from `docs/aiming-games-ideas` (commit `d320484`, only on that local branch). Cap
      Sumo's section then becomes a link to its page, and the catalogue lists it as Designed.

## How the work is delivered

Branch `feature/cap-sumo`, from `main`. First commit: this plan and the rules page. Then one commit or
more per part, each passing `pnpm check`. A and B can stay on the branch if the game is dropped.

## A. Engine

New `packages/games/src/cap-sumo/`, exported as `@xesmona/games/cap-sumo`.

| File         | What it has                                                                             |
| ------------ | --------------------------------------------------------------------------------------- |
| `physics.ts` | Sizes, tuning, `radiusAt(shots)` and `simulate`: its own loop on `discs`, with no walls |
| `engine.ts`  | State, start, `applyMove`, `outcome`, `legalMoves`                                      |
| `index.ts`   | `parseMove` with Zod and the `GameEngine` object, without `chooseMove`                  |

- **`simulate`** checks for fallen caps in every substep, after the collisions. A cap that is out takes
  no further part, and one that leaves before touching another in the same substep doesn't hit it. It also says at which step each cap fell, for the replay.
- **`settle`** gets only the caps still on, with the current radius, so rounding never pushes one off.
- **The seed** for the start is drawn once in `initialState` and can be passed in tests.
- **`roundedShot`** moves from `caps/engine.ts` to `discs/shot.ts`, with the shortest shot as a
  parameter. Cap Football keeps its function, on top of it. It isn't in `discs/index.ts` because it uses
  `Math.sign`, which the physics may not (ADR 0022).

Tests:

- A cap exactly on the edge stays; one past it is out, including one that would have come back.
- A fallen cap hits nothing, and the others keep their numbers.
- Own caps fall. Both last caps in one shot, and in one shrink: the shooter loses.
- The platform shrinks after shots 6, 12, 18, 24 and 30, and never again. The limit at 40.
- Random matches always end, with integer positions, no overlaps and every cap on the platform.
- Both seats are equal: a turned board gives the turned result.
- Recorded shots, with their end and steps, and the arithmetic rule on `physics.ts`.

## B. Playable board in the Lab

- **`slingshot/`** accepts caps that are out: `capsOf` may return `null` for one, `pick` skips it and
  the rest keep their numbers. This is the only change to how a cap is picked.
- **`Token`** and its gradients move from `caps/Pitch.tsx` to `slingshot/Token.tsx`, so Cap Sumo doesn't
  load the football pitch.
- **`cap-sumo/Platform.tsx`:** the platform, the next edge, the caps, the arrow and the path. The path
  stops at the first cap or at the guide's limit, and goes past the edge, since a cap can.
- **`cap-sumo/Lab.tsx`,** only in development, at `?sumoLab=1`: two people take turns on one device,
  with controls for the strength, the shrinking and the start, and a restart.

Both changes to shared code touch Cap Football, so this part runs the
[drag test](../../apps/video-capture/README.md#the-drag-test) in Chromium and WebKit, with no existing
case edited.

Tried on 2026-12-28 with a script that plays a whole match in the Lab, in Chromium and WebKit: no
errors, and the drag test passes in both. Always hitting the nearest rival at full power took no
cap off with the hit: nearly all of them fell when the platform shrank, five of them at once after
shot 18. Watch for this in the play test. If people play like that too, try more strength.

### Play test

Run `pnpm --filter @xesmona/miniapp-games dev --host` and open the address it prints under Network on
a phone in the same Wi-Fi, with `?sumoLab=1` at the end.

Two people, at least 10 matches on a phone, with notes on the
[open questions](../games/cap-sumo.md#open-questions). Then choose:

- **Go on,** with the numbers that worked. If they change, repeat the simulations and update the page.
- **Tune** and play again, first the strength, then the shrinking.
- **Stop.** The page records why. Nothing has reached the bot or the database.

## C. Replay and match screen

- **`cap-sumo/playback.ts`:** a queue like Cap Football's, with the same rules for predictions,
  confirmations, refreshes, refusals and missed updates. It is a separate file: Cap Football's is
  tied to the ball, goals, timeouts and the bot. If a third caps game comes, share it then.
- **The replay:** the shot, each cap shrinking and fading where it left, then the platform shrinking
  if it is due and the caps that fall with it. The score and the result change only at the end.
- **`cap-sumo/CapSumoScreen.tsx`:** `useGame`, `GameShell`, each player's caps left, and "Platform
  shrinks in 2 shots". It is added to `SCREENS` and `GAME_COMMANDS`.
- **Haptics:** a light tap on the shot and a heavier one when a cap falls (ADR 0017).
- **Seat 1** sees the board turned 180°. Teams differ by their mark as well as their colour.

Tests: the queue, following Cap Football's cases, and that a replay ends exactly at the saved state for
shots with falls, with shrinking and with both.

## D. Bot command and database

- `apps/bot-games/src/cap-sumo/game.ts` and an entry in `CHAT_GAMES`. Without `chooseMove`, invitations
  don't offer the bot. Without a preset in `TIME_CONTROLS`, they don't offer competitive mode.
- The game's name in `apps/miniapp-admin/src/format.ts`.
- `supabase/schemas/10_games.sql`: `cap-sumo` in the `game_type` check.
- `supabase/schemas/30_realtime.sql`: `cap-sumo` in `game_state_is_public`.
- `pnpm db:diff cap_sumo`, review the SQL, `pnpm db:reset`, `pnpm db:types`.

Tests: the lists of commands and screens, the invitation without bot or competitive buttons, the
messages, a match through the API, and `realtime.db.test.ts`, which checks the public list.

## E. Checks, docs and release

- Drag cases for Cap Sumo in `apps/video-capture`: a shot from each seat, a cap at the edge, and a
  caps list with one out. The whole drag test in Chromium and WebKit.
- Recorded shots in WebKit, the engine Telegram uses on iPhone.
- In Telegram with the test bot and two accounts, on iPhone and Android: a whole match, a rematch, an
  own cap out, a shrink that takes a cap, closing and reopening, and the result in the chat.
- Docs: the page's status, the catalogue, the overview, `CLAUDE.md` and a line in ADR 0022.

**Release.** As in [deploy.md](../deploy.md), the migration goes first (`supabase db push`), then the
code. If `BOT_GAMES_ANNOUNCED` is set in production, `/sumo` works but isn't shown until it is added
there. If it isn't set, the game is shown to everyone as soon as it is deployed.

**To undo it,** hide it with `BOT_GAMES_ANNOUNCED`. Don't remove the type from the database while there
are saved matches.

## Done when

- [x] The play test says go on, and the page has the final numbers. Decided on 2026-12-28, with the
      numbers unchanged. The matches played and their notes aren't recorded here.
- [x] Cap Football's recorded shots and existing tests are unchanged.
- [x] The drag test passes in Chromium and WebKit, for both games.
- [ ] `pnpm check` passes in CI, database tests included. They passed locally.
- [ ] The check in Telegram passes on both phones.

## Out of scope

- Competitive mode and choosing a start. The bot came later, with [its own plan](cap-sumo-bot.md).
- The tournament and its site.
- Cap Golf, Petanque and Cap Race.
