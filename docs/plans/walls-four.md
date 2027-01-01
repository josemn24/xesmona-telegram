# Plan: Walls Four

Status: not started (2026-12-31). The rules are in [walls-four.md](../games/walls-four.md) and the decisions on four players in
[ADR 0027](../adr/0027-four-player-games.md).

```
1  Rules, bot, simulated games    packages/games
2  Board in the Lab               apps/miniapp-games
3  Four seats and waiting room    packages/games, supabase, apps/bot-games
4  The game in Telegram           apps/bot-games, apps/miniapp-games, supabase
5  Playing alone                  apps/bot-games, supabase
```

There are three risks: that the rules aren't fair, that the bot plays badly, and that the board is too small for a finger. Phases 1 and 2
answer them before touching what the other games use, and reach nobody. Each phase is its own pull request.

## 1. Rules, bot and simulated games

- **Shared board:** split the board's size and walls from the starts and goal rows in `walls/paths.ts`, and move the jumps to one
  function (ADR 0027, section 8). Walls' and Wall Race's tests stay as they are and pass.
- **Seat types:** `AnySeat`, the engine's `seats` and `startingSeat(round, seats)`, as far as the engine needs them.
- **Engine:** `packages/games/src/walls-four/` with `engine.ts`, `index.ts` and tests, exported as `@xesmona/games/walls-four`.
- **Bot:** `chooseMove`, one level. It weighs its own path against each rival's and how soon each one moves, never lets a rival win next
  turn if it can stop it, and puts its walls in the way of whoever is closest to the crown.
- **A simple player,** only for measuring: it runs for the crown and never places a wall.

**Done when:**

- [ ] Tests cover moves, walls, jumps over one, two and three pawns, jumps that turn, winning by a jump, and leaving in and out of turn,
      down to the last player.
- [ ] In random games to the end there is always a pawn move, and `legalMoves` agrees with `applyMove`.
- [ ] With two pawns, the new jumps equal Walls' on random positions.
- [ ] The [position the design came from](../games/walls-four.md#the-position-it-came-from) gives its distances: 1, 2, 23 and 50.
- [ ] Measured over at least 1,000 games: how often each place in the order wins, how often the winner was shut in with the
      crown, and how long games are. The numbers are in the game's page.
- [ ] The number of walls is decided with those numbers.
- [ ] One bot against three simple players wins clearly more than 25% of the games.
- [ ] Games between four bots always end: none goes round in circles.
- [ ] A bot's move takes less than 100 ms on a full board, so three in a row, when one person plays alone, still feel immediate.

A fair game gives each player 25%. If whoever starts wins more than 35%, or being shut in with the crown decides more than half of the
games, change the number of walls and measure again. These limits are a first guess, and simulated players don't play like people: Phase 2
has the last word.

## 2. Board in the Lab

New `apps/miniapp-games/src/walls-four/` with the board, the header for four and `Lab.tsx`, at `?wallsFourLab=1`: one to four people on
one device, with bots in the other seats and their moves shown one by one. It uses the wall tray and the dragging of Walls.

**Done when:**

- [ ] A game can be played to the end in the browser, at 375 px wide.
- [ ] Tried on a real phone: the squares can be tapped and the walls placed without mistakes.
- [ ] The four colours can be told apart in the light and dark themes, and by somebody colour-blind.
- [ ] Four people have played several games, and the rules hold.
- [ ] Two people have played with two bots: the bots are worth playing against, and it's clear what each one did.

If the squares are too small, change the gesture before the board.

## 3. Four seats and waiting room

ADR 0027, sections 1 to 5 and 7. No game uses it yet, so the two-player games must behave exactly as before.

| Where                                  | What changes                                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/games`                       | `AnySeat` in the shared API types                                                                                                           |
| `supabase/schemas/10_games.sql`        | `games.seats`, the seat checks, `bot_level` in games of more than two seats, no time control in them                                        |
| `supabase/schemas/20_functions.sql`    | `create_game` takes the seats, `join_game` fills them, new `leave_game` and `start_with_bots`                                               |
| `supabase/schemas/60_turn_notices.sql` | The last notice of seats 2 and 3                                                                                                            |
| `apps/bot-games/src/games/`            | The model, the store and the turns with `AnySeat`; the bots' turns in any seat; joining with retries; Leave; Start with bots; "2/4"; inline |
| `apps/bot-games/src/notices/`          | The cooldown of four seats                                                                                                                  |

Functions whose arguments change lose their privileges: a hand-written migration revokes them again, as in the previous ones.

**Done when:**

- [ ] The tests of the two-player games pass without changes to what they expect.
- [ ] Against the local database: four people join, one leaves and another takes the seat, three tap at once, a fifth is refused, and an
      invitation that doesn't start expires.
- [ ] Also there: starting with two and with three people; refused with one, for anybody but the creator, and when somebody joined a
      moment before; two people always end up opposite each other.
- [ ] The bots answer in the same save, also after somebody leaves and when a bot starts a rematch. Without people left, the game ends
      with no winner.
- [ ] "Play vs bot" isn't offered in a game of four, and works as before in the others.
- [ ] The same from an inline invitation.

## 4. The game in Telegram

- **Bot:** `apps/bot-games/src/walls-four/` and its entry in `CHAT_GAMES`.
- **Mini App:** `WallsFourScreen.tsx`, `SCREENS` and `GAME_COMMANDS`; the header for four in `GameShell`; leaving the game, with
  confirmation.
- **Database:** the type in the `game_type` check and in `game_state_is_public`, with its migration.
- **Absent players:** take out whoever hasn't moved 24 hours after the turn reached them (ADR 0027, section 6).
- **Admin and docs:** the name in `apps/miniapp-admin/src/format.ts`, the catalogue, the overview, `CLAUDE.md` and
  [deploy.md](../deploy.md).

**Done when:**

- [ ] Against the local database: a game to its win, refused moves, leaving during another player's turn, and a rematch that the next
      seat starts.
- [ ] The same for an absent player: out after 24 hours and not before, also when somebody else left meanwhile, and the last one left wins.
- [ ] The real screen in Chromium and WebKit with a stand-in backend, at 375×667.
- [ ] With the test bot, on iPhone and Android: a game of two people and two bots, and, with four accounts, a game, a rematch,
      a notice for each seat, somebody leaving, and closing and reopening.

**Release.** The migrations first, then the code. If `BOT_GAMES_ANNOUNCED` isn't set, the game is shown to everyone as soon as it is
deployed.

## 5. Playing alone

One person against three bots, once the game is out and the bot has been tried by people.

- **Invitation:** while only its creator has joined, it also offers **Play vs bots**, also inline. From the second person on, that button is
  "Start with bots".
- **Database:** `start_with_bots` accepts one person, and the mode is then `vs_bot` (ADR 0027, section 4).

**Done when:**

- [ ] Against the local database: starting alone, from a command and inline, only by the creator; the three bots answer in one save; a rematch
      that a bot starts; leaving ends the game without a winner.
- [ ] No turn notices, nobody taken out after 24 hours, and the game expires after 7 days.
- [ ] With the test bot, on iPhone and Android: a whole game, and the three bots' moves can be followed without feeling slow.

## Out of scope

Levels for the bots, competitive mode, boards with two or three pawns, teams, and a list of moves.
