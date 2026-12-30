# Plan: Cap Golf

Status: in production since 2026-12-30
([PR 36](https://github.com/josemn24/xesmona-telegram/pull/36)), for two people or against the bot, on six holes. What is
left is to learn from real matches: the [open questions](../games/cap-golf.md#open-questions) and the points without a
tick [below](#done-when).

The rules and how the numbers were chosen are in [cap-golf.md](../games/cap-golf.md). It is the third game on the
[shared physics](caps-shared-physics.md) and the [shared slingshot](caps-shared-slingshot.md), after Cap Football and
[Cap Sumo](cap-sumo.md).

## Done

- **A first version without a ball,** with three holes and a bot, replaced
  [because it felt like a race](../games/cap-golf.md#why-a-ball).
- **Engine,** `packages/games/src/cap-golf/`: the six holes as data, their physics on `discs`, the rules, and recorded shots.
- **Screen,** `apps/miniapp-games/src/cap-golf/`: the board, the replay with rolling balls, the match and a Lab. The queue
  of shots is `slingshot/playback.ts`, shared with Cap Sumo.
- **Chat and database:** `/golf`, its messages, and the migration `20261229113243_cap_golf.sql`, which didn't change with
  the ball.
- **A random hole for each round,** never the last round's again: `drawHole`, and `rematchState`, which any engine can
  define for a rematch that depends on the round before.
- **The bot,** with [three levels](../games/cap-golf.md#bot) that meet the goals between bots.
- **Browser tests,** `golf.browser.ts`, and a Lab for two phones, `lab.ts`, both in `apps/video-capture`.

## 1. The holes and the rules

The six holes stay (decided 2026-12-29). About 10 matches with another person on a phone would answer the [open questions](../games/cap-golf.md#open-questions) about the rules. If the
numbers change, repeat the simulations and the bot's balance, and record the shots again. Matches save
their hole by its place in the list, so taking one out needs care with the matches already saved.

## 2. Telegram

It works well with the test bot (2026-12-29). Which of these cases were covered isn't recorded:

With the test bot and two accounts, on iPhone and Android: a whole match, a rematch on another hole, a piece in the water, the other's
ball holed, the last shot, a match and a rematch against the bot, from a group and inline, closing and reopening, and the result in the chat.

## 3. The bot, against people

About 5 matches at each level on a phone, and the time of Hard's shot on the server, which should be under 500 ms.

- Can Easy be beaten the first time, and does Hard still make mistakes?
- Do its shots look like a person's?

## 4. Release

Done on 2026-12-30: the migration was applied, then PR 36 was merged, and the bot answers well on the server.

The migration goes first, then the code ([deploy.md](../deploy.md)). If `BOT_GAMES_ANNOUNCED` isn't set in production,
the game is shown to everyone as soon as it is deployed. **To undo it,** hide it with `BOT_GAMES_ANNOUNCED`. Don't remove
the type from the database while there are saved matches.

## Done when

- [ ] The page has the final numbers.
- [x] The three bot levels meet the goal.
- [ ] A person has played every level on a phone.
- [ ] Hard's shot takes under 500 ms on the server. The bot answers well there, but its time wasn't measured.
- [x] The drag test passes in Chromium and WebKit, for the three games.
- [x] `pnpm check` passes in CI, database tests included.
- [ ] The check in Telegram passes on both phones.

## Out of scope

Competitive mode, choosing the hole of a match, moving obstacles and slopes.
