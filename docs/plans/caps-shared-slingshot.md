# Plan: shared shooting controls for the caps games

Status: built on `feature/caps-shared-slingshot` (2026-12-28), on top of step 2. To be merged after
it, once CI and the check by hand pass. Step 3 of 4 towards Cap Sumo, after the
[safety net](cap-football-safety-net.md) and the [shared physics](caps-shared-physics.md).

## Context

In Cap Sumo you shoot as in Cap Football: pull a cap back, see the arrow and the dotted path, let
go. Today that is inside `apps/miniapp-games/src/caps/Pitch.tsx`, mixed with the drawing of the
football pitch. This step moves it to a folder both games can use.

**Players notice nothing.** The feel, the power, the zoom and the drawing stay the same. Only the
Mini App changes: not the engine, the server, the API or the database.

## The tests come first

Step 1's drag test checks the shot that is sent. It says little about what the player sees and feels
on the way. To measure it, 12 likely mistakes were put, one at a time, in a trial of this step:

| Mistake                                      | Unit and drag tests | Old and new compared |
| -------------------------------------------- | ------------------- | -------------------- |
| **MAX** upside down for seat 1               | **Missed**          | Caught               |
| No haptic at the limit                       | **Missed**          | Caught               |
| Haptic on every move at the limit            | **Missed**          | Caught               |
| No arrow or path at all                      | **Missed**          | Caught               |
| Path ignores the ball                        | Caught              | Caught               |
| A second finger takes over the drag          | **Missed**          | Caught               |
| The right mouse button shoots                | **Missed**          | Caught               |
| Pull lost when it leaves the pitch           | **Missed**          | Caught               |
| Edge zoom on the wrong side for seat 1       | **Missed**          | Caught               |
| Drag state kept after a cancel               | **Missed**          | Caught               |
| Drag goes on when the board changes under it | **Missed**          | **Missed**           |
| Path takes the shooter itself into account   | Harmless            | Harmless             |

The comparison (part D) is a one-off for this move. The missing cases go into the drag test, so they
also protect Cap Football from Cap Sumo's changes later.

## What moves

New folder `apps/miniapp-games/src/slingshot/`. The hook follows `walls/useWallDrag.ts`, which
already separates Walls' dragging from its board.

| File              | What it has                                                     | Lines |
| ----------------- | --------------------------------------------------------------- | ----: |
| `aim.ts`          | Picking a cap, power, first contact, edge zoom, the power label |   180 |
| `guide.ts`        | How far the path and the ring show, moved as it is              |    45 |
| `PullGuide.tsx`   | The arrow, the path, the ring and the **MAX** badge             |   125 |
| `useSlingshot.ts` | The pointer: touch, pull, haptic, zoom, cancel and release      |   170 |

What stays in `caps/`:

- **`Pitch.tsx`,** from 538 lines to about 330: the field, caps, ball, goal banner and power meter,
  and their CSS. It calls the hook and draws the guide.
- **`aim.ts`,** as a thin layer with the same functions it has now: it adds the five caps per seat,
  the walls, the ball and the posts. The Lab and the existing tests don't change.
- **`guide.ts`,** one line that re-exports the moved file, for the same reason.

**What a game tells the hook:** its caps' radius and shot limits, the SVG's view box, how to turn the
board for seat 1, where a seat's caps are and what to do with a shot. The shared folder imports
nothing from Cap Football.

**`roundedShot` stays in Cap Football's engine** and is passed to the hook. Cap Sumo's engine will
need it too, so step 4 can move it. It can't go in `discs/index.ts` as it is: it uses `Math.sign`,
which the arithmetic rule of ADR 0022 doesn't allow in the physics.

## Already tried

The move was made in a throwaway copy of the repo, since removed. The old and the new Mini App ran
side by side with the same 48 drags, in both seats, at kick-off and in open play:

| Check                                                                | Result                    |
| -------------------------------------------------------------------- | ------------------------- |
| Drawing, zoom, haptics and moves at 392 moments, Chromium and WebKit | Identical                 |
| Existing Mini App tests, types and lint                              | Pass, with no test edited |

