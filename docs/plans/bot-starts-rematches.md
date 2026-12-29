# Plan: the bot starts every other rematch

Status: A–C built (2026-12-29) on `feature/bot-starts-rematches`, and tried in Telegram with the test
bot. Still to do: CI and the release.

## Context

Between two people, who starts alternates each round. Against the bot the person always starts
([ADR 0005](../adr/0005-play-vs-bot.md)), so they always play the same side. This makes both modes follow
one rule:

- The person starts round 1, as today.
- In each rematch the other side starts: the bot in rounds 2, 4, 6… and the person in 3, 5, 7…
- As between two people, the result, who taps Rematch and an expired round change nothing.

It applies to every game with a bot. In Rock, paper, scissors both choose at once, so only the message
stays as it is. Competitive games are never against the bot and have no rematch.

**It will be a bit harder:** in even rounds the person loses the advantage of starting, most of all on
Hard. Round 1 doesn't change, and each new game lets them pick the level.

**No migration.** `save_game` already accepts moves with a new round.

```
A  The rule and the bot's opening    packages/games, apps/bot-games    —
B  Showing the bot's first shot      apps/miniapp-games                —
C  Docs                              docs                              needs A, B
D  Checks and release                all                               needs A–C
```

B can be built first: until A ships, no match against the bot opens with its shot.

## How the work is delivered

Branch `feature/bot-starts-rematches`, from `main`, one commit or more per part, each passing
`pnpm check` with the database tests against the local Supabase. One pull request: A without B would
show the caps already moved in Cap Football and Cap Sumo.

## A. The rule and the bot's opening

**`packages/games/src/engine.ts`:** `startingSeat(round)` is seat 0 in even rounds and seat 1 in odd
ones, counting from 0. It loses its `mode` argument, so the compiler finds every caller: the chat texts,
the tic-tac-toe keyboard, `GameShell` and three game screens. They already put the starting seat first
and colour by it, so nothing else in them changes.

**`apps/bot-games/src/games/turns.ts`:** the loop in `nextTurn` that plays the bot's replies becomes a
function, used by both `nextTurn` and a new `nextRound`. It keeps the `MAX_BOT_MOVES` limit and the
injected `rng`.

**`apps/bot-games/src/games/invitations.ts`:** the Rematch handler saves the new round and the bot's
opening together, as one change, with `statePublic` worked out on the state after the opening. Two taps
at once stay safe: the second one loses on the version.

The bot opens only when the game waits on it alone, `awaitingSeats` being just its seat:

| Game                                                                   | What happens when the bot starts                                                                                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Tic-tac-toe, Four in a row, Walls, Wall Race, Dots and boxes, Cap Sumo | The rematch is saved with the bot's first move                                                                                        |
| Cap Football, Sink the Fleet                                           | The setup opens as today. The person's choice, the bot's choice and the bot's first shots are one save, which `nextTurn` already does |
| Rock, paper, scissors                                                  | The round opens with no hands. The bot answers the person's, as today                                                                 |

Rock, paper, scissors has no `awaiting`, so `awaitingSeats` would name only the bot. It gets one: the
seats still to choose. After a tie in a round the bot starts, it chooses again in the same save, so
the message shows it as ready (✅) before the person. Its hand stays hidden, so nothing else changes.

Checked on 2026-12-29 by running `nextTurn` on rounds started by the bot: in Cap Football and Sink the
Fleet the person's choice, the bot's and its first shot came out as one save, with the turn back on the
person.

**Openings vary, except in three games.** 20 first moves per level, sampled on 2026-12-29:

| Game                    | Easy   | Normal       | Hard              |
| ----------------------- | ------ | ------------ | ----------------- |
| Four in a row           | Varied | Varied       | Always the centre |
| Walls, Wall Race        | Varied | Always ahead | Always ahead      |
| Tic-tac-toe, Dots, Sumo | Varied | Varied       | Varied            |

Those are sensible first moves and the person's reply still changes the game, so they stay. The slowest
opening took about 250 ms (Hard in Walls and Wall Race), the budget a move already has.

Tests:

- `startingSeat` over several rounds.
- `nextRound`: a move from the bot in the six games of the first row, none in the other three, and
  none when the person starts.
- `nextTurn` with the bot starting: after the person's formation or fleet, the bot chooses and shoots in
  the same save, and the turn ends on the person.
