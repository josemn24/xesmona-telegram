# Games

Catalogue of the games in Xesmona's games bot: what is built, what is planned and what is only an
idea. Product vision and roadmap are in [project-overview.md](../project-overview.md).

## Catalogue

| Game                  | Status      | Where it's played | Roadmap phase  | Bot levels                          | Page                                             |
| --------------------- | ----------- | ----------------- | -------------- | ----------------------------------- | ------------------------------------------------ |
| Tic-tac-toe           | Implemented | Chat (inline kbd) | 1              | Easy, Normal, Hard (minimax)        | [tic-tac-toe.md](tic-tac-toe.md)                 |
| Four in a row         | Implemented | Mini App          | 2              | Easy, Normal, Hard (search)         | [four-in-a-row.md](four-in-a-row.md)             |
| Walls                 | Implemented | Mini App          | 4              | Easy, Normal, Hard (Phase 4c)       | [walls.md](walls.md)                             |
| Wall Race             | Implemented | Mini App          | 4b             | Easy, Normal, Hard (Phase 4c)       | [wall-race.md](wall-race.md)                     |
| Walls Four            | Designed    | Mini App          | 6              | Fills the empty seats, one level    | [walls-four.md](walls-four.md)                   |
| Rock, paper, scissors | Implemented | Chat (inline kbd) | Outside phases | Single level (random)               | [rock-paper-scissors.md](rock-paper-scissors.md) |
| Dots and boxes        | Implemented | Mini App          | Outside phases | Easy, Normal, Hard (endgame search) | [dots-and-boxes.md](dots-and-boxes.md)           |
| Dice game (original)  | Planned     | Mini App          | 6              | To be decided                       | [ideas.md](ideas.md#dice-game)                   |
| Checkers              | Idea        | Mini App          | Not scheduled  | Easy, Normal, Hard (alpha-beta)     | [ideas.md](ideas.md#checkers)                    |
| Sink the Fleet        | Implemented | Mini App          | Outside phases | Easy, Normal, Hard (probability)    | [sink-the-fleet.md](sink-the-fleet.md)           |
| Cap Football          | Implemented | Mini App          | Outside phases | Easy, Normal, Hard (shot search)    | [cap-football.md](cap-football.md)               |
| Cap Sumo              | Implemented | Mini App          | Outside phases | Easy, Normal, Hard (shot search)    | [cap-sumo.md](cap-sumo.md)                       |
| Cap Golf              | Implemented | Mini App          | Outside phases | Easy, Normal, Hard (shot search)    | [cap-golf.md](cap-golf.md)                       |
| Petanque              | Idea        | Mini App          | Not scheduled  | To be decided                       | [ideas.md](ideas.md#petanque)                    |
| Cap Race              | Idea        | Mini App          | Not scheduled  | To be decided                       | [ideas.md](ideas.md#cap-race)                    |
| Five in a row         | In progress | Mini App          | Not scheduled  | Easy, Normal, Hard (alpha-beta)     | [five-in-a-row.md](five-in-a-row.md)             |
| Mills                 | Idea        | Mini App          | Not scheduled  | Minimax                             | [ideas.md](ideas.md#mills)                       |
| Hex                   | Idea        | Mini App          | Not scheduled  | To be decided (MCTS for Hard)       | [ideas.md](ideas.md#hex)                         |
| Chess                 | Implemented | Mini App          | Not scheduled  | Easy, Normal, Hard (alpha-beta)     | [chess.md](chess.md)                             |
| La Escoba             | Idea        | Mini App          | Not scheduled  | Easy, Normal, Hard (card counting)  | [ideas.md](ideas.md#la-escoba)                   |
| Parchís               | Idea        | Mini App          | Fits 6         | Heuristics                          | [ideas.md](ideas.md#parchís)                     |
| Shedding card game    | Idea        | Mini App          | Not scheduled  | Simple heuristics                   | [ideas.md](ideas.md#shedding-card-game)          |
| Blackjack             | Idea        | Single-player bot | Not scheduled  | None (fixed dealer rules)           | [ideas.md](ideas.md#blackjack)                   |
| Dominoes              | Idea        | Mini App          | Not scheduled  | Heuristics, sampling for Hard       | [ideas.md](ideas.md#dominoes)                    |
| Arriesgar o plantarse | Idea        | Chat or Mini App  | Fits 6         | Easy, Normal, Hard (optimal policy) | [ideas.md](ideas.md#arriesgar-o-plantarse)       |
| Penalty shootout      | Idea        | Chat (inline kbd) | Not scheduled  | Random, pattern reading             | [ideas.md](ideas.md#penalty-shootout)            |
| Picas y fijas         | Idea        | Mini App          | Not scheduled  | Easy, Normal, Hard (best split)     | [ideas.md](ideas.md#picas-y-fijas)               |
| Mancala               | Idea        | Chat (inline kbd) | Not scheduled  | Easy, Normal, Hard (alpha-beta)     | [ideas.md](ideas.md#mancala)                     |

Status meanings: **Implemented** = playable end to end; **In progress** = being built, with its own plan; **Planned** = has a roadmap phase;
**Designed** = has its own page, not built yet; **Idea** = worth keeping, no decision yet;
**Backlog** = accepted but unscheduled.

## What every game shares

- **Engine contract** (`GameEngine` in [packages/games/src/engine.ts](../../packages/games/src/engine.ts)):
  `initialState`, `parseMove`, `encodeMove`, `applyMove`, `outcome`, `legalMoves` and an
  optional `chooseMove`: an engine without it has no bot. Engines are pure: no React, grammY or
  Supabase. The contract is v2 and is settled for 2-player games
  ([ADR 0012](../adr/0012-second-mini-app-game.md)).
- **Two seats.** Seat 0 and seat 1. They take turns starting each round, also vs bot, where the
  person starts the first one ([ADR 0005](../adr/0005-play-vs-bot.md)). Games for four are designed but
  not built ([ADR 0027](../adr/0027-four-player-games.md)).
- **Server authority.** Every move is validated, versioned and saved in a transaction. A stale
  version is rejected, which is how simultaneous taps are resolved.
- **Play vs bot.** The bot is a player of kind `bot`, with levels Easy / Normal / Hard. Vs-bot
  games don't count towards rankings. Details in [ADR 0005](../adr/0005-play-vs-bot.md).
- **Where it's played** decides the delivery:
  - In chat: inline keyboard, `callback_data` carries `<game>:<id>:<move>:<version>`
    ([ADR 0006](../adr/0006-in-chat-games-inline-keyboards.md)).
  - Mini App: invitation with a direct link, identity from `initData`, live updates through
    Realtime ([ADR 0007](../adr/0007-opening-mini-apps-from-chats.md),
    [ADR 0009](../adr/0009-mini-app-sessions-and-realtime.md)).
- **Message edits** go through the render queue and game expiry in
  [ADR 0010](../adr/0010-message-renders-and-expiry.md), because of Telegram's rate limits
  ([ADR 0008](../adr/0008-telegram-rate-limits.md)).
- **Haptics** in the Mini App: a tap on the board, your turn, the end of the game, a refused
  move and each game's big moments, at most one per update, none vs bot for "your turn"
  ([ADR 0017](../adr/0017-mini-app-haptics.md), `games/feedback.ts`).
- **Turn notices** in groups: when a Mini App game waits on a player who isn't watching, the
  bot mentions them in the group after 60 s, one live notice per game
  ([ADR 0018](../adr/0018-turn-notifications.md)). A game whose `turn` doesn't name the awaited
  seats in some phase (Sink the Fleet's setup) defines `awaiting` in its engine.
- **Competitive mode** for two-player Mini App games started by command in a group: the
  creator switches the invitation to competitive, both players tap Ready in a 2-minute lobby,
  and each has a Fischer clock; a player whose clock reaches zero loses on time (in Cap
  Football the opponent scores a goal instead and both clocks gain 30 s,
  [ADR 0024](../adr/0024-cap-football-competitive-mode.md); in Chess it is a draw when the opponent
  can't give mate, [ADR 0026](../adr/0026-chess-rules-and-state.md)). No rematch and no turn notices.
  One preset per game: Dots and boxes and Sink the Fleet 2+2; Four in a row, Five in a row,
  Walls, Wall Race and Cap Football 3+2; Chess 5+3 (`TIME_CONTROLS` in
  [packages/games/src/clock.ts](../../packages/games/src/clock.ts),
  [ADR 0019](../adr/0019-competitive-mode.md)). A new Mini App game gets the mode by adding
  its preset there; Cap Sumo and Cap Golf have none yet.
- **Naming.** Use generic or original names. Avoid trademarks: "Connect Four", "Quoridor",
  "Barricade", "Battleship", "Soccer Stars", "UNO".

## Choosing the delivery for a new game

| If the game…                                     | Prefer                                          |
| ------------------------------------------------ | ----------------------------------------------- |
| Fits a small grid of buttons (about 8×8 at most) | Chat: no Mini App, works in any chat            |
| Needs drag, hidden information or animation      | Mini App                                        |
| Has long turns or many moves per turn            | Mini App (fewer message edits)                  |
| Is real time                                     | Out of scope for now: the server is turn based  |
| Uses physics (shots that slide and bounce)       | Mini App, with deterministic physics (ADR 0022) |

## Adding a game

1. Write its page here (rules, state, move format, bot) and add it to the catalogue.
2. Engine in `packages/games/src/<game>/` with `engine.ts`, `ai.ts` and tests, implementing
   `GameEngine`. No other package may be needed.
3. In the bot, describe it as a [`ChatGame`](../../apps/bot-games/src/games/chat-game.ts) in `apps/bot-games/src/<game>/game.ts` (engine, name,
   command, callback prefix and the message of a started game) and add it to `CHAT_GAMES` in
   `src/catalog.ts`: the command, invitations, inline results, `/start` line and Mini App routes
   come from that list ([games/invitations.ts](../../apps/bot-games/src/games/invitations.ts)).
   If it is a Mini App game, add its board and a `<Game>Screen.tsx` (the shared `useGame` and
   `GameShell` around the board) in `apps/miniapp-games/src/<game>/`, and one entry in
   `SCREENS` and one in `GAME_COMMANDS`
   ([games/screens.ts](../../apps/miniapp-games/src/games/screens.ts)); `screens.test.ts` fails
   until both match the bot's list. If the game
   has big moments (a capture, a hit) or a setup phase, pass `useGame` a `GameFeedback` with a
   `moment` or `inSetup` (ADR 0017; `dots-and-boxes/moments.ts` is the smallest example).
   In the database, add its type to the `game_type` check in `supabase/schemas/10_games.sql`.
   If its engine has no `viewFor`, also add it to `game_state_is_public` in
   `supabase/schemas/30_realtime.sql`, so its broadcasts carry the state. Otherwise leave it
   out: it is then broadcast without state (ADR 0016). `realtime.db.test.ts` fails until the
   list matches the engines.
4. Record any decision that is not obvious from the code in an ADR.
5. Update the roadmap in the overview.
