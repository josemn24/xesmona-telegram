# Plan: Cap Football safety net

Status: built (2026-12-28), in one pull request with steps 2 and 3. Step 1 of 4 towards Cap Sumo.

## Context

Cap Football is in production and played a lot. The next caps game, Cap Sumo, needs the same
physics and the same way of shooting, which today are written for Cap Football only. Before moving
that code, this plan records what Cap Football does now, so a refactor that changes anything fails
a test.

| Step | What                                                         | Changes the game's code       |
| ---- | ------------------------------------------------------------ | ----------------------------- |
| 1    | Safety net (**this plan**)                                   | No                            |
| 2    | Move collisions, friction and settling to a shared module    | Yes, with identical results   |
| 3    | Move aiming, edge zoom and guide to a shared Mini App module | Yes, with identical behaviour |
| 4    | Cap Sumo                                                     | New game                      |

**Step 1 changes nothing players see.** It adds tests, their recordings and a CI job. There are no
changes to the engine, the Mini App, the server or the database, and nothing to deploy.

## What is protected today

To measure it, eight deliberate mistakes of the kind a refactor could make were put, one at a time,
in a copy of `physics.ts` outside the repo. The table counts what fails for each:

- **Existing tests:** the 81 tests in `packages/games/src/caps`.
- **Reference shots:** the 13 in `golden.json`, part of those tests and the ones checked on phones.
- **Open play and crowded:** prototypes of the recording in part A.

| Mistake                                   | Existing tests | Reference shots | Open play (4,000) | Crowded (1,000) |
| ----------------------------------------- | -------------: | --------------: | ----------------: | --------------: |
| Collisions checked in another order       |              1 |               0 |                63 |             163 |
| Second wall check of each substep missing |              2 |               1 |               115 |              44 |
| One settling pass instead of four         |          **0** |               0 |             **0** |               6 |
| No search for a free place after settling |              2 |               0 |                 9 |              31 |
| Caps bounce off posts as off walls        |              1 |               0 |               218 |             133 |
| Substeps ignore the ball's lower mass     |              3 |               8 |             2,674 |             581 |
| Every hit on the ball slows the cap       |              2 |               3 |               995 |             293 |
| Positions rounded down                    |              3 |               5 |             2,972 |             944 |

The existing tests are better than the 13 reference shots suggest: a snapshot of 16 seeded games
in `formations.test.ts` catches seven of the eight. The gaps are:

- **Crowded boards.** One mistake passes every existing test, and open play too.
- **Finding the cause.** For two mistakes the game snapshot is the only test that fails. It says
  that a game ended differently, not which shot or why.
- **What is drawn.** No recording covers the positions during a shot, which the replay shows.
- **The bot.** The snapshot plays Normal only.
- **The arithmetic rule** of [ADR 0022](../adr/0022-deterministic-physics.md) is checked in
  `physics.ts` alone. Code moved to another file would no longer be checked.
- **The drag.** `aim.ts` is tested, but not the pointer handling in `Pitch.tsx` that calls it.

## How the work is delivered

- Branch `feature/caps-safety-net` from `main`, one commit per part, each passing `pnpm check`.
  First commit: this plan.
- A and B record the code on `main` **before** any refactor. If `physics.ts`, `engine.ts`,
  `formations.ts` or `ai.ts` changes on `main` before step 2, record again from that `main`.

```
A  Recorded shots          (apps/bot-games caps tests)
B  Recorded bot games      (apps/bot-games caps tests)   needs A's format
C  Arithmetic rule         (packages/games physics.test.ts)
D  Drag test in a browser  (apps/video-capture)
E  CI job and docs                                       needs D
```

## A. Recorded shots

New in `apps/bot-games/src/caps/`: `recording.ts` (makes the boards and shots),
`recording.test.ts` and `recordings/shots.txt`.

They live beside `balance.test.ts`, not in `packages/games`, for two reasons: this workspace has
Node types for the switch below, and the test then uses only what `@xesmona/games/caps` exports,
which is what step 2 must keep.

**The shots,** 5,000, made from a fixed seed and never stored:

- **Open play, 4,000:** 200 sequences of 20 shots, each starting from a pair of formations. Two
  thirds aim near the ball and the rest anywhere, from weak to almost full power. Short sequences
  stop one difference from spreading to every later shot.
- **Crowded, 1,000:** the 11 pieces packed in a box of 230–350 units against a wall, a corner or
  the goal mouth, and a shot into the middle.

The generator uses only the arithmetic ADR 0022 allows, so it gives the same shots on a Mac and in
CI.

**The recording,** one line per shot: steps, scorer, goal step and a checksum of the exact bits of
every position in every frame, final position included. Exact bits, because a difference in the last
decimal can grow into another result.

**The test** compares line by line and reports how many shots differ, plus the board, the shot and
both lines of the first one.

**Recording again** takes `CAPS_RECORD=1`, never `vitest -u`, so that updating other snapshots
can't replace it. A missing file fails instead of being created.

**Cost,** from the prototype: the 4,000 open shots ran in 0.75 s and took 58 KB, so expect about
72 KB in all.

## B. Recorded bot games

Same test file, and `recordings/bot.txt`.

- 10 games per level (Easy, Normal and Hard), Balanced against Balanced, with a seeded random
  source and alternating starts. The prototype's 30 games had 759 shots, ran in 1.3 s and took
  about 10 KB.