- Rock, paper, scissors with seat 1 starting, a tie included.
- Database: a rematch against the bot saves the round and its first move with the right round, seat and
  version, two taps at once save it once, and the next rematch waits for the person.
- To update, because they fix the old rule: `tic-tac-toe/engine.test.ts`, `caps/game.test.ts`,
  `cap-sumo/game.test.ts` and `caps/handlers.db.test.ts`.

## B. Showing the bot's first shot

Only Cap Football and Cap Sumo animate shots. Today both `playback.ts` would jump to the board after
the bot's first shot, for three reasons: the first snapshot has no clip, a new round drops the queue, and
in Cap Football the setup's empty pitch doesn't match the board the shot started from.

In both files, `enter(snapshot)` replaces `open` where a board is first seen:

- **When:** the game is against the bot and in play, one shot has been taken, and the bot took it.
- **What:** `shown` is the board before the shot, rebuilt from `last.before` with no shots, no score and
  the bot's turn. The queue holds that shot, marked as the bot's, so its cap is highlighted first.
- **Otherwise** it is the same as `open`.

It is used in four places:

| Where                                                   | Games        |
| ------------------------------------------------------- | ------------ |
| Opening the Mini App                                    | Both         |
| A rematch while the Mini App is open, live or on return | Both         |
| The setup ending with the bot's shot already taken      | Cap Football |
| Coming back to a setup that ended meanwhile             | Cap Football |

**The refresh on connecting must not cut it.** Realtime asks for a fresh snapshot as soon as it
connects, and today a refresh drops any clip. A refresh with the same round and version as the opening
clip's target keeps it playing. Other clips behave as today, which a test fixes.

Reopening the Mini App before replying plays the shot again. That is intended: it shows what the bot did.

The person can't shoot until the clip ends, as in any other shot. The other games show the bot's first
move on the board at once; Walls and the rest need no change.

Tests, for each game:

- Opening on the bot's first shot plays it once and ends exactly at the saved board.
- The first refresh doesn't cut it or start it again; a newer version does replace it.
- A rematch received live plays it. A match between two people, a person's first shot and a match past
  its first shot don't.
- Cap Football: from the setup to the kick-off and the shot, on confirming the formation.
- Every other `playback.test.ts` case passes unedited.

## C. Docs

- **ADR 0005:** the rematch line, with the date and the reason. It is a change of decision, so the old
  rule stays mentioned.
- **`docs/games/`:** README, tic-tac-toe, dots and boxes, Cap Football and Cap Sumo, which say the person
  always starts.
- **Cap Sumo's balance:** the platform shrinks after an even number of shots, so whoever starts second
  shoots last before it. Until now that was always the bot; it will alternate. The note under the table
  that says the bot never starts goes.
- **Comments** that give the old rule, in `engine.ts` and `cap-sumo/Lab.tsx`. The Lab itself doesn't
  change.

## D. Checks and release

- `pnpm check`, database tests included.
- Neither `Pitch.tsx`, `Platform.tsx`, `caps/aim.ts` nor `slingshot/` should change. If one does, run the
  [drag test](../../apps/video-capture/README.md#the-drag-test) in Chromium and WebKit.
- In Telegram with the test bot, on iPhone and Android, three rounds of every game against the bot. In
  each: who is first in the chat, the colours, and who starts. In the two caps games also watch the bot's
  first shot, with the Mini App closed and with it left open during the rematch.
- Play a few even rounds on Hard in Four in a row and Cap Sumo, to see whether they feel unfair.

**Rounds in progress when it is deployed.** A rematch against the bot that the person already started
will list the bot first, and in tic-tac-toe, Four in a row, Dots and boxes and Sink the Fleet the colours
or marks swap. Turns and results aren't affected, and it ends with that round. We accept it: avoiding it
would mean storing who started.

**To undo it,** revert the pull request. There is nothing to undo in the database, and rounds in progress
get the same passing mismatch.

## Done when

- [ ] In every game against the bot, except Rock, paper, scissors, the bot starts rounds 2 and 4 and the
      person rounds 1 and 3.
- [ ] The bot's first shot is seen in Cap Football and Cap Sumo in all four places above.
- [ ] Matches between two people and competitive games behave as before.
- [ ] `pnpm check` passes in CI, and the check in Telegram passes on both phones.

## Out of scope

- Who starts in competitive games ([ADR 0019](../adr/0019-competitive-mode.md)).
- Letting the person choose who starts, or a random start.
- More varied openings, or changing the levels.
- Animating the bot's first move in the other games.
