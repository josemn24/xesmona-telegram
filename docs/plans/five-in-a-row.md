# Plan: Five in a row

Status: phases 1 to 3 built (2026-12-30) on `feature/five-in-a-row`, and phase 4 on `feature/five-in-a-row-telegram`, not
released. After a first try, the opening rule and the
button to place were taken out; tapping well on a phone is still to be checked. The rules and the reasons
are in [five-in-a-row.md](../games/five-in-a-row.md).

```
1  Design and board in the Lab   docs, apps/miniapp-games
2  Engine                        packages/games
3  Bot                           packages/games
4  Telegram and clock            apps/bot-games, supabase, apps/miniapp-games
```

The main risk is hitting the right cell with a finger, so the board comes first. Phases 1 to 3 reach nobody: the Lab only
exists in development. They go in one pull request, and phase 4 in another.

## 1. Design and board in the Lab

New `apps/miniapp-games/src/five-in-a-row/`:

| File         | What it has                                                            |
| ------------ | ---------------------------------------------------------------------- |
| `Board.tsx`  | The SVG board and its pointer events. It knows no rules                |
| `points.ts`  | Cells to places on the board and back. Pure, with tests                |
| `samples.ts` | Positions to start from                                                |
| `Lab.tsx`    | Two people on one device or the bot, and the aim test, at `?fiveLab=1` |

**On a phone** in the same Wi-Fi, run `pnpm --filter @xesmona/miniapp-games dev --host` and open the address it prints under
Network with `?fiveLab=1` at the end. The **aim test** asks for a stone on a random mark, over and over, and counts
the wrong ones, the ones corrected before placing, and the time. Do about 20.

**Done when:**

- [x] A game can be played to the end in the browser: tapping, sliding, a refused cell and a win. Checked at 375 px wide in
      the app's browser (2026-12-30), with a mouse and simulated touches.
- [ ] Tried on a real phone. No more than 1 wrong stone in 20.
- [x] How to place is decided: on lifting the finger, without a button (2026-12-30).
- [ ] Also at the height of the compact sheet, with clocks.

If it fails, change the gesture first: a smaller board would make draws even more common.

## 2. Engine

`packages/games/src/five-in-a-row/` with `engine.ts`, `index.ts` and tests, exported as `@xesmona/games/five-in-a-row`. The Lab
uses it.

- [x] Tests (2026-12-30): the four directions, the edges, six in a row, a full board, and moves refused.
- [ ] Two people have finished a game in the Lab.

## 3. Bot

`ai.ts` with the three levels, `search.ts` with Hard's search and `board.ts` with the board they think on. How they play and the
numbers are in [five-in-a-row.md](../games/five-in-a-row.md#bot). The Lab plays against them, also with the bot starting.

In a first version Hard won only 36 of 50 games against Normal and drew the rest: it held the balance without attacking. Counting
the rows of the player to move double fixed it.

- [x] Each level clearly beats the one below in simulated games, with both colours (2026-12-30).
- [x] The advantage of starting is measured with Hard, and the numbers in the page replaced: it is large.
- [x] Hard keeps to 100 ms, also with a crowded board. On a Mac, not on the server.
- [ ] Someone who only knows the rules can beat Easy.

## 4. Telegram and clock

- **Bot:** `apps/bot-games/src/five-in-a-row/` and its entry in `CHAT_GAMES`.
- **Mini App:** `FiveInARowScreen.tsx` with `useGame` and `GameShell`, `SCREENS` and `GAME_COMMANDS`.
- **Database:** the type in the `game_type` check and in `game_state_is_public`, with its migration.
- **Clock:** 3+2 in `TIME_CONTROLS`.
- **Admin and docs:** the name in `apps/miniapp-admin/src/format.ts`, the catalogue, the overview, `CLAUDE.md` and the commands in
  [deploy.md](../deploy.md).

- [x] Against the local database (2026-12-30): a game to its win, refused moves, the bot's reply on each level and the rematch it
      starts.
- [x] The real screen in Chromium and WebKit with a stand-in backend, at 375×667 (2026-12-30): tapping, sliding, a taken
      cell, a win, each bot level, the ready lobby and a loss on time.
- [ ] With the test bot and two accounts, on iPhone and Android: a game, a rematch with the colours swapped, closing and
      reopening, a competitive game, and a game on each bot level.
- [ ] The time per move is measured on the server.
- [ ] What to do about the advantage of starting is decided, before the competitive mode.

**Release.** The migration first, then the code. If `BOT_GAMES_ANNOUNCED` isn't set, the game is shown to everyone as soon as
it is deployed.

## Out of scope

Choosing the size, opening rules, renju's forbidden moves, and a list of moves.
