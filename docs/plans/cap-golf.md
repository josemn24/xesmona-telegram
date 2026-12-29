# Plan: Cap Golf

Status: in progress, on `feature/cap-golf`. Two people can play it (2026-12-29). Each round
draws its hole. Next is choosing which holes stay, then a check in Telegram, and the bot opponent.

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
- **Browser tests,** `golf.browser.ts`, and a Lab for two phones, `lab.ts`, both in `apps/video-capture`.

## 1. Settle the holes and the rules

Matches on each of the six holes, in the Labs, to choose which stay. About 10 of them with another person on a phone, for the [open questions](../games/cap-golf.md#open-questions). If the
numbers change, repeat the simulations and record the shots again. Until then `/golf` draws from all six. Matches save
their hole by its place in the list, so taking one out needs care with the matches already saved.

## 2. Telegram, between two people

With the test bot and two accounts, on iPhone and Android: a whole match, a rematch on another hole, a piece in the water, the other's
ball holed, the last shot, closing and reopening, and the result in the chat.

## 3. The bot opponent

Easy, Normal and Hard, as [ADR 0005](../adr/0005-play-vs-bot.md) asks of every game. The invitation, the levels and the
rematch follow from the engine having a `chooseMove`, and the screen already highlights the bot's cap.

- It tries shots with the real physics, and has to value **where its cap ends** and not only its ball. The throwaway bot of
  the simulations is a start: how far the ball is, plus how well the cap lies behind it.
- It has to play every hole, and find its way round a wall: the straight distance to the hole isn't enough there.
- The levels differ in how many shots they try, and how well they aim.
- Goal, as for the other caps games: 65–80 points for each level against the one below, and over 80 for Hard against Easy.
- Tests: legal and repeatable shots, a ball that is there to be holed, and a limit on the shots simulated, counted instead
  of timed.
- With it, a Lab against the bot, and its time on the server.

## 4. Release

The migration goes first, then the code ([deploy.md](../deploy.md)). If `BOT_GAMES_ANNOUNCED` isn't set in production,
the game is shown to everyone as soon as it is deployed. **To undo it,** hide it with `BOT_GAMES_ANNOUNCED`. Don't remove
the type from the database while there are saved matches.

## Done when

- [ ] The page has the final numbers.
- [ ] The three bot levels meet the goal.
- [ ] The drag test passes in Chromium and WebKit, for the three games.
- [ ] `pnpm check` passes in CI, database tests included.
- [ ] The check in Telegram passes on both phones.

## Out of scope

Competitive mode, choosing the hole of a match, moving obstacles and slopes.
