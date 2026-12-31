# Cap Football validation

## Goal line

**2026-12-24 · A goal when the ball's centre crosses the line, and kick-offs at 46%.** Under the
old rule (the ball wholly over) a ball could stop up to 17 units inside the goal, where the caps
hardly reach it. A recorded match against Hard spent at least 11 shots on one. In 400 bot games
per level, all with the Tactical physics:

| Level  | Games with a ball at rest past the line | Stuck for 5 shots or more | Longest |
| ------ | --------------------------------------: | ------------------------: | ------: |
| Easy   |                                      31 |                        10 |      40 |
| Normal |                                      20 |                         1 |       6 |
| Hard   |                                      34 |                        12 |      45 |

All 87 episodes ended in a goal. With the new rule there are none, by construction. Of 2,936
goals in the same series, 77 would not have counted on that shot before: 75 balls would have
stopped past the line and 2 would have come back into play.

**Kick-off.** At 47% the new rule let in 10 of 1,282,500 straight central kick-offs, all
against Balanced (8 by Diamond, 2 by Attacking). At 46% the full scan finds
none in 472,000 kick-offs and 174,408 straight central shots. The closest a ball stops is 15
units in front of the line.

**Difficulty,** points per 100 for the higher level, from kick-off and mid-game: Normal vs Easy
72.8 and 74.0, Hard vs Normal 78.5 and 75.7, Hard vs Easy 89.3 and 88.7. All within target.

**Formations. One matchup is just out of range** (fixed on 2026-12-31, see the next section)**:** Balanced scores 41.5 against Diamond, and the
criterion is 42. Sampling error is about 1.4 points. This was already so with Tactical physics
before this change, which had never been measured (Balanced vs Defensive 41.4, Attacking vs
Diamond 41.5). The formations need another tuning pass.

| Matchup, all levels, both orders | Points for the first |
| -------------------------------- | -------------------: |
| Balanced vs Attacking            |                 46.4 |
| Balanced vs Defensive            |                 45.1 |
| Balanced vs Diamond              |                 41.5 |
| Attacking vs Defensive           |                 47.9 |
| Attacking vs Diamond             |                 46.0 |
| Defensive vs Diamond             |                 44.1 |

The recorded reference shots changed with the rule, so the device checks below must use a build
with it.

## Balanced with its defenders further forward

**2026-12-31.** Players found Balanced the most defensive formation. With the keeper, its two
defenders at (220, 880) and (380, 880) covered x 188–412 of a goal mouth of 200–400, with gaps
narrower than the ball. It didn't defend best, though: it scored least and conceded most. Each
row averages the matchups against the other three formations, 1,800 games per matchup, all levels
and both kick-off orders, with the current physics, goal rule and 46% kick-offs.

| Formation         | Points | Goals for | Goals against |
| ----------------- | -----: | --------: | ------------: |
| Diamond           |   55.7 |      1.32 |          1.13 |
| Defensive         |   50.8 |      1.23 |          1.21 |
| Attacking         |   49.6 |      1.22 |          1.23 |
| Balanced (before) |   43.9 |      1.17 |          1.36 |

About 250 layouts were screened, and the best remeasured with new seeds. Defenders further
forward and wide of x 220 let in direct goals from kick-off. Closer together they don't, but with
the forwards too wide or too deep the mirror match concedes over 15% of replies in Normal or Hard.

**Result.** Defenders at (250, 845) and (350, 845), forwards at (165, 650) and (435, 650).
Measured with seeds not used to choose it, 3,600 games per matchup and 600 mirror games per level:

| Balanced against | Before | After |
| ---------------- | -----: | ----: |
| Attacking        |   46.2 |  46.2 |
| Defensive        |   44.2 |  48.1 |
| Diamond          |   41.5 |  44.3 |
| Average          |   43.9 |  46.2 |