Not tried: the Lab's other guides and power settings, and a real phone.

## How the work is delivered

Branch `feature/caps-shared-slingshot`, on top of step 2, merged after it. One commit per part, each
passing `pnpm check` and the drag test. First commit: this plan.

### A. Close the gaps, on today's code

New cases in `apps/video-capture/src/drag/drag.browser.ts`, before anything moves:

| Case                                             | Expected                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------ |
| Pull at open play                                | The arrow points along the shot; the ring is where the cap first touches |
| Kick-off at the limit, seat 1                    | **MAX** reads upright                                                    |
| Kick-off, moving on past the limit               | One haptic per drag, and another in the next drag                        |
| A second finger during a drag                    | The first one keeps the cap and shoots                                   |
| Right mouse button                               | No drag, no shot                                                         |
| Finger leaves the pitch, over the players' names | The pull goes on, and letting go shoots                                  |
| Seat 1, cap against the wall                     | The pitch shrinks away from the finger                                   |
| Cancel                                           | Arrow and zoom go away; the pitch is back to size                        |
| Missed updates change the board during a drag    | The drag ends and nothing is sent                                        |

The haptic is counted by replacing `tap` in the page, since a browser has none. A timeout, the case
first planned for the board, can't happen under a drag: its replay puts another pitch in place.

### B. The calculations

`slingshot/aim.ts` and `guide.ts`, with `caps/aim.ts` and `caps/guide.ts` on top. `Pitch.tsx`
doesn't change.

### C. The pointer and the drawing

`useSlingshot.ts` and `PullGuide.tsx`, and `Pitch.tsx` uses them.

### D. Compare, and docs

- Run the comparison again on the final code, in Chromium and WebKit, adding the Lab's guides, power
  settings and 48 px pull.
- `slingshot/aim.test.ts`: a cap's path on a board without walls, and a radius and limits that are
  not Cap Football's.
- [cap-football.md](../games/cap-football.md): where the controls are.

## Results

- **Matches:** old and new are identical at 392 moments, in Chromium and in WebKit.
- **The Lab:** identical at 504 moments in each, with 14 combinations of guide, power setting and
  profile. No cap there was close enough to an edge to zoom, so the zoom limit of the 48 px pull was
  moved but not compared.
- **The drag test** has 22 cases, 3 of them only in Chromium, and takes about 15 s.
- **The 11 mistakes** each fail the test written for them.

## Check by hand, before the merge

A browser can't show how a drag feels or Telegram's own gestures. On an iPhone and an Android phone,
with the test bot, about five minutes each:

- [ ] Shoot softly, half way and at full power: the same as in production.
- [ ] Pull a cap on each side wall and one at the bottom edge.
- [ ] Kick-off to the limit: **MAX** and one light buzz.
- [ ] Bring a cap back to cancel, and pull down hard: the Mini App doesn't close.
- [ ] As the second player, one shot of each kind.

## Release

Only the Mini App changes, and a page left open keeps its old code until it is reloaded. To undo it,
revert parts B and C; the tests of part A stay.

## Done when

- [x] No existing test is edited, and the recordings of step 1 don't change.
- [x] The 11 mistakes that matter, put back one at a time, are each caught by a permanent test.
- [x] The comparison finds no difference in Chromium and WebKit, the Lab's settings included.
- [x] The drag test passes 20 times in a row in Chromium, and in WebKit.
- [x] Nothing in `slingshot/` imports from `caps/` or `@xesmona/games/caps`.
- [x] `git diff` shows no change in `packages/`, `apps/server` or `supabase`.
- [ ] `pnpm check` passes in CI. Locally everything but the database tests passed.
- [ ] The check by hand passes on both phones.

## Out of scope

- Any change to the feel, the power curve or the guide.
- The caps' and the pitch's drawing. Cap Sumo can use `Token` from `Pitch.tsx`, or step 4 moves it.
- The replay of a shot, which reads Cap Football's state. Step 4 decides what Cap Sumo shares of it.
- Cap Sumo's rules.
