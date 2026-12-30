# Plan: Chess

Status: all five phases are built and merged to `main` (2026-12-30), in
[PR 37](https://github.com/josemn24/xesmona-telegram/pull/37) (the game, resigning and draws, and the bot) and
[PR 38](https://github.com/josemn24/xesmona-telegram/pull/38) (the clock). The points without a tick below have no
recorded result: the checks in Telegram and on phones, and the bot's time on the server. The rules are in
[chess.md](../games/chess.md) and the technical decisions in [ADR 0026](../adr/0026-chess-rules-and-state.md).

Chess was planned little by little: the board, then the rules, and the bots last, each phase leaving
something to try.

```
0  Design                      docs
1  Board in the Lab            apps/miniapp-games
2  Rules                       packages/games
3  Two players in Telegram     apps/bot-games, supabase, apps/miniapp-games
4  Endings and clock           all
5  The bot                     packages/games
```

The plan was one pull request per phase; in the end there were two. Phases 1 and 2 reach nobody: the
Lab only exists in development.

## 1. Board in the Lab

New `apps/miniapp-games/src/chess/`:

| File            | What it has                                                                              |
| --------------- | ---------------------------------------------------------------------------------------- |
| `Board.tsx`     | The SVG board. It gets the pieces, the squares to mark and who looks; it knows no rules  |
| `pieces.tsx`    | The twelve pieces, with their licence if they aren't ours                                |
| `Promotion.tsx` | The picker                                                                               |
| `squares.ts`    | Square names to places on the board, also turned, and back. Pure, with tests             |
| `selection.ts`  | What each tap does: select, change, move, ask for a promotion or clear. Pure, with tests |
| `Lab.tsx`       | Sample positions, only in development, at `?chessLab=1`                                  |

The Lab has positions to start from (`samples.ts`): the start, a capture, castling, en passant, a
promotion, a check and three about to end. In this phase their moves were written by hand; since phase 2 the engine gives them.
It can turn the board, change the theme and give the board the height of the compact sheet, and it
shows the size of a square.

To try it on a phone in the same Wi-Fi, run `pnpm --filter @xesmona/miniapp-games dev --host` and open the address
it prints under Network with `?chessLab=1` at the end.

**Done when:**

- [x] Every sample can be played by tapping, from both sides. Checked in Chromium on 2026-12-30.
- [x] The pieces and marks read well in the light and dark themes.
- [x] Tried on a real phone, and tapping is comfortable (2026-12-30).
- [ ] Also at the height of the compact sheet.

## 2. Rules

New `packages/games/src/chess/`, exported as `@xesmona/games/chess`, with `chess.js` as a dependency:
`engine.ts`, `index.ts` (Zod and the `GameEngine` object, without `chooseMove`) and tests. The Lab then uses the
engine instead of the written moves, so two people can play on one device.

Resigning, draw offers and the timeout wait for phase 4: until then their moves are refused. The state has
their fields from the start, so no saved game needs converting.

Tests:

- Move counts in the known positions, to the depths in the ADR if they stay fast enough for CI.
- Castling refused through check, en passant only at once, a pinned piece, each promotion.
- A promotion without its piece, and one on another move, are refused.
- Each ending: mate, stalemate, third repetition, 50 moves, too few pieces. Mate on the 50th move wins.
- Repetition works on a state saved and read as JSON at every move, and a capture starts the count again.
- Random games always end or stay legal, and the input isn't changed.

**Done when:**

- [x] The tests pass, and the engine with `chess.js` is close to the size measured: 13.4 kB with gzip, without
      Zod. 40 random games, checked once against a board that keeps its history, agreed on every move (2026-12-30);
      another 8 stay in the tests.
- [ ] Two people have finished a game in the Lab.

## 3. Two players in Telegram

- **Bot:** `apps/bot-games/src/chess/` and its entry in `CHAT_GAMES`. Without `chooseMove` there is no "Play vs
  bot", and without a preset no competitive mode.
- **Mini App:** `ChessScreen.tsx` with `useGame` and `GameShell`, the captured pieces (`Captured.tsx`), the reason of the result, its
  entries in `SCREENS` and `GAME_COMMANDS`, and haptics for a capture and a check.
- **Database:** `chess` in the `game_type` check and in `game_state_is_public`; `pnpm db:diff chess`, review, `pnpm
db:reset`, `pnpm db:types`.
- **Admin:** the game's name in `apps/miniapp-admin/src/format.ts`.
- **Docs:** the page, the catalogue, the overview, `CLAUDE.md` and the commands in [deploy.md](../deploy.md).

**Release.** The migration goes first, then the code. To try it without showing it, `BOT_GAMES_ANNOUNCED` must
be set, without `chess`: when it is unset, every game is shown. Before phase 4 the only way out of a lost game
is to play on or leave it, so it is better not to announce it until then.

**Done when:**

- [x] It is built, with its tests. The real screen was played in Chromium and WebKit against a stand-in
      backend: both colours, a promotion, a capture and mate (2026-12-30).
- [ ] With the test bot and two accounts: a whole game, a promotion, a rematch with the colours
      swapped, closing and reopening, a spectator, and the result in the chat.
- [ ] The same on iPhone and Android.

## 4. Endings and clock

- Resign, offer and accept a draw, in the engine and on the screen, with a confirmation. Built first: it
  doesn't depend on the clock.
- The clock, built second (2026-12-30), with its tests. It needed the points below.
- **Database:** `games_flag_is_win` in `supabase/schemas/10_games.sql` refused a draw on time, so the
  timeout would fail and be tried again every second. `games_flag_has_result` replaces it and allows one.
- `ChessScreen` gives `GameShell` the clock, for the lobby and the clocks, and the board leaves room for
  them: without them, the compact sheet is already full.
- The preset in `TIME_CONTROLS`, and `timeout` with the draw when the other player can't give mate.
- The texts that take a time bonus to mean a goal: `games/texts.ts`, the end of the game and `statusText`.

Tests, besides each rule: a resignation at the same moment as the other's move; an offer never
changes the other's clock; a timeout against a bare king is a draw; Cap Football's timeouts and texts are
unchanged.

**Done when:**

- [x] A casual game ends by resignation, on either turn, and by agreement. Tested against the local
      database, and played in Chromium and WebKit against a stand-in backend (2026-12-30).
- [ ] A competitive game in a group ends by mate, by resignation, by agreement and on time.
- [ ] The length of 5+3 has been tried by people.

After this phase the game can be announced.

## 5. The bot

The three levels are built (2026-12-30), before the clock, which they don't need. How they play is in
[chess.md](../games/chess.md#bot).

First a short trial, because the server runs every game in one process and a slow search would hold all of them:

| Option                      | For                                | Against                                                     |
| --------------------------- | ---------------------------------- | ----------------------------------------------------------- |
| Search on `chess.js`        | Nothing new                        | About 7,000 moves per second: enough for Easy, maybe Normal |
| Our own fast move generator | Fits the pattern of the other bots | More code; checked against `chess.js`                       |
| `js-chess-engine`           | MIT, ready made                    | Its strength, speed and purity aren't checked               |

Stockfish is left out: it is GPL, and its package takes about 205 MB.

**Result:** Easy and Normal search on `chess.js`, one and two moves ahead. On a Mac, not on the server, Normal won
50 of 50 games against Easy, and took 36 ms or less in 95% of its moves and 108 ms at most.
Three moves ahead takes up to 900 ms, so Hard has its own board and move generator (`board.ts`), whose tests compare it
with `chess.js`. It gets 100 ms per move, not the 250 ms of Walls: more time hardly looks further, and it
holds every other game. On the same Mac, Hard won 40 of 40 games against Normal, and took
102 ms or less in 95% of its moves and 107 ms at most.

**Done when:**

- [x] Normal clearly beats Easy in simulated games, playing both colours.
- [x] Hard clearly beats Normal the same way.
- [ ] The time per move is measured on the server.
- [ ] With the test bot: a game on each level and a rematch.
- [ ] Someone who only knows the rules can beat Easy.
- [ ] Hard keeps to its limit on the server.

## Out of scope

Dragging pieces, moves prepared in advance, taking a move back, a list of moves, analysis, ratings, other
starting positions and variants. A list of moves would be the first to add: the moves are already saved.
