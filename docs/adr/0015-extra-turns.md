# ADR 0015: Extra turns in Dots and boxes

- Status: accepted (2026-12-05)
- Builds on: ADR 0005 (vs bot), ADR 0006 (in-chat games), ADR 0012 (`GameEngine` v2)

## Context

In [Dots and boxes](../games/dots-and-boxes.md) a player who completes a box moves again, so
turns don't strictly alternate. The engine contract already lets each engine say whose turn it
is (`state.turn`), and `save_game` already stores any number of moves in one save, each with its
own seat. The one place that assumed alternation was the vs-bot reply in
`apps/bot-games/src/games/turns.ts`: after every human move it played exactly one bot move, as
the other seat. With extra turns that breaks both ways: the bot would move when the human keeps
the turn (and its move would be refused), and it would stop after one box when it should go on.

The game also needed a board, and a place to play it.

## Decision

1. **The engine owns the turn.** `applyMove` leaves `turn` on the mover after a completed box.
   Nothing else infers turns from move counts or versions.
2. **The bot plays while it's the bot's turn.** `nextTurn` loops while the game is vs bot, not
   over, and `state.turn` is the bot's seat, adding each move to the same save. The loop is
   capped, so a broken engine fails loudly instead of hanging. The cap was first the number of
   legal moves before the human's move; Sink the Fleet's bot can legally hit more times in a
   row than the human has cells left, so it is now a fixed `MAX_BOT_MOVES` (100), far above any
   game's longest run (2026-12-05).
   Every other game hands the turn back after each move, so for them the loop runs exactly
   once, as before.
3. **One save, one edit.** The human move and all the bot's moves are one `save_game` call: one
   version bump per move, one Realtime broadcast and one message edit per tap, however long the
   bot's run is (ADR 0008 limits).
4. **4×5 dots, drawn 3 boxes wide and 4 tall.** It is the smallest board that's a tie with
   perfect play (checked with an exact solver).
5. **Played in the Mini App.** A first version drew the board as a 7×9 inline keyboard in the
   chat (7 buttons per row, 63 in all). It fit, but every button in a row has the same width,
   so dots and boxes looked as big as lines and the board read as a grid of tiles. The Mini App
   draws it in SVG, like Four in a row.

## Consequences

- A bot run moves the version several steps at once; the Mini App accepts any newer version.
- The Mini App's optimistic update already uses the engine, so an extra turn just leaves the
  turn on the player. The bot's moves arrive together; the board highlights every line drawn
  since the last update so they can be followed.
- Larger boards (5×6 dots is also a tie) now fit too, if a second size is wanted.
- ADR 0005's "both moves in one transaction" now reads as "the human move and the bot's moves".