- **Mirror match, points of the side that kicks off / replies conceded:** Easy 51.1 / 5.3%, Normal
  46.8 / 10.1%, Hard 50.2 / 7.4%. Replies score more often than before (at most about 6%), within
  the 15% limit.
- **Kick-off scan:** no direct goals in any pair with Balanced. The closest a ball stops is 32
  units in front of its line.
- **Bot difficulty:** the new layout took Hard vs Normal from kick-off to 84.2 points, over the
  target of 80, so Hard's aim was retuned ([below](#difficulty-balance)).
- It is still the weakest of the four, and it gains by conceding less (1.31 goals), not by scoring
  more (1.18). These are bot results: it needs play tests on phones.

## Difficulty balance

**2026-12-31 · Hard's direction error goes from ±1.5° to ±1.85°.** With
[Balanced's defenders further forward](#balanced-with-its-defenders-further-forward) Hard beat
Normal too often from kick-off. At ±1.75° it still scored 81, and at ±2° the mid-game series fell
to 65, the edge of the target. Easy and Normal don't change. Same benchmark and seeds as below:

| Higher vs lower | Start    | Before retuning | After |
| --------------- | -------- | --------------: | ----: |
| Normal vs Easy  | Kick-off |            69.8 |  69.8 |
| Normal vs Easy  | Mid-game |            74.8 |  74.8 |
| Hard vs Normal  | Kick-off |            84.2 |  78.3 |
| Hard vs Normal  | Mid-game |            78.4 |  73.0 |
| Hard vs Easy    | Kick-off |            93.8 |  88.3 |
| Hard vs Easy    | Mid-game |            93.3 |  89.2 |

The formation series and the kick-off scan were run again with the retuned bot. All six matchups
score 44.9–48.7 for the first formation (Balanced: 46.8 against Attacking, 48.1 against Defensive
and 44.9 against Diamond). The Balanced mirror concedes 6.5%, 9.5% and 10.5% of replies in Easy,
Normal and Hard. No direct goals in 646,408 kick-offs.

**2026-12-15 · Balanced mirror, after F3 was removed (ADR 0023, part 4).** The same benchmark
and seeds as below; a round without setup now places Balanced for both teams. Every pairing is
within its target.

| Higher vs lower | Start    | Games | Wins | Draws | Losses | Points per 100 |
| --------------- | -------- | ----: | ---: | ----: | -----: | -------------: |
| Normal vs Easy  | Kick-off |   600 |  440 |     4 |    156 |          73.67 |
| Normal vs Easy  | Mid-game |   600 |  425 |     8 |    167 |          71.50 |
| Hard vs Normal  | Kick-off |   600 |  463 |     1 |    136 |          77.25 |
| Hard vs Normal  | Mid-game |   600 |  433 |     1 |    166 |          72.25 |
| Hard vs Easy    | Kick-off |   300 |  274 |     1 |     25 |          91.50 |
| Hard vs Easy    | Mid-game |   300 |  274 |     0 |     26 |          91.33 |

No own goals and no goals directly from a kick-off in the 3,000 cross-level games. Hard took
2.95 ms at the median and 6.65 ms at the 95th percentile on this machine.

| Match            | Games | Opener wins | Draws | Kick-offs | Mean shots |
| ---------------- | ----: | ----------: | ----: | --------: | ---------: |
| Easy vs Easy     |   500 |         239 |    16 |     1,221 |      32.12 |
| Normal vs Normal |   500 |         250 |     1 |     1,239 |      23.80 |
| Hard vs Hard     |   100 |          44 |     0 |       246 |      15.14 |

No direct goals in the 2,706 equal-level kick-offs. Against F3 (below), Hard is clearly
stronger against Easy (91 against 84–86 points) and every game is longer: the deeper Balanced
defence concedes less.

**2026-12-14 · F3 with the updated [bot profiles](../games/cap-football.md#bot).**
Run the [seeded benchmark](../../apps/bot-games/src/caps/balance.test.ts) separately
from the fast suite with local dependencies installed.

```sh
CAPS_BALANCE=1 pnpm --filter @xesmona/bot-games exec vitest run src/caps/balance.test.ts --reporter=verbose
```

The same selector runs in tests and live games. Each pairing starts with seed 63651711. Play each board twice, swap seats and reset each bot's random stream.
The mid-game boards use 4–12 aimed shots and discard scoring moves. A draw earns
half a point. Both samples must independently score 65–80 points per 100 games
for adjacent levels and over 80 for Hard against Easy.

| Higher vs lower | Start    | Games | Wins | Draws | Losses | Points per 100 |
| --------------- | -------- | ----: | ---: | ----: | -----: | -------------: |
| Normal vs Easy  | Kick-off |   600 |  433 |     1 |    166 |          72.25 |
| Normal vs Easy  | Mid-game |   600 |  433 |     8 |    159 |          72.83 |
| Hard vs Normal  | Kick-off |   600 |  455 |     0 |    145 |          75.83 |
| Hard vs Normal  | Mid-game |   600 |  434 |     2 |    164 |          72.50 |
| Hard vs Easy    | Kick-off |   300 |  259 |     0 |     41 |          86.33 |
| Hard vs Easy    | Mid-game |   300 |  250 |     2 |     48 |          83.67 |

The 3,000 cross-level games produced no own goals or goals directly from kick-off.
The benchmark also reports decision times on 50 mid-game boards. These depend
on the machine and load. Hard now considers at most 25 candidates, with no clock
cutoff. The final execution check runs separately.

In this run Hard took 3.06 ms at the median and 3.67 ms at the 95th percentile.
The equal-level series alternates the opening seat and uses separate random
streams for formation seeds and decisions. Across both series there were no
direct goals in 8,340 kick-offs.

| Match            | Games | Opener wins | Draws | Kick-offs | Mean shots |
| ---------------- | ----: | ----------: | ----: | --------: | ---------: |
| Easy vs Easy     |   500 |         234 |    17 |     1,247 |      27.54 |
| Normal vs Normal |   500 |         228 |     0 |     1,203 |      16.58 |
| Hard vs Hard     |   100 |          49 |     0 |       233 |      12.37 |

These results compare bots. Check whether new players find Easy accessible and
whether Hard offers enough variety on the [test devices](#telegram-device-checks).

## F3 kick-offs

**2026-12-14.** The current [rules](../games/cap-football.md#the-pitch) replace the
fixed formation used in the original validation below. The earlier three-goal script
is now an illegal opening. The signed API tests cover rejection without a version
change, a legal kick-off, open play and a fresh rematch. Tests set up an open lane
in regular play to exercise a winning shot independently of the starting layout.

The exploratory comparison covered eight formations. Full power allowed direct
goals on seven of them. At 35% several formations exposed the ball to a scoring
reply. At 47% a fixed F3 still produced repeated winning sequences in Hard self-play.
With mirrored ±12 variation, the opener won 98 of 200 Hard games and 1,109 of 2,400
Normal games in the prototype. Those runs included two ways of handling duplicate
candidates. The shipped selector keeps duplicates.

### F3 baseline before the difficulty update

The following historical figures use commit `d85d498` and the command above.
The equal-level series alternates seats, separates the formation and move generators
and reserves enough draws for all restarts. Hard tries up to 340 candidates per turn.
The test counts every opening, including those after goals, and checks for direct goals
and own goals. It reports first-player wins rather than requiring an exact win rate.

| Match            | Games | Opener wins | Draws | Kick-offs | Direct goals | Mean shots |
| ---------------- | ----: | ----------: | ----: | --------: | -----------: | ---------: |
| Normal vs Normal |   500 | 244 (48.8%) |     0 |     1,206 |            0 |      17.29 |
| Hard vs Hard     |   100 |    55 (55%) |     0 |       252 |            0 |      13.21 |

In the separate difficulty comparison, Normal beat Easy and Hard beat Normal in
all 100 mid-game trials and all 20 full games per pairing. Across those 240 matches
there were no goals on 299 kick-offs. This gap prompted the difficulty update above.
These checks measure the seeded bots. They cannot establish human win rates or
prove that every possible kick-off is goalless.

The F3 physics source has SHA-256 prefix `0a23a2a46dce`. The 13 original collision
inputs stay fixed in `fixtures.ts` so their recorded outputs remain comparable
(`golden.json` prefix `8fe8ca0d58a7`). All matched on Node. Recheck on physical devices.

## Formations

**2026-12-14, external run, for [ADR 0023](../adr/0023-cap-football-formations.md).** An
outside agent copied the physics and the bot from commit `9cf1d7f`. Both are identical to
the repo's, and the engine was unchanged since. Only the kick-off layout and the kick-off limit
were made configurable. The scripts and raw CSV files are outside the repo. These figures
summarise them.

- 58 layouts were proposed and 55 passed the geometric check (64 units between caps for every
  ±12 offset, all in their own half).
- Four finalists: Balanced 1–2–2 (narrower than F3), Attacking 1–1–3, Defensive 1–3–1 and
  Diamond 1–1–2–1. Their coordinates are in the ADR.
- Bot against bot at the same level, with 120 games per level in each of the 16 ordered
  matchups (5,760 games), at the 470 kick-off limit:
  - No direct goals from kick-off.
  - Averaged over both kick-off orders, every formation scores 48.0–51.8 points per 100 games.
  - No matchup is above 56.2.
  - The side that kicks off scores 48.4 overall.

| Kick-off reply                       | Games | Kick-offs conceded on the reply |
| ------------------------------------ | ----: | ------------------------------: |
| F3 mirror, Normal                    |   100 |                           15.0% |
| Balanced mirror, Normal              |   100 |                           21.1% |
| Balanced mirror, all levels          |   360 |                           25.2% |
| Balanced mirror, Hard, second sample |   400 |                           35.1% |
| Diamond mirror, all levels           |   360 |                            6.0% |

F3 against the new formations gave up 59 direct goals in 3,971 kick-offs. The narrower
Balanced gave up none in 3,918. The Balanced mirror match is the weak point: in a second
sample of 1,200 games the side that kicks off scored 45.0 points, and 40.6 in Hard.

**Kick-off limit.**

- **47%:** a stress scan of 1,200,000 kick-offs over the 16 matchups found no goals.
- **49%:** the same scan found 2. A targeted sweep of 213,750 straight central shots
  against Balanced found 62 at 49% and none at 47%. At 47% the ball still stops 3–5 units past
  the line, 13 short of a goal.
- **45%:** replies to the kick-off scored more often (9.9% against 6.6% at 47%).

These are bot results with up to 360 games per cell, about ±2.6 points of standard error. They
can't show that a kick-off goal is impossible.

### Retuning Balanced

**2026-12-14.** This run used a local bench: the repo's engine and bot, with only the
kick-off layout made configurable. With F3 on both sides, the bench gave exactly the repo
engine's states over 759 shots. The mirror matches had 400 games per level.

| Mirror match        | Easy points / reply | Normal points / reply | Hard points / reply |
| ------------------- | ------------------: | --------------------: | ------------------: |
| F3                  |         50.2 / 5.4% |          51.4 / 17.4% |        45.0 / 27.9% |
| Balanced (ADR 0023) |         47.2 / 9.8% |          46.5 / 20.7% |        40.4 / 33.4% |
| Diamond             |         45.0 / 3.9% |           47.2 / 1.1% |         51.8 / 9.5% |

"Points" are those of the side that kicks off. "Reply" is the share of kick-offs conceded
on the next shot. F3 also concedes many replies in Hard, so the "15%" in ADR 0023 should be
read per level.

The search tried 644 Balanced layouts with wings x 95–195, y 600–720 and defenders x 190–250,
y 760–880. Every layout kept 66 units between caps for every offset.

- **Screening:** mirror matches only, 100 games per level in Normal and Hard. Deeper
  defenders (y 850–880) and deeper wings did best.
- **Remeasure:** the 16 best were measured again with 400 games per level, all three levels,
  but the run stopped partway. Complete results follow.

| Layout: wing x, y · defender x, y | Easy points / reply | Normal points / reply | Hard points / reply |
| --------------------------------- | ------------------: | --------------------: | ------------------: |
| 175, 660 · 220, 880               |         51.0 / 1.8% |           51.4 / 3.2% |         51.2 / 5.6% |
| 195, 690 · 250, 850               |         47.5 / 4.0% |           48.2 / 6.2% |         53.2 / 1.9% |
| 195, 660 · 235, 850               |         49.1 / 4.8% |           47.2 / 9.5% |         50.0 / 1.5% |
| 195, 630 · 235, 850               |         46.0 / 3.8% |           51.4 / 6.2% |         54.5 / 5.6% |
| 95, 720 · 220, 880                |         50.5 / 0.8% |           46.0 / 1.4% |         47.8 / 9.9% |
| 95, 720 · 235, 850                |         49.6 / 1.6% |           45.1 / 3.2% |         47.2 / 6.2% |
| 95, 720 · 205, 880                |         45.8 / 2.8% |           45.0 / 4.4% |        41.9 / 10.4% |

None of these games had a direct goal from kick-off.

**Validation of the two best.** Both layouts keep at least 76 units between cap centres for
every integer offset from −12 to +12. Each one played every other formation with 400 games per
level, both kick-off orders, and its mirror match with 600 games per level. The table gives
Balanced's points averaged over both kick-off orders.

| Layout              | Opponent  | Easy | Normal | Hard | All levels |
| ------------------- | --------- | ---: | -----: | ---: | ---------: |
| 175, 660 · 220, 880 | Attacking | 45.6 |   38.9 | 54.0 |       46.1 |
| 175, 660 · 220, 880 | Defensive | 45.0 |   39.7 | 48.4 |       44.3 |
| 175, 660 · 220, 880 | Diamond   | 45.2 |   43.0 | 46.8 |       45.0 |
| 195, 690 · 250, 850 | Attacking | 47.5 |   44.4 | 47.4 |       46.4 |
| 195, 690 · 250, 850 | Defensive | 47.2 |   44.2 | 38.4 |       43.2 |
| 195, 690 · 250, 850 | Diamond   | 45.9 |   39.9 | 37.5 |       41.1 |

| Mirror match, 1,800 games | Easy points / reply | Normal points / reply | Hard points / reply |
| ------------------------- | ------------------: | --------------------: | ------------------: |
| 175, 660 · 220, 880       |         50.1 / 1.2% |           49.6 / 3.4% |         50.3 / 5.0% |
| 195, 690 · 250, 850       |         47.0 / 5.1% |           48.6 / 6.0% |         52.3 / 2.8% |

**Stress scan at 470,** 295,000 kick-offs per pair, with each layout kicking off against and
defending against the four formations:

- No direct goals for either layout.
- In the straight central sweep, 106,875 shots per attacker, the ball stops 2–3 units in front
  of 175, 660 · 220, 880's line, and 21–31 in front of the other's.
- At 490 the sweep finds 22 Diamond goals against 175, 660 · 220, 880. The 47% limit still
  holds, with a margin similar to the ADR's Balanced.

**Result.** 175, 660 · 220, 880 meets ADR 0023's criteria:

- 0 direct goals.
- Every matchup is between 42 and 58 points over all levels.
- Its mirror match concedes at most 5% on the reply, and the side that kicks off scores 50.

It is still the weakest formation, at 44–46 points against each of the others. In Normal alone
it falls to 38.9 against Attacking and 39.7 against Defensive. 195, 690 · 250, 850 fails: it
scores 41.1 against Diamond. ADR 0023 adopts 175, 660 · 220, 880 as Balanced and the default.

**Repo tests (2026-12-14).** `CAPS_BALANCE=1` now runs the series and the scan with the engine
itself: `formations.balance.test.ts` and `kickoff.scan.test.ts` in `apps/bot-games/src/caps`. They
take about 4.5 minutes. The series plays 200 games per level and order, and 600 per level for the
Balanced mirror. Its seeds differ from the bench's, and it agrees with it.

| Matchup, all levels, both orders | Points for the first |
| -------------------------------- | -------------------: |
| Balanced vs Attacking            |                 46.5 |
| Balanced vs Defensive            |                 43.5 |
| Balanced vs Diamond              |                 45.2 |
| Attacking vs Defensive           |                 44.2 |
| Attacking vs Diamond             |                 44.7 |
| Defensive vs Diamond             |                 48.3 |

- **Balanced mirror:** the side that kicks off scores 50.2, 48.5 and 52.8 points in Easy,
  Normal and Hard, and concedes 1.8%, 3.2% and 5.0% of kick-offs on the reply.
- **Scan:** no direct goals in 472,000 kick-offs and 174,408 straight central shots. The
  closest the ball stops is 7 units in front of Balanced's line.
- **Attacking against Defensive** scores 44.2 here and 49.6 in the external run. Both are
  within the criteria; the gap is larger than sampling noise alone explains, so it is worth a
  look if Attacking feels weak in play tests.

## Bot validation before F3

**2026-12-14 · Automated checks passed.** The [bot](../games/cap-football.md#bot) uses the
v1 physics and database schema. The three levels are available in private, group and inline
invitations. Physical Telegram checks are tracked separately below.

### Balance and timing

The original pre-F3 suite used the earlier bot profiles. It created 50 different mid-game positions using legal shots independent of the bot strategies.
Each position is played twice with the same seed and swapped levels. Hard gets up to
340 attempts per shot for reproducibility. Each win scores one point and each draw scores
half a point. Both pairings must reach 60 points separately.

| Higher level vs lower level | Wins | Draws | Losses | Points out of 100 |
| --------------------------- | ---: | ----: | -----: | ----------------: |
| Normal vs Easy              |   99 |     1 |      0 |              99.5 |
| Hard vs Normal              |   99 |     0 |      1 |                99 |

| Pairing        | Level  | Shots | Ball moved or goal | Own goals | Goals from kick-off |
| -------------- | ------ | ----: | -----------------: | --------: | ------------------: |
| Normal vs Easy | Normal |   842 |                740 |         0 |               10/25 |
| Normal vs Easy | Easy   |   809 |                533 |        31 |                1/83 |
| Hard vs Normal | Hard   |   315 |                314 |         0 |               30/30 |
| Hard vs Normal | Normal |   266 |                253 |         1 |               21/99 |

In another 20 games per pairing starting at kick-off, the higher level won all 20 in
each pairing. Hard scored on 15 of 15 kick-offs in those games. A human who scores on
every kick-off can still win 2–1 in three shots. These results measure the bots against
each other. How the difficulty feels to a person remains a device check.

With the live time budget on Node 24.19.0, 50 complete Hard decisions took 49.82 ms at
the median and 49.99 ms at the 95th percentile. The slowest took 70.51 ms. The budget
is checked between shots, so elapsed time can exceed 50 ms under load.

### Automated integration

- `pnpm format:check` and `pnpm check` passed. All 20 tasks succeeded, including 705
  tests. The balance test ran separately. The bot workspace passed 268 tests with a
  fresh isolated Supabase instance and polling stopped.
- Real handlers with a simulated Telegram transport covered private, group and inline
  invitations, level selection by the creator, duplicate taps and a race with Join.
  Signed local requests checked 401, 403 and concurrent 200/409 responses. The database
  recorded both moves in order and only the human shot on a winning turn. The rematch
  retained Hard and the human's first turn. Two-player rematches still alternate.
- Playwright Chromium and WebKit with iPhone 15 emulation each matched 13/13 reference
  shots. Using a synthetic local identity, both browsers exercised all three levels
  through the Mini App, signed API and private Realtime channel. The ring appeared once
  on the correct cap, locked input and lasted 511–514 ms on screen for a 500 ms timeline.
  Delaying the HTTP reply by 1.3 seconds let Realtime arrive first. Chromium also
  completed a 2–1 game against Hard with no extra reply.
- A second Chromium run against the compiled test app forced a 409 and a failed refresh.
  Input stayed locked until **Refresh match** succeeded. A lost HTTP response after the
  save still produced one highlight through Realtime. Resuming during the highlight
  cleared it and showed the saved 1–1 score without a replay.
- Delaying the first refresh by 750 ms reproduced a cancelled pull during channel
  setup. Repeating the interaction after the fix kept the power meter visible and
  the shot scored. A corrected position still replaces the board.
- The Telegram Bot API identified the test bot, confirmed inline mode and listed
  `/caps` in the private and group command menus. The test server started in polling mode.

### Telegram device checks

Use one account and the test Mini App over HTTPS. Record OS and Telegram versions,
scores, number of shots and any differences in ease of play. A browser emulator
cannot verify the Telegram gestures, haptics or device connection.

| Device | Easy    | Normal  | Hard    | Same-level rematch | Background and resume |
| ------ | ------- | ------- | ------- | ------------------ | --------------------- |
| iPhone | Pending | Pending | Pending | Pending            | Pending               |
| Mac    | Pending | Pending | Pending | Pending            | Pending               |

- In private, send `/caps`, choose **Play vs bot**, choose the level and open the game.
  Check one highlight per reply, the order after a goal, input after the reply and the
  final message. Try touch on iPhone and a mouse or trackpad on Mac.
- Check that the human starts the rematch and a new invitation permits a different level.
  Split a test group invitation and an inline invitation between devices.
- Confirm authenticated updates and the current position when resuming a game.

## Original two-player validation

**2026-12-13 · Device checks pending.** Local working tree on `codex/cap-football-v1`
based on `f2a0080`. The [game page](../games/cap-football.md) describes the rules.
The SHA-256 prefix of `physics.ts` is `7c803d2cba9d` and that of `golden.json` is
`8fe8ca0d58a7`. Repeat the reference checks if either changes.

### Local results

| Check           | Result                                                                                                                                                                                                                                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository      | `pnpm format:check` and `pnpm check` passed. All 20 tasks passed, including 686 tests across the workspaces.                                                                                                                                                                                                                                                  |
| Database        | Applied all migrations to a separate disposable local Supabase project. Regenerating database types produced no changes. All 12 database suites ran.                                                                                                                                                                                                          |
| Bot             | `pnpm --filter @xesmona/bot-games test` passed all 262 tests. Run this with the polling server stopped. Its clock worker can flag a deliberately expired test game before the test calls `flagGame`.                                                                                                                                                          |
| Telegram API    | The test bot was running in polling mode with inline mode enabled. Command menus for private and group chats included `/caps`.                                                                                                                                                                                                                                |
| Invitations     | Stubbed Telegram transport with real handlers, signed API requests and local Supabase. Both group and inline challenges led to a 2–1 score, a final message and a rematch with the other starter. The private command returned a button with `switch_inline_query` set to `caps`.                                                                             |
| Concurrency     | Two submissions at one version returned 200 and 409. Only one move was stored. A spectator could read the state but received 403 on a move and permission denied on the private channel.                                                                                                                                                                      |
| Realtime        | Two simulated players received matching boards rotated 180°. A move through the local preview proxy returned exactly the state received on the private WebSocket.                                                                                                                                                                                             |
| Playback        | A goal submitted at kick-off left the displayed score at 0–0 until the ball crossed. Confirmations did not replay the shot. Queue tests cover gaps, late replies, rematches and authoritative corrections.                                                                                                                                                    |
| Recovery        | In Chromium, forced 409 plus failed refresh with and without Realtime restored the confirmed board. **Refresh match** recovered without reopening. Dropping the HTTP answer after saving preserved a broadcast confirmation or recovered by reading the game. A simulated return to the foreground caught up with a missed winning goal without replaying it. |
| Development lab | All 13 reference shots matched Node exactly in Playwright Chromium at desktop size and WebKit with iPhone 15 emulation. Compared all coordinates, step counts, goal steps and scorers, including the two-post bounce. The production bundle excludes the lab and mock launch data.                                                                            |

Two automated browser rounds used the same three kick-off shots, one goal per shot.
Blue won the first 2–1 and Orange won the rematch 2–1. Neither reached the limit.
The database recorded 25.6 s and 284.5 s respectively between the first and last shot.
Those intervals include pauses for fault injection and inspection. Keep two goals and 60 shots
until we have human match data. In particular, check how readily people can repeat a scoring
shot from the starting formation.

### Performance on Node 24.19.0

Extended the seeded sequence in `physics.test.ts` from 500 to 5,000 near-full-power shots,
resetting the formation after each goal. For the two cases below, timed 500 runs of
`simulate` without animation frames or network traffic. These numbers measure the sampled
positions on this development machine. They give no upper bound for other hardware or inputs.

| Sample                | Steps at 120 Hz | Pieces with changed positions |   Median | 95th percentile |
| --------------------- | --------------: | ----------------------------: | -------: | --------------: |
| Most pieces displaced |             141 |                            10 | 0.113 ms |        0.142 ms |
| Longest shot          |             197 |                             2 | 0.155 ms |        0.192 ms |

### Two-player device run with the test bot

The temporary HTTPS endpoint served the app and JavaScript. Unauthenticated session and
WebSocket requests returned 401 and 403 respectively. The signed API and private channel
were exercised through the local proxy. Authenticated access over the tunnel remains open.

Use two accounts and a private test group. Follow the [local Telegram setup](../../README.md#testing-the-mini-app-inside-telegram)
with the **test** bot, a development build and local Supabase. For an existing Mini App,
edit its HTTPS URL in BotFather under `/myapps`. Keep the `/apps/games/` suffix. The same
origin must proxy `/api` and `/realtime/v1`. A health check alone cannot verify an
authenticated WebSocket through the tunnel.

| Device | Model   | OS version | Telegram version | Reference shots | Gestures and haptics |
| ------ | ------- | ---------- | ---------------- | --------------- | -------------------- |
| iPhone | Pending | Pending    | Pending          | Pending         | Pending              |
| Mac    | Pending | Pending    | Pending          | Pending         | Pending              |

- [ ] Open the test Mini App with `?startapp=caps_lab`. Tap **Check reference shots** on both devices. Expect **13 / 13 match Node**. Record any differing shot and step.
- [ ] Check the 46% hint at the start and after goals, then full power on the next turn. Try soft, medium and full power from each side, both corners and the keeper. Check 48 px full pull, 40 px side margins and 24 px pick radius. Try a tap, returning to the cap and interrupting the gesture. Check that the view stays open and the turn is preserved.
- [ ] Try both `/caps` in the group and an inline challenge. **Join** and **Play vs bot** should be available on the invitation.
- [ ] Accept with the second account. Verify own goal at the bottom, alternate turns, matching positions after rotation and a single replay. Check the score, feedback where supported and the next kick-off after each goal.
- [ ] Leave the second device in the background for a shot, check the group turn reminder and return. Confirm the latest board. Check that both players receive fresh moves through the tunnel.
- [ ] Finish the match, inspect the edited message, tap **Rematch** and verify the other player starts. Record elapsed time, number of shots, score and whether the 60-shot limit was reached for each match.

Android and Windows reference checks, the final name, cloud migration and deployment
belong to release preparation. Recovery in Four in a row, Walls, Wall Race and Dots and
boxes remains a separate follow-up.
