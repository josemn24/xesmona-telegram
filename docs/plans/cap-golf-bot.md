# Plan: a bot for Cap Golf

Status: in progress, on `feature/cap-golf`. Parts A to C are built (2026-12-29); D is pending. It is part E of
[Cap Golf's plan](cap-golf.md), in detail.

## Context

Cap Golf ([rules](../games/cap-golf.md)) is only for two people. This adds **Play vs bot** with Easy, Normal and
Hard, as [ADR 0005](../adr/0005-play-vs-bot.md) asks of every game.

**Most of it is already there.** The invitation, the level buttons, saving the bot's shots with the person's and the
rematch all follow from the engine having a `chooseMove`. The Mini App already plays several shots from one
save, highlights the bot's cap and shows its first shot when it starts the round. The database takes any game against
the bot, so there is **no new migration**.

**What is new is finding the way.** Aiming straight at the hole gets stuck behind walls and water, so the bot needs to
know how far the hole is by the way round.

```
A  The bot                    packages/games
B  Chat texts and API         apps/bot-games                         needs A
C  Labs and browser tests     apps/miniapp-games, apps/video-capture needs A
D  Balance, play test, docs   all                                    needs A, B, C
```

One commit or more per part. As soon as the engine has a bot, invitations offer it, so the test that says there is
none changes in A's commit, not in B's.

**The match between two people in Telegram** is still pending. The bot doesn't need to wait for it, but if it changes
the holes or the strength, repeat the balance run in D. The route maps are worked out from the holes and follow them.

## The levels

All three try shots with the real physics, and prefer the one that ends nearest to the hole by the route map.
A shot that goes in is the best. They differ in how many they compare, how they choose and how well they aim.

| Level  | Directions × powers   | How it chooses                                                 | Aim error | Strength error |
| ------ | --------------------- | -------------------------------------------------------------- | --------: | -------------: |
| Easy   | 60 at random from 245 | The one that ends nearest                                      |      ±10° |           ±20% |
| Normal | All 245: 48 × 5       | The one that ends nearest                                      |       ±8° |           ±15% |
| Hard   | All 438: 72 × 6       | Of its 12 nearest, the best on average over 8 tries with error |       ±6° |           ±12% |

- The counts include a shot straight at the hole at each power. Powers: 150, 300, 450, 650 and 1,000; for Hard, 150,
  300, 450, 600, 800 and 1,000.
- The errors are uniform and are added after choosing. Only the server draws them; clients replay the saved shot.
- **Hard's tries with error** are what makes it careful: it avoids the shot that is perfect but ends in the water if it
  is slightly off.
- **No level tries to spoil the other's position.** In simulations that
  [gained nothing](../games/cap-golf.md#why-these-holes). They do take the other cap into account, because it is in the
  simulated shot.

### Already tried

A throwaway prototype on the real engine and holes, 600 matches a pair, both taking turns to start. Points are per 100
matches for the first one, with a 95% margin of about 4 at most:

| Match                                   | Points | Goal    | Draws |
| --------------------------------------- | -----: | ------- | ----: |
| Normal against Easy                     |     70 | 65–80   |   11% |
| Hard against Normal                     |     74 | 65–80   |   14% |
| Hard against Easy                       |     90 | Over 80 |    9% |
| Hard against itself without the 8 tries |     59 | –       |   17% |

Shots per hole, each level against the one next to it:

| Level  | Bridge | U-turn | Alley |
| ------ | -----: | -----: | ----: |
| Easy   |    3.1 |    4.3 |   2.9 |
| Normal |    2.4 |    3.7 |   2.6 |
| Hard   |    1.8 |    3.2 |   2.1 |

- **Aim separates the levels most.** With ±3°, Hard took 1.1 shots on the bridge and won 87 points against a Normal
  with ±6°. That is why it isn't more accurate.
- **Speed is fine.** On a Mac with eight runs at once, a shot took under 10 ms on average and 151 ms at worst. Hard
  simulates at most 534 shots a turn, so 9 turns in one save are at most about 4,800. Not measured on the server.
- **Never stuck:** every match ended and every place reached was on the route map. The 8-shot limit was reached on
  about 1 hole in 100.
- **The longest run by one player was 9 shots,** the most possible.
- These are bots against bots. They say the levels are apart, not that Easy is easy for a person.

## A. The bot

New `packages/games/src/cap-golf/ai.ts`, with `chooseMove` added to the engine in `index.ts`, whose comment says there is
no bot.

- **The route map:** for each hole, the distance to the hole from every point of a 20-unit grid where a cap can rest
  (`canRest`), moving in 8 directions. It takes a few milliseconds a hole, so it is worked out the first time it is
  needed and kept. Mini Apps import the engine too, so it must not run on import.
- **Between grid points,** the distance is the shortest through the four around it. If none can be reached, it is
  larger than any real one, so that shot is the last choice.
- **A step of the grid can't cross a wall:** `canRest` keeps caps 40 units from the wall's line, on both sides. A test
  checks it on every hole, because the first throwaway bot got stuck there on the U-turn.
- **Trying a shot** uses `simulate` from the cap's place, or from `teeFor` if it is its first. A cap that comes back from
  the water is as far as before, and one with no place yet counts from the tee.
- **One list of candidates and one score** for the three levels. Only a table of settings changes.
- `Math.cos` and the like are allowed here, unlike in `physics.ts`: only the server runs it, and the shot is saved as
  integers (ADR 0022).

Tests in `ai.test.ts`, with the physics counted as in Cap Sumo's:

- Legal, repeatable shots at every level and from both seats, all through `playMatch`, without changing the state.
- From the tee, with the tee taken, playing on alone, and with the eighth shot.
- Refuses to shoot for the seat that isn't to shoot.
- Holes a cap that is close, with no error, at Normal and Hard.
- Never stuck: from the tee and from other places on every hole, alone and at every level, it finishes within a set
  number of shots with no error.
- The route map goes round the long wall, by the bridge and into the alley, and is finite wherever a cap can rest.
- Hard doesn't choose a shot that ends in the water with a small error when there is a safe one.
- A limit on the shots simulated per turn: 60, 245 and 534. Counted, not timed, so it can't fail on a slow machine.
- A short seeded series in which each level beats the one below. The full balance run stays out of CI.

Then break the bot on purpose, for example the map, the error and Hard's tries, and check that a test fails each time.

### Result

Built on 2026-12-29, with the settings above unchanged. Points per 100 matches for the first one, with a 95% margin of about
4 for the first column (600 matches) and 6 for the others (300):

| Match               | Taking turns to start | The first one always starts | It never starts |
| ------------------- | --------------------: | --------------------------: | --------------: |
| Normal against Easy |                    79 |                          75 |              78 |
| Hard against Normal |                    72 |                          76 |              69 |
| Hard against Easy   |                    92 |                          93 |              90 |

- Normal does a little better than the prototype's. The likely reason is that, of several shots that go in, it now takes
  the one straight at the hole.
- A turn took 84 ms at worst on a Mac, with six runs at once. The server is still to be measured (part D).
- Six deliberately broken bots each fail a test.

## B. Chat texts and API

`apps/bot-games/src/cap-golf/game.ts` already writes the level beside the bot's name and "The bot wins! 🤖", without tests.

- `game.test.ts`: the invitation offers the bot, in groups and inline, and still no competitive mode; the messages with a
  level and with the bot winning.
- `api.db.test.ts`, against the bot: a shot and the reply are saved together; when the person finishes the hole, the bot
  finishes it alone in the same save, with all its shots in `recent`; it doesn't shoot once the match is over; and it
  takes the first shot of the second round.

## C. Labs and browser tests

- **`?golfLab=1`:** a choice of bot level for Orange, as in Cap Sumo's Lab. The bot plans with the default numbers, even
  if the sliders say otherwise.
- **The Lab for phones** (`apps/video-capture/src/lab.ts`): the real bot, with a level to choose, instead of the simple
  opponent. `lab-rival.ts` and its line in the README go.
- **`golf.browser.ts`:** one match with the real bot. The stand-in that nudges its cap stays, because it is what
  guarantees 9 shots in one save.
- The match screen shouldn't need changes. If the play test says the wait is too long, see D.

This part doesn't touch how a cap is pulled, but the whole drag test still runs in Chromium and WebKit, one after
the other because they share a port.

### Result

B and C were built on 2026-12-29. The bot's first shot of a rematch is tested in `turns.test.ts`, with the other games.

- A script played the start of a match in both Labs, against each level, in Chromium: no errors. In one of them
  Hard holed the bridge from the tee with the first shot of the match. Watch in the play test how that feels.
- In the browser test, the real bot finishes the last hole alone in several shots.
- The match screen didn't need changes.

## D. Balance, play test and docs

- **Balance** on the final code, 600 matches a pair or more, with the pairs in parallel. Also with the first one never
  starting, and always.
- **Speed on the server:** the longest save, 9 Hard shots, in the container or at Railway's CPU limit. Goal: under
  500 ms. If it doesn't fit, cut Hard's tries first.
- **Play test:** at least 5 matches at each level on a phone. Questions:
  - Can Easy be beaten the first time, and does Hard still make mistakes?
  - Is it dull to watch the bot finish a hole alone? Up to 8 shots, each with half a second of highlight. If so,
    shorten the highlight after the first shot of a run.
  - Do its shots look like a person's, or strange?
- **In Telegram:** a match against the bot and its rematch, from a group and inline, with the bot playing on alone.
- **Docs:** a Bot section in `cap-golf.md` and its status, the catalogue, the overview and part E of
  [the plan](cap-golf.md).

## Done when

- [ ] The three levels meet the goals, and the page has the final numbers.
- [ ] A person has played every level on a phone.
- [ ] The longest save takes under 500 ms on the server.
- [ ] The drag test passes in Chromium and WebKit, for the three games.
- [ ] `pnpm check` passes in CI, database tests included.
- [ ] A match against the bot and its rematch work in Telegram, from a group and inline.

## Out of scope

- Competitive mode, which is never against the bot.
- Changing the rules, the holes or the strength.
- Spoiling the other's position on purpose, or planning two shots ahead.
