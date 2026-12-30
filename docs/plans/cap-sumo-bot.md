# Plan: a bot for Cap Sumo

Status: released with Cap Sumo (2026-12-29) and working in production. The play test of every level and the
full check in Telegram aren't recorded.

## Context

Cap Sumo ([rules](../games/cap-sumo.md), [plan](cap-sumo.md)) is only for two people. This adds
**Play vs bot** with Easy, Normal and Hard, as [ADR 0005](../adr/0005-play-vs-bot.md) asks of every game.

Most of it is already there. The invitation, the level buttons, saving both shots together and the
rematch all follow from the engine having a `chooseMove`. The database already takes any game
against the bot, so there is **no migration** beyond Cap Sumo's own.

Against the bot the human always starts, so the bot always has the last shot before the platform
shrinks. Watch in the play test whether that feels unfair.

```
A  The bot            packages/games
B  Chat texts         apps/bot-games        needs A
C  The bot's shot     apps/miniapp-games
D  Checks and docs    all                   needs A, B, C
```

## The levels

All three simulate shots with the real engine, so they know about falls and the next shrink. They
differ in how many shots they compare, how far they look and how well they aim.

| Level  | Shots compared                                        | Looks ahead                            | Aiming error |
| ------ | ----------------------------------------------------- | -------------------------------------- | -----------: |
| Easy   | 16 at random from Normal's                            | Its own shot                           |          ±8° |
| Normal | Each cap at each rival and at the centre, at 3 powers | Its own shot                           |          ±5° |
| Hard   | The same with 5 powers and slightly off-centre hits   | The rival's best reply, for its 8 best |          ±3° |

**What makes a position good:** more caps than the rival, caps near the centre, and none outside the
next edge. Winning or losing the match outweighs everything else.

The error is uniform and is added after choosing, as in Cap Football. Only the server draws it, and
clients replay the saved shot.

### Already tried

A throwaway prototype on the real engine, up to 400 matches per pair, both taking turns to start. Points
are per 100 matches for the first one, with a 95% margin:

| Match               |         Points |
| ------------------- | -------------: |
| Normal against Easy |         75 ± 4 |
| Hard against Normal |         80 ± 5 |
| Hard against Easy   | To be measured |

- **Speed is fine.** On a Mac, Easy averages 0.6 ms a shot, Normal 1.6 ms and Hard 13 ms, 119 ms at worst
  with other simulations running at the same time. Not measured on the server.
- **An Easy that only aims at a nearby rival is too weak:** it lost all 400 matches to Normal.
- These are bots against bots. They say the levels are apart, not that Easy is easy for a person.

## A. The bot

New `packages/games/src/cap-sumo/ai.ts`, with `chooseMove` added to the engine in `index.ts`.

- It uses `applyMove`, so the shrink, both last caps falling and the shot limit are already right.
- The three levels share one list of candidates and one position score. Only the settings change.
- `Math.cos` and the like are allowed here: only the server runs it, and the shot is saved as integers.
- After the aiming error, a shot that loses the match at once is replaced by the one it had chosen.

Tests in `ai.test.ts`:

- Legal, repeatable shots from both seats, at every level, without changing the state.
- With one cap left, with caps on the edge and on the last shot.
- Takes a win that is there, and brings a cap in before the shrink drops it.
- Doesn't throw away its last cap when another shot is available.
- A limit on the shots simulated per move, counted instead of timed so it can't fail on a slow machine.
- A short seeded series in which each level beats the one below. The full balance run stays out of CI.

### Result

Built on 2026-12-28. Points per 100 matches on the final code, 400 matches each, with a 95% margin:

| Match               | Taking turns to start | The first one never starts |
| ------------------- | --------------------: | -------------------------: |
| Normal against Easy |                77 ± 4 |                     77 ± 4 |
| Hard against Normal |                80 ± 4 |                     75 ± 4 |
| Hard against Easy   |                93 ± 3 |               Not measured |

The bot never starts against a person, which is the second column. A Hard shot simulates at most 581
shots at the start of a match and took 159 ms at worst, with other runs at the same time. Three
deliberately broken bots each fail a test.

As soon as the engine has a bot, invitations offer it. So the two bot tests that said there was none
changed here and not in part B.

## B. Chat texts

`apps/bot-games/src/cap-sumo/game.ts`: the bot's level beside its name, and "The bot wins! 🤖".

Tests: the messages with a level and with the bot winning. A new case in `api.db.test.ts` checks that a shot and the bot's reply are
saved together, and that the bot doesn't reply once the match is over.

## C. The bot's shot in the Mini App

The queue already plays my shot and then a second one. What is missing is seeing which cap the bot
is about to use, as in Cap Football:

- `playback.ts`: a clip says if it is the bot's.
- `replay.ts`: 500 ms with the cap highlighted before a bot's shot. Every later time moves with it.
- `Platform.tsx`: the highlight.
- `CapSumoScreen.tsx`: "Bot's shot…".

Tests: my shot and the bot's reply arriving in one answer, in both orders with the broadcast; the
highlight; and that a replay still ends at the saved state. In the drag test, one match against the bot
in Chromium and WebKit, for which the stand-in backend learns to reply.

While in `replay.ts`: about 1 in 125 falling caps fades on the spot, because it is hit in the same step
it falls. Fix it here, as a commit of its own.

**In the Lab:** a choice of bot level for Orange, to try the levels without a server. This is
also the quickest way to judge them.

### Result

B and C were built on 2026-12-28. The Mini App tests and the drag test pass, in Chromium and WebKit, and a script
played a whole match in the Lab against each level without errors. It always shot at the nearest
rival, and lost all three, Easy included. That is one match a level, but watch in the play test whether
Easy is easy enough.

- The database tests pass (167), with the new case in `api.db.test.ts`, on a separate local Supabase.
- For the falling cap, `simulate` now also tells how each cap was moving as it fell. The recorded shots
  don't change.
- The Lab's bot plans with the default numbers, even if the sliders say otherwise.

## D. Checks and docs

- The balance run on the final code, both ways of starting and also with the human's seat always first.
  Goal: 65–80 points for each level against the one below, and over 80 for Hard against Easy, as in
  Cap Football.
- **Play test:** at least 5 matches at each level on a phone. Easy should be beatable the first time.
- `pnpm check` with the database tests. If another project's Supabase is using the port, a copy of
  `supabase/` with another `project_id` and other ports runs beside it.
- Docs: a Bot section in `cap-sumo.md`, and its status, the catalogue and the overview, which say there is
  no bot.

**If the strength, the shrinking or the start change after the play test between two people,** repeat the
balance run. The levels are a few numbers in one table, so retuning is short.

## Done when

- [x] The three levels meet the balance goal, and the page has the final numbers.
- [ ] A person has played every level on a phone.
- [x] The drag test passes in Chromium and WebKit, for both games.
- [ ] `pnpm check` passes in CI, database tests included. Its tests and types passed locally.
- [ ] A match against the bot and its rematch work in Telegram, from a group and from inline mode.
      A first try on 2026-12-28 worked; which of these it covered isn't recorded.

## Out of scope

- Competitive mode, which is never against the bot.
- Changing the rules, even the last shot before each shrink.
- Looking more than one reply ahead.
