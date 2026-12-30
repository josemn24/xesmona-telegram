# Five in a row

- **Status:** in progress (2026-12-30): built, for two people or against the [bot](#bot), also in
  [competitive mode](#competitive-mode). Not released, and not tried in Telegram or on a phone yet ([plan](../plans/five-in-a-row.md)).
- **Where:** invited to in the chat, played in the Mini App.
- **Engine:** `packages/games/src/five-in-a-row/`
- **Bot handlers:** `apps/bot-games/src/five-in-a-row/`
- **Mini App:** `apps/miniapp-games/src/five-in-a-row/`
- **Telegram:** game type `five-in-a-row`, command `/five`, callback prefix `c5`.
- **Name:** generic. The game is also known as gomoku.
- **Decisions:** [ADR 0005](../adr/0005-play-vs-bot.md) (vs bot), [ADR 0009](../adr/0009-mini-app-sessions-and-realtime.md)
  (Mini App), [ADR 0019](../adr/0019-competitive-mode.md) (clocks)

## Rules

Two players take turns placing a stone on an 11×11 board. Stones never move. The first with **five or more** of their
own in a row wins: across, down or diagonal. A full board is a draw.

- **Colours:** the player who starts the round has Black, so a rematch swaps them.
- **No other rules:** any free cell, from the first stone.

### Why 11×11

Decided on 2026-12-30: bigger cells matter more than a bigger board. On a 375 px phone a cell is about 31 px, against
26 px on 13×13 and 23 px on the usual 15×15. The price is more draws.

### No opening rule

Starting is a known advantage in this game. The first prototype kept Black's second stone out of the central 5×5, shaded in red,
to reduce it. It was taken out on 2026-12-30, on the first try: the red square wasn't understood. Rematches swap who
starts, which is enough for casual games.

The price is high between good players. In 100 games of the Hard [bot](#bot) against itself (2026-12-30, with half its usual
thinking), Black won 73, White 13 and 14 were draws. Between two Normal bots it hardly shows: in 200 games most were draws, and
Black won 26 to White's 28. It stays as it is (decided on 2026-12-30). Look at it again for the competitive mode.

## The board

- **Stones go on the crossings,** black and white, on a wooden board with its own colours in every theme.
- **Tap to place.** The stone goes down on lifting the finger, as in the other games. While the finger is down, a see-through
  stone and lines along its row and column show where.
- **Sliding corrects it.** A cell is smaller than a fingertip: sliding moves the stone, drawn 40 px above the finger as in
  [Walls](walls.md), so the finger doesn't hide it. With a mouse it stays under the pointer.
- **Leaving the board cancels.** So does lifting on a cell with a stone, which shows a red cross.
- **It marks** the last stone with a ring, and the winning row with a line.
- **Cells have names** for screen readers: letters from the left, numbers from the bottom.

At 375 px wide a cell is 31 px, also in the compact iOS sheet (about 500 px tall), where clocks leave 29 px.

## State and moves

| Field    | Meaning                                                            |
| -------- | ------------------------------------------------------------------ |
| `stones` | The cells played, in order: row by row from the top, from 0 to 120 |
| `turn`   | The seat to move                                                   |

Players alternate, so the order also gives each stone's owner, who has Black, and the last move. A move is
`{ cell }`. Only the rows through the last stone can win.

Move errors: `not_your_turn`, `cell_taken`, `finished`, `invalid_cell`.

## Bot

`packages/games/src/five-in-a-row/ai.ts`. The key to the game is the **open three**: three in a row with both ends free. If nobody
stops it, it becomes a four with two ways to win. The levels differ in how early they see a threat.

- **Easy** completes its five and stops the other player's, but doesn't see threes. One time in four it plays near the
  other stones without looking at anything. An open three beats it. It must be beatable by someone who only knows the rules.
- **Normal** also stops threes: it plays the cell worth most, counting what it makes and what it takes from the other player. It
  doesn't look ahead, so two threats at once beat it.
- **Hard** looks ahead for 100 ms (`search.ts`), as in [Chess](chess.md#bot): alpha-beta on the ten cells worth most. Stopping a
  five uses no depth, and at the end of each line it still follows up to four stones in a row that force an answer.

They share a fast board (`board.ts`) that counts each player's stones in every five cells in a row: a row is worth more the
fuller it is, and nothing once the other player is in it. In Hard's search the player to move counts double. All play within two
cells of another stone, and start in the middle. Between cells almost as good they pick one at random; Hard only does while there
are fewer than six stones.

Measured on a Mac on 2026-12-30, taking turns to start:

| Games               | Won | Drawn | Lost |
| ------------------- | --- | ----- | ---- |
| Normal against Easy | 200 | 0     | 0    |
| Hard against Normal | 42  | 8     | 0    |

Hard won 21 of 25 with each colour. Its moves took 101 ms at most, from the opening to crowded boards.

## Competitive mode

**3+2**, as in [Four in a row](four-in-a-row.md#competitive-mode): 3 minutes each, and 2 more seconds with every stone. Running out of
time loses. The player who sends the invitation has Black, and there is no rematch to swap, so the
[advantage of starting](#no-opening-rule) weighs more here.

## Open questions

- Do stray taps put stones in the wrong cell? A first version had a Place button to confirm, taken out because it
  wasn't understood.
- Does the player who starts win too often?
- Are there too many draws on 11×11?
- Does it feel different enough from Four in a row?
