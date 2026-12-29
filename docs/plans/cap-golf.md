# Plan: Cap Golf

Status: in progress, on `feature/cap-golf`. Parts A to D are built (2026-12-29). After
[a first try](#play-test) it goes on, as a race and with new holes. Next is a match
between two people in Telegram with the test bot, and then E, the bot opponent.

**On hold since 2026-12-29:** it still feels like a race, so [golf with a ball](cap-golf-ball.md) is being tried in the
Lab. The bot (part E) is built, up to its balance and play test. If the ball wins, it replaces this version.

## Context

The rules, the holes and how the numbers were chosen are in [cap-golf.md](../games/cap-golf.md). It is the
third game on the [shared physics](caps-shared-physics.md) and the
[shared slingshot](caps-shared-slingshot.md), after Cap Football and [Cap Sumo](cap-sumo.md).

**The main risk is that it feels like playing alone.** In simulations, hitting the other cap gave no advantage.
Only people can tell whether it is fun, so the engine and a playable board come first. The bot, the database
and the final look wait for the play test.

```
A  Engine and three holes         packages/games            —
B  Playable board in the Lab      apps/miniapp-games        needs A
   Play test: go on, tune or stop
C  Replay and match screen        apps/miniapp-games        needs B
D  Bot command and database       apps/bot-games, supabase  needs A
E  Bot opponent                   packages/games            needs A, C
F  Checks, docs and release       all                       needs C, D, E
```

## How the work is delivered

Branch `feature/cap-golf`, from `main`. One commit or more per part, each passing `pnpm check`. A and B can
stay on the branch if the game is dropped.

## A. Engine and holes

New `packages/games/src/cap-golf/`, exported as `@xesmona/games/cap-golf`.

| File         | What it has                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------- |
| `holes.ts`   | The three holes as data: tee, centre, walls, sand and water                                 |
| `physics.ts` | Sizes, tuning and `simulate`: its own loop on `discs`, with walls, sand, water and the hole |
| `engine.ts`  | State, `applyMove`, `outcome`, `legalMoves`                                                 |
| `index.ts`   | `parseMove` with Zod and the `GameEngine` object, without `chooseMove`                      |

- **Walls** are segments with a thickness. A cap touches one when its centre is within its radius plus 8 of the
  nearest point of the segment. That works at any angle and uses only the arithmetic ADR 0022 allows. They
  stay in this folder: no other game has them. A centre exactly on the line needs a fixed direction to go.
- **In every substep:** move, caps against each other, edges, walls, and then the hole and the water. A cap that
  is holed or in the water takes no further part.
- **`simulate`** also says at which step each cap was holed or went into the water, for the replay.
- **`settle`** gets a board where a cap can't rest in a wall, in water or in the hole, so rounding never holes
  or sinks one. A cap that comes back from the water goes through it too: the other may be in its place.
- **The tee** tries fixed places in order: the tee, then 72 to the right, then 72 to the left. One cap can't
  block all three.
- **Turns:** `applyMove` keeps the turn on the player who hasn't finished. `turns.ts` already handles several
  shots in a row.

Tests:

- A slow cap drops in and a fast one goes past. Exactly at the limits of distance and speed.
- Each wall from both sides, its ends, an angled one, and a centre exactly on the line.
- Sand stops a cap sooner. Water returns it: from the tee, from the board, when pushed, and with its place taken.
- The other cap holed by a hit, both holed in one shot, and one holed after the shooter reaches 8.
- Playing on alone, who starts each hole, the end of the round, and a draw.
- `recent` holds at most 10 shots, and the longest possible save fits.
- Every tee place is free in every hole, and every hole can be finished.
- Random matches always end, with integer positions, no overlaps and no cap in a wall, water or the hole.
- Recorded shots with their end and steps, on every hole, and the arithmetic rule on `physics.ts` and `holes.ts`.

Built on 2026-12-29. The 93 recorded shots come from `playMatch` in `fixtures.ts`, seeds 1 to 3. Eight deliberately
broken engines each fail a test.

## B. Playable board in the Lab

- **`slingshot/aim.ts`:** `firstContact` only knows circles. It also takes walls, so that the path stops at
  them. The result with no walls doesn't change.
- **`cap-golf/Course.tsx`:** the hole, the caps, the arrow and the path. The player's cap shows on the tee before
  its first shot. The board isn't turned for seat 1.
- **`cap-golf/Lab.tsx`,** only in development, at `?golfLab=1`: two people take turns on one device, with controls
  for the strength, the hole's catching speed, the sand and which hole to play, and a restart.

`slingshot/` is shared, so this part runs the [drag test](../../apps/video-capture/README.md#the-drag-test) in
Chromium and WebKit, with no existing case edited.

The Lab already has a simple replay, `replay.ts` and `ShotReplay.tsx`, which part C builds on. It also counts, for
the play test, the shots that moved the other cap and the minutes a match takes.

Tried on 2026-12-29 with a script that plays a whole match in the Lab with the mouse, in Chromium and WebKit: no
errors.

### Play test

Run `pnpm --filter @xesmona/miniapp-games dev --host` and open the address it prints under Network on a phone in
the same Wi-Fi, with `?golfLab=1` at the end.

Two people, at least 10 matches on a phone, with notes on the [open questions](../games/cap-golf.md#open-questions).
Then choose:

- **Go on,** with the numbers and holes that worked. If they change, repeat the simulations and update the page.
- **Tune** and play again. First the holes, with narrower gaps and a hole that can be blocked; then the
  strength; last, scoring by holes won, which gives more draws.
- **Stop.** The page records why. Nothing has reached the bot or the database.

**Result, 2026-12-29: go on.** It was tried and liked. How many matches, and whether against somebody, wasn't
noted. The holes were tuned: new ones didn't make hitting the other cap pay, and a free shot for it did, but the game
stays a race. The three holes were [replaced](../games/cap-golf.md#why-these-holes). The other open questions are for
the check in Telegram.

## C. Replay and match screen

- **The queue of shots.** Cap Sumo's plan left sharing it for a third caps game, and this is the third. First
  compare the three: share what Cap Sumo and Cap Golf have in common, and leave Cap Football's alone unless it
  fits without changing its tests.
- **Several shots:** from the shots already shown and `shots`, the queue takes the ones missing from `recent` and
  plays them in order. If more are missing than it holds, it jumps to the board as it is.
- **The replay:** the shot, a cap dropping into the hole or sinking and coming back, and at the end of a hole both
  players' shots before the next one. The score changes only at the end of each shot.
- **`cap-golf/CapGolfScreen.tsx`:** `useGame`, `GameShell`, the hole and each player's shots, on this hole and in
  all. It is added to `SCREENS` and `GAME_COMMANDS`.
- **Haptics:** a light tap on the shot and a heavier one when a cap is holed (ADR 0017).

Tests: the queue, following Cap Sumo's cases; one update with 10 shots and with a change of hole; an update that
confirms my shot and brings the bot's; and that each replay ends exactly at the saved state.

Built on 2026-12-29:

- **Shared queue:** `slingshot/playback.ts`, used by Cap Sumo, with its tests unchanged, and by Cap Golf. Each game only
  says which saved shots lead from one board to another. Cap Football keeps its own, with goals and timeouts.
- **Boards between shots:** only the shots are saved, so the queue gets them from the engine.
- **Browser tests:** `golf.browser.ts` in `apps/video-capture`, brought forward from part F. Part E's bot doesn't exist
  yet, so a stand-in takes 9 shots in one save there.
- **Lab for two phones:** `lab.ts` in `apps/video-capture`, a match in memory behind the real screen.

## D. Bot command and database

- `apps/bot-games/src/cap-golf/game.ts` and an entry in `CHAT_GAMES`. The final message has both totals. Without
  `chooseMove`, invitations don't offer the bot; without a preset in `TIME_CONTROLS`, nor competitive mode.
- The game's name in `apps/miniapp-admin/src/format.ts`.
- `supabase/schemas/10_games.sql`: `cap-golf` in the `game_type` check.
- `supabase/schemas/30_realtime.sql`: `cap-golf` in `game_state_is_public`.
- `pnpm db:diff cap_golf`, review the SQL, `pnpm db:reset`, `pnpm db:types`.

Tests: the lists of commands and screens, the messages, a match through the API, and `realtime.db.test.ts`, which
checks the public list.

Built on 2026-12-29, with the migration `20261229113243_cap_golf.sql`. To keep the matches in a local database, apply it
with `supabase migration up --local` instead of `pnpm db:reset`.

## E. Bot opponent

In detail, with the levels already tried in a prototype: [the bot's plan](cap-golf-bot.md). Where they differ, that one
counts.

`packages/games/src/cap-golf/ai.ts`, with Easy, Normal and Hard.

- **A route map per hole:** the distance to the hole from each point, going round walls and water. Aiming straight
  at the hole gets stuck behind them. It is worked out once per hole. A wall's own centre line must count as
  blocked: the throwaway bot got that wrong and stayed stuck on hole 2.
- **Choosing:** it tries directions and strengths with the real engine and compares the distance left for both
  players. The levels differ in how many shots they try, how far ahead they look and how well they aim.
- **Time:** a shot takes about 0.01 ms to simulate on a Mac, not measured on the server. The bot may shoot 9
  times in one save, so its budget is for all of them together.

Tests: legal and repeatable shots at every level, a hole that is there to be taken, never stuck on any hole, the
longest run in one save, and a limit on the shots simulated, counted instead of timed.

Goal, as for the other caps games: 65–80 points for each level against the one below, and over 80 for Hard
against Easy.

## F. Checks, docs and release

- The whole drag test in Chromium and WebKit, with Cap Golf's cases from part C.
- Recorded shots in WebKit, the engine Telegram uses on iPhone.
- In Telegram with the test bot and two accounts, on iPhone and Android: a whole match, a rematch, a cap in the
  water, a cap holed by the other player, closing and reopening, and the result in the chat. Then a match against
  the bot in which it plays on alone.
- Docs: the page's status, the catalogue, the overview, `CLAUDE.md` (also the files that need the drag test) and
  a line in ADR 0022.

**Release.** As in [deploy.md](../deploy.md), the migration goes first (`supabase db push`), then the code. If
`BOT_GAMES_ANNOUNCED` isn't set in production, the game is shown to everyone as soon as it is deployed.

**To undo it,** hide it with `BOT_GAMES_ANNOUNCED`. Don't remove the type from the database while there are saved
matches.

## Done when

- [x] The play test says go on.
- [ ] The page has the final holes and numbers.
- [ ] Cap Football's and Cap Sumo's recorded shots and existing tests are unchanged.
- [ ] The three bot levels meet the goal.
- [ ] The drag test passes in Chromium and WebKit, for the three games.
- [ ] `pnpm check` passes in CI, database tests included.
- [ ] The check in Telegram passes on both phones.

## Out of scope

- Competitive mode, more than three holes, choosing a course and random holes.
- Moving obstacles and slopes.
- Petanque and Cap Race.