- One line per shot: level, game, seat, cap, `dx` and `dy`. Each game ends with its score.
- It uses `caps.chooseMove`, as the server does, with its random source injected.

The bot's aim uses `Math.sin`, `atan2` and `hypot`, which ADR 0022 allows outside the physics but
which may change with the JavaScript engine. If only this recording fails after a Node upgrade, the
upgrade is the likely cause.

## C. The arithmetic rule follows the code

In `packages/games/src/caps/physics.test.ts`, the check starts at `physics.ts` and follows its
relative imports, except `import type`. Every file it reaches must meet the rule. When step 2 moves
the collisions, the new file is covered without anyone remembering to add it.

A small test proves it with made-up sources: a forbidden call in an imported file is found.

## D. Drag test in a browser

`apps/video-capture` already runs the real Mini App in Playwright against a stand-in backend with
the real engines, so the test goes there and needs no server, database or bot.

- Move `startVite` and `startMiniApp` from `record.ts` to `src/servers.ts`, and opening a match to a
  function both share. `record.ts` keeps working as it does.
- New `src/drag/`, with a config of its own and the command
  `pnpm --filter @xesmona/video-capture test:drag`. It stays out of `pnpm check`, which must not
  need a browser.
- Real time, not the recorder's virtual clock. A phone screen of 390×844.
- The test reads the move from the request the Mini App sends, so it checks what the server would
  get.

| Case                                    | Expected                                                   |
| --------------------------------------- | ---------------------------------------------------------- |
| Pull back and let go                    | One shot, opposite to the pull, with the right cap         |
| Half pull and full pull (64 px)         | The power the current curve gives; full pull gives 1,000   |
| Pull further than full                  | Still 1,000                                                |
| Kick-off, full pull                     | 460, and the **MAX** badge                                 |
| Seat 1, pitch turned round              | The vector sent is in pitch coordinates                    |
| Cap against the side wall               | The pitch shrinks, full power is reachable, and it returns |
| Grab the cap by its rim                 | Same shot as from its centre                               |
| Tap, or drag back onto the cap          | No shot                                                    |
| Start on an opponent's cap or the grass | No shot                                                    |
| Pointer cancelled halfway               | No shot, and the next drag works                           |
| Drag while a shot is playing            | No shot                                                    |
| Opponent's shot arrives                 | It plays, then the board matches the state                 |

Drags use the mouse, and the first case is repeated with touch. Directions allow 1° and powers 1%,
because fonts and rounding move the pitch by fractions of a pixel between machines.

**What it can't show:** haptics, Telegram's own gestures and how a drag feels. Step 3 still needs a
check by hand on an iPhone and an Android phone.

## E. CI and docs

- A `drag` job in `.github/workflows/ci.yml` that installs Playwright's Chromium and runs
  `test:drag`. Kept apart so a browser problem is easy to tell from a broken rule.
- WebKit, the engine Telegram uses on iPhone, runs locally with `DRAG_BROWSER=webkit` before step 3
  is merged.
- In [cap-football.md](../games/cap-football.md), under "Implementation and validation": what is
  recorded and when it may be recorded again. In the `video-capture` README: the new command.

## What changed while building it

- **No `drag` job in CI.** It was built and then removed before the merge, to keep CI simple, quick and
  reliable. The drag test runs locally, in Chromium and WebKit, before merging a change to how a cap
  is pulled.
- **Turbo's cache.** `pnpm check` reused a cached pass of the bot and Mini App tests after a change in
  `packages/games`, so it could have missed a broken recording. The `transit` task in `turbo.json`
  links their caches to the packages they use. CI wasn't affected: it starts without a cache.
- **Sizes.** `shots.txt` is 103 KB, because each line also has the goal step and a longer checksum.
  `bot.txt` is 16 KB, with 757 shots. Both tests together take about 2 s.
- **The finger ends on a whole pixel** in the drag test. WebKit drops the fractions, and a pixel is
  worth about 25 units of power.
- **The drag tests run side by side,** four at a time: 10 s instead of 27 s.

## The rule for the recordings

- **A refactor never changes them.** If one differs, the refactor is wrong.
- **A deliberate change** to the physics, the formations or the bot records them again in the same
  commit and says why, as ADR 0022 already asks for `golden.json`.

## Done when

- [ ] `pnpm check` passes locally and in CI, on macOS and Linux, with the same recordings.
      Locally on 2026-12-28 everything passed except the database tests, which had no database to run
      against. The recordings also matched in Node on Linux. CI is still to run.
- [x] The eight mistakes above, put back one at a time, each fail the recorded shots.
- [x] Three mistakes in `Pitch.tsx` each fail the drag test: the vector not turned round for seat 1,
      no edge zoom, and a different full pull (this last one is in `aim.ts`).
- [x] The drag test passes 20 times in a row in Chromium, and once in WebKit.
- [x] `record cap-football` still makes its clip.
- [x] `git diff main` shows no change in `packages/games/src` or `apps/miniapp-games/src` other than
      tests.

## Out of scope

- The shared modules (steps 2 and 3) and any decision about Cap Sumo's rules.
- Tuning, the formations' balance and the pending checks on phones
  ([results](../spikes/cap-football-results.md#telegram-device-checks)). `golden.json` and the
  Lab's reference check stay as they are.
- The Lab's other physics profiles: matches use only the default one.
