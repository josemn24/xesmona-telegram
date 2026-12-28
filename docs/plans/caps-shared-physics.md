# Plan: shared physics for the caps games

Status: built on `feature/caps-shared-physics` (2026-12-28), on top of step 1, the
[safety net](cap-football-safety-net.md). To be merged after it, once CI passes. Step 2 of 4 towards
Cap Sumo.

## Context

Cap Sumo needs caps that slide, collide and stop as they do in Cap Football, on a board without
goals, posts or a ball. Today all of that is in `packages/games/src/caps/physics.ts`, mixed with the
football pitch. This step moves the common part to a file both games can use.

**Players notice nothing.** Every shot gives the same result, to the last bit. There are no changes
to the state, the API, the database or the Mini App's code.

## What moves

New `packages/games/src/discs/index.ts`, about 140 lines. "Discs" and not "caps", because `caps` is
already Cap Football's name in the code and the database.

| Shared, in `discs`                                | Stays in `caps/physics.ts`                          |
| ------------------------------------------------- | --------------------------------------------------- |
| `Point`, `Disc`, distances and speed              | Pitch, goals, posts, sizes and `DEFAULTS`           |
| `collide`: two discs hit each other               | `walls` and `posts`                                 |
| `slow`: friction for one step                     | How much each piece brakes, and the ball's slow end |
| `substeps`: how finely to split a fast step       | `simulate`: the order of each step                  |
| `settle`: rounds to integers and removes overlaps | Where a piece may rest: the `Board` below           |
|                                                   | First hit on the ball, goals, the step limit        |

`settle` is the only part that needs to know the board, so each game describes its own:

```ts
export interface Board {
  /** Rounds to integers and moves the point inside the board. */
  place(p: Point, radius: number): void;
  /** Whether a disc may rest there, other discs aside. */
  allows(p: Point, radius: number): boolean;
  /** How far from its place a disc may be moved to find a free one. */
  reach: number;
}
```

`physics.ts` goes from 324 lines to about 230. It keeps exporting everything it exports now, `Point`
included, so no other file changes its imports.

**Each game keeps its own loop.** A single `simulate` for both would need options for walls, posts,
goals, the first hit and caps that fall. The loop is about 50 lines, and its order is what decides
the result, so it is safer to read it in one place per game.

## Already tried

The split was made in a throwaway copy of the repo, since removed:

| Check                                                       | Result                              |
| ----------------------------------------------------------- | ----------------------------------- |
| 5,000 recorded shots and 30 bot games                       | Identical                           |
| 2,500 of those shots, each with random tuning, old and new  | Identical, observer calls included  |
| Caps tests, Mini App tests and type checks                  | Pass, with no test edited           |
| The eight mistakes of step 1, in their new places           | All fail the recorded shots         |
| `Math.sin` added to `discs`                                 | Fails the arithmetic rule           |
| Time for the 5,000 shots, median of 9                       | 443 ms before, 451 ms after         |
| A rough Cap Sumo: round board, no walls, caps that fall off | 3,000 boards, none left overlapping |

The random tunings matter because the recordings use only the default one, and the development Lab
lets you change it. The rough Cap Sumo only shows that the shared part is enough for a board that is
not a pitch. It decides none of its rules.

## How the work is delivered

Branch `feature/caps-shared-physics`, from `main`, or from `feature/caps-safety-net` while step 1 is
not merged. Step 1 is merged first either way. Three commits, each passing `pnpm check`:

1. **This plan.**
2. **The move.** `discs/index.ts` and `caps/physics.ts` together, code only. Comments move with
   their code.
3. **Tests and docs.**
   - `discs/index.test.ts`: a head-on hit, a glancing one, discs of different mass, two discs on the
     same point, one that comes to rest, and `settle` on a round board without walls. Cap Football's
     recordings can't cover that last one.
   - [ADR 0022](../adr/0022-deterministic-physics.md): points 1 and 2 name `physics.ts` as the only
     file; add `discs`, and that a change there changes every caps game.
   - [cap-football.md](../games/cap-football.md) and `CLAUDE.md`: where the physics is.

`@xesmona/games` doesn't export `discs` yet. Step 3 or 4 adds that if the Mini App needs it.

**Release.** It can be deployed as any other change. A Mini App left open with the old code and a
server with the new one give the same results. To undo it, revert commit 2 and its tests; no saved
game depends on it.

## Done when

- [x] `shots.txt`, `bot.txt`, `golden.json` and the snapshots have no changes since step 1.
- [x] No existing test is edited.
- [x] The random tunings comparison, repeated on the final code, finds no difference.
- [x] The eight mistakes, repeated on the final code, are all caught.
- [x] The 5,000 shots take no more than 10% longer than before: 445 ms before, 457 ms after.
- [x] The Lab's reference shots pass in WebKit, the engine Telegram uses on iPhone.
- [x] The drag test passes in Chromium and WebKit.
- [ ] `pnpm check` passes in CI, database tests included. Locally on 2026-12-28 everything but the
      database tests passed.

## Out of scope

- Aiming, the edge zoom and the guide (step 3).
- Cap Sumo's rules, pieces and look (step 4).
- Any change to how Cap Football plays, and any clean-up of `simulate` beyond the move.
