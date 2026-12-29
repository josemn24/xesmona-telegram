# Dots and boxes

- **Status:** implemented (2026-12-05), outside the roadmap phases. Released, in production.
- **Where:** invited to in the chat, played in the Mini App (an SVG board).
- **Engine:** [packages/games/src/dots-and-boxes/](../../packages/games/src/dots-and-boxes/)
- **Bot:** [apps/bot-games/src/dots-and-boxes/](../../apps/bot-games/src/dots-and-boxes/) (prefix
  `db`, command `/boxes`)
- **Mini App:** [apps/miniapp-games/src/dots-and-boxes/](../../apps/miniapp-games/src/dots-and-boxes/)
- **Decisions:** [ADR 0015](../adr/0015-extra-turns.md) (extra turns, board size),
  [ADR 0005](../adr/0005-play-vs-bot.md) (vs bot),
  [ADR 0007](../adr/0007-opening-mini-apps-from-chats.md) and
  [ADR 0009](../adr/0009-mini-app-sessions-and-realtime.md) (Mini App)

## Rules

Players take turns drawing a line between two neighbouring dots. A player who draws the fourth
side of a box takes it and **moves again**. One line can close two boxes at once. When every
box is taken, the player with more boxes wins; 6–6 is a draw.

- **Board:** 4×5 dots, 3 boxes wide and 4 tall: 12 boxes, 31 lines.
- **Who starts:** as in every game, players take turns starting each round. Vs bot, the person
  starts the first one (ADR 0005).

## Why 4×5 dots

It is the smallest board that is a tie with perfect play. Perfect play results, first player –
second player, in boxes:

| Dots | Boxes | Perfect play | Source                                   |
| ---- | ----- | ------------ | ---------------------------------------- |
| 3×3  | 4     | 3–1          | Exact solver (2026-12-05)                |
| 3×4  | 6     | 2–4          | Exact solver                             |
| 3×5  | 8     | 5–3          | Exact solver                             |
| 3×6  | 10    | 4–6          | Exact solver                             |
| 3×7  | 12    | 7–5          | Exact solver                             |
| 4×4  | 9     | 3–6          | Exact solver; Barker & Korf (AAAI 2012)  |
| 4×5  | 12    | **6–6**      | Exact solver                             |
| 5×6  | 20    | 10–10        | Barker & Korf (AAAI 2012), the 4×5 boxes |

The exact solver walked every set of drawn lines (retrograde analysis); it reaches boards of up
to 32 lines. Larger boards (3×8, 3×9, 4×6, 5×5 dots) were not checked.

When this was chosen the person started every round vs bot: a board the first player wins (3×3)
would have made every level easy, and one the second player wins (4×4) Hard unbeatable in theory.
Now that they take turns starting (ADR 0005), an even board is still the fair choice.

## State and moves

| Field   | Meaning                                                   |
| ------- | --------------------------------------------------------- |
| `lines` | 31 booleans: horizontal lines row by row, then vertical   |
| `boxes` | 12 boxes row by row, each the seat that took it or `null` |
| `turn`  | The seat to move; it stays the same after taking a box    |

A move is a line, stored as `{ line: 0..30 }`. Lines 0–14 are horizontal (5 rows of 3), lines
15–30 vertical (4 rows of 4). The score is counted from `boxes`. `applyMove` refuses
`not_your_turn`, `taken`, `finished` and `invalid_line`.

## How it is played in Telegram

1. `/boxes` in a group or `@bot` in any chat (inline mode) posts an invitation; a second player
   joins, or the creator plays the bot at Easy, Normal or Hard.
2. The message shows the players and a button that opens the game in the Mini App (a `url`
   button with the direct link, ADR 0007). It is edited only when the game ends, with the final
   score (`🟥 6 – 6 🟦`) and the result, and a rematch button.
3. In the Mini App, each player's boxes are counted next to their name. A tap between two dots
   draws a line; the tap area is a finger wide and stops short of the dots. The starting
   player's boxes are red, the other's blue. Lines drawn since the last update are highlighted,
   so a bot's run of moves can be followed.
4. Vs bot, the bot's moves are saved with the human's, however many boxes it takes in a row, so
   each move is one request and one Realtime update (ADR 0015).

### First try: the board in the chat

The first version drew the board as a 7×9 inline keyboard (dots, lines and boxes, one button
each). It worked, but Telegram gives every button in a row the same width, so dots and empty
boxes took as much room as lines and the board read as a grid of tiles. Showing only line
buttons doesn't fix it: rows of 3 horizontal and 4 vertical buttons don't line up. Hence the
Mini App.

## Competitive mode

Started by `/boxes` in a group, the creator can switch the invitation to competitive mode
([ADR 0019](../adr/0019-competitive-mode.md)): a Fischer clock per player, **2+2** (2 minutes plus 2 seconds per line).
Both players tap Ready in a 2-minute lobby, a 3 s countdown follows and the clocks run. Every
line adds the increment; on an extra turn the same clock keeps running. A player whose clock
reaches zero loses on time, and there is no rematch: the chat suggests `/boxes` again. First
drafted as 3+2; shortened after play tests in Telegram.

## Bot

- **Easy:** takes a box that's ready only half the time; otherwise draws any line.
- **Normal:** always takes a ready box; else draws a line that doesn't give a box away; if there
  is none, gives away as few boxes as possible.
- **Hard:** plays like Normal until 18 lines are left, then searches the rest of the game
  exactly (every set of the remaining lines, memoised), which covers chains and
  double-dealing. The worst case measured about 70 ms.
