# Chess

- **Status:** implemented and merged to `main` (2026-12-30): two people can play it with `/chess`, or one against the
  [bot](#bot) on three levels, with resigning and draw offers, and with clocks in a
  [competitive game](#competitive-mode). The checks in Telegram and on phones that aren't recorded are in the
  [plan](../plans/chess.md).
- **Where:** invited to in the chat, played in the Mini App.
- **Engine:** `packages/games/src/chess/`, type `chess`
- **Bot handlers:** `apps/bot-games/src/chess/`, command `/chess`, callback prefix `ch`
- **Mini App:** `apps/miniapp-games/src/chess/`
- **Decisions:** [ADR 0026](../adr/0026-chess-rules-and-state.md) (rules library, state, ending a game),
  [ADR 0005](../adr/0005-play-vs-bot.md) (vs bot), [ADR 0019](../adr/0019-competitive-mode.md) (clocks)

## Rules

Standard chess, with castling, en passant and promotion to a queen, rook, bishop or knight.

- **Colours:** the player who starts the round has White, so a rematch swaps colours. Vs bot, the
  person has White in the first round.
- **Win:** checkmate, or the other player resigns or runs out of time.
- **Draw,** without anyone having to claim it:
  - stalemate;
  - the same position for the third time;
  - 50 moves by each player without a capture or a pawn move;
  - neither player has enough pieces to give mate: king against king, alone or with one bishop or
    knight, or only bishops on squares of the same colour.
- **Draw by agreement:** see [Ending a game](#ending-a-game).

In the official rules a player has to claim the third repetition and the 50 moves; only the fifth
repetition and 75 moves end the game by themselves. Ending it at the first limit needs no "claim"
button and no explanation. Checkmate on the last of the 50 moves still wins.

Two knights against a king isn't an automatic draw: mate is possible, though it can't be forced.

## The board

- **Your pieces at the bottom.** Black sees the board turned. Spectators see it from White's side.
- **Tap a piece, then its square.** Tapping another of your pieces changes the selection; tapping
  the same one, or a square it can't reach, clears it. Dragging can be added later without changing
  anything else.
- **What it marks:** the selected piece, the squares it can reach (a dot, or a ring on a capture),
  the last move, and the king in check. Marks differ by shape and not only by colour.
- **Promotion:** a picker with the four pieces opens over the pawn's square. Closing it cancels the
  move. There is no automatic queen.
- **Coordinates** on the edge squares, small.
- **Captured pieces** and the difference in material go under each player's name. They come from the
  position alone: if a captured piece was replaced by a promotion, a pawn shows in its place. The
  difference is always right.
- **Movement:** a piece slides to its square; castling moves both. It is short, and a new update
  goes straight to the saved position.
- **Pieces:** SVG drawn for this game, in `pieces.tsx`. Not the Unicode symbols: they depend on the
  phone's font, and some show as emoji.
- **Colours:** the board's own, the same in every Telegram theme, so both sides read well on both
  square colours.

On a 375 px phone a square is about 43 px, with the margins every game has. In the compact iOS sheet
(about 500 px tall) the height left for the board makes it about 37 px: check it on a phone first.

## State and moves

| Field       | Meaning                                                                        |
| ----------- | ------------------------------------------------------------------------------ |
| `fen`       | The position in the standard notation, with castling, en passant and counters  |
| `turn`      | The seat to move                                                               |
| `white`     | The seat with White                                                            |
| `positions` | Positions since the last capture or pawn move, to count repetitions            |
| `last`      | The last move's `from` and `to`, to mark it; `null` at the start               |
| `offer`     | The seat whose draw offer is open, or `null`                                   |
| `end`       | A result the position doesn't show: resigned, agreed or out of time; or `null` |

A move is one of:

| Move                                        | When                                             |
| ------------------------------------------- | ------------------------------------------------ |
| `{ from: 'e2', to: 'e4' }`                  | On your turn                                     |
| `{ from: 'a7', to: 'a8', promotion: 'q' }`  | A pawn reaching the last row: `q`, `r`, `b`, `n` |
| `{ from: 'e2', to: 'e4', offerDraw: true }` | Any of the above, offering a draw with it        |
| `{ action: 'acceptDraw' }`                  | On your turn, with the other's offer open        |
| `{ action: 'resign' }`                      | At any time, by either player                    |

Castling is the king's move, two squares. A promotion without its piece is refused, and so is a
`promotion` on any other move. `legalMoves` lists only the moves on the board, never the actions.

Resigning is tried again if the other player's move is saved first (`simultaneous`). The request also says
which round it is for, so a late one can't lose the rematch.

## Ending a game

- **Resign** asks for confirmation. It works on the other player's turn too. Accepting a draw also asks: its
  button appears where the offer's was, and a stray tap would end the game. The confirmation is on the
  other side from the button that asked, so a double tap can't end it either.
- **Offer a draw** by switching it on before moving; it is sent with the move. The other player sees
  it on their turn and accepts it, or declines it by moving. So an offer never touches a clock that
  is running, and takes no extra turn.
- **Vs bot** there are no draw offers, so the button isn't there. Resigning works.
- **The result says why:** "Checkmate", "Stalemate", "Third repetition", "Resignation"
  (`ENDING_NAMES`), next to who won. The same in the Mini App and in the chat.
- An abandoned game expires after 7 days without a move, as in every game.

## Competitive mode

Started by `/chess` in a group, the creator can switch the invitation to competitive mode
([ADR 0019](../adr/0019-competitive-mode.md)): a Fischer clock per player, **5+3** (5 minutes plus 3 seconds per move;
a first value, to tune in play tests). The lobby, the clocks and no rematch work as in [Walls](walls.md#competitive-mode).

Running out of time loses, except when the other player has only a king, or a king and one bishop or
knight: then it is a draw. This is simpler than the official rule, which asks whether any possible
sequence of moves gives mate. The ready lobby says it before the game. The engine's `timeout` decides it, with a
`timeoutBonusMs` of 0: no time is added ([ADR 0026](../adr/0026-chess-rules-and-state.md)).

A draw offer goes with a move, so it is charged to the player who offers. Resigning stops both clocks, on
either turn, but is refused in the 3 seconds before the first clock starts.

## Bot

`packages/games/src/chess/ai.ts`.

- **Easy** plays any legal move about one time in three. Otherwise it takes what looks best right after its own
  move, without looking at the answer: it captures what it can and leaves pieces where they can be taken.
  It must be beatable by someone who only knows the rules.
- **Normal** looks at its move and every answer to it. It always mates in one, avoids being mated in one when it
  can, and doesn't give pieces away. It doesn't see plans or combinations longer than that.

- **Hard** searches for 100 ms (`search.ts`): about four moves ahead in the middle game, counting both players', and
  more in an endgame, and then every capture until the position is quiet. It sees forks, pins and short mates.
  It has no opening book and doesn't think during the other player's turn.

All score a position by material, pieces near the centre, advanced pawns and a sheltered king; in an endgame the
king comes out, and a king left alone is pushed to the edge. Hard also looks at passed, doubled and isolated pawns,
open files for the rooks, the bishop pair and the pawns in front of the king (`structure.ts`).

A draw is worth nothing, so a bot that is winning avoids stalemate and repeating, and Hard looks for them when it is
losing. Between moves that are almost as good, it picks one at random; Hard only does in its first six moves.

## Open questions

- Is tapping enough, or do people try to drag?
- Is the compact sheet's board too small?
- Do people understand that an offer goes with the move, and that moving declines one?
- Is 5+3 the right length?
