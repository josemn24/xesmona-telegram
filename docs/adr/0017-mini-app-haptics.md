# ADR 0017: Haptics in the Mini App games

- Status: accepted (2026-12-06)
- Builds on: ADR 0005 (vs bot), ADR 0009 (Mini App sessions and Realtime), ADR 0015 (extra
  turns), ADR 0016 (per-seat views)

## Context

The Mini App's haptics only answered the player's own finger: a light impact on a board tap,
plus feedback while dragging walls and placing ships. Everything that came from the server was
silent: the opponent's move, the end of the game, a refused move, and each game's big moments.
Those are what a player most needs to notice, often with the phone down while waiting for their
turn. Telegram offers haptics to Mini Apps (`HapticFeedback`) on iOS and Android, not on desktop.

## Decision

1. **Named events, decided in one place.** `games/feedback.ts` compares the previous and the
   next snapshot and returns at most one event: `gameOver` (won, lost or draw), `moment` (medium
   or heavy) or `yourTurn`. `useGame` fires it (`feel` in `telegram.ts`), so every Mini App game
   gets the shared events. They are events, not haptics, so sounds can follow the same ones.
2. **One haptic per update,** by priority: game over, then a moment, then your turn. Two at once
   blur into one buzz.
3. **Nothing on load, nothing twice.** The comparison starts from the snapshot the player opened
   and moves on with each change, so opening a finished game or one where it's already your
   turn is silent, and a broadcast and a refresh at the same version are felt once.
4. **No "your turn" vs bot.** The bot replies in the same save as the player's move (ADR 0005,
   ADR 0015), so the answer would buzz right after the player's own tap. Game over and moments
   still fire.
5. **No "your turn" right after a refused move.** A refused move buzzes an error. The refresh
   that undoes the optimistic move then gives the turn back, which would buzz again: for 1.5 s
   after a refusal, "your turn" stays quiet.
6. **Games add their own moments** through `useGame`'s `game` option: `moment` between two
   states of a round (Dots and boxes: a box closed; Sink the Fleet: a hit, or a sunk ship,
   heavier), and `inSetup` for a phase where the state names a turn but nobody can move (Sink the
   Fleet's setup), so the starting player feels "your turn" when the firing starts.
7. **Spectators feel nothing.**

| Event             | Haptic                                  |
| ----------------- | --------------------------------------- |
| Tap on a board    | impact, light                           |
| Your turn         | impact, medium                          |
| Won / lost / draw | notification: success / error / warning |
| Move refused      | notification, error                     |
| Moment            | impact, medium or heavy                 |

## Consequences

- A new Mini App game gets the shared events for free; it passes a `GameFeedback` constant to
  `useGame` only if it has moments or a setup phase.
- Your own winning move buzzes as soon as the engine sees it (the optimistic update); in Sink
  the Fleet, whose moves wait for the server (ADR 0016), when the answer arrives.
- Desktop clients have no haptics: the calls check availability and do nothing. Sound would be
  the way to give them feedback.
- Chat games (tic-tac-toe, rock paper scissors) are untouched: Telegram plays no haptics for
  inline keyboards.
