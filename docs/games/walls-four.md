# Walls Four

- **Status:** designed (2026-12-31), not built ([plan](../plans/walls-four.md)).
- **Where:** invited to in the chat, played in the Mini App.
- **Engine:** `packages/games/src/walls-four/` (planned)
- **Bot handlers:** `apps/bot-games/src/walls-four/` (planned)
- **Mini App:** `apps/miniapp-games/src/walls-four/` (planned)
- **Telegram:** game type `walls-four`, command `/wallsfour`, callback prefix `wf`.
- **Decisions:** [ADR 0027](../adr/0027-four-player-games.md) (four seats, the waiting room, bots in the empty
  seats and leaving a game)

Four players race from the four sides of the board to the crown in the middle. It takes its walls from
[Walls](walls.md), with its own board, goal and jumps. Own name and design; like Walls, it never uses "Quoridor".

## Rules

- **Players:** always four, each on their own. Two to four are people, and [bots](#bots) take the empty seats.
- **Board:** 11×11 squares. The **crown** is the square in the middle.
- **Start:** each pawn in the middle of its side, 5 steps from the crown.
- **Turn:** clockwise. On your turn you **move your pawn or place a wall**. Nobody can pass.
- **Move:** one square up, down, left or right, unless a wall or the edge is in the way.
- **Walls:** 7 each, two squares long, in the colour of whoever placed them. They can't stick out of the board, overlap or
  cross, and they are never taken back.
- **Paths stay open:** a wall can't leave any pawn still playing without a path to the crown. Pawns don't count as
  obstacles for this.
- **Win:** the first pawn on the crown wins, also by jumping onto it. There are no draws.
- **Who starts:** the next seat clockwise each round. Seat 0, who sent the invitation, starts the first one.

### Jumps

A pawn next to yours can be jumped:

1. You land on the next free square in a straight line. If there is another pawn there, you keep jumping, over two or three
   pawns.
2. If going straight leads nowhere (a wall, the edge, or pawns with no way past them), you may turn to either side of the
   pawn you are over, and the same rule applies from there.
3. A jump never goes through a wall.

With two pawns this is exactly Walls' rule, straight and diagonal jumps included.

**There is always a move.** The walls leave every pawn a path to the crown. Follow it, jumping any pawn in the way: the first
free square on it is a legal landing, or a jump found another one before. The crown itself is always free while the game is on. That
is why no rule for passing is needed.

The turn in rule 2 is what makes this true. Checked on 2026-12-31 with a throwaway script: 1.5 million pawns in random positions
on a 5×5 board, crowded together on purpose, so far more blocked than in a real game.

| Jump rule                   | Pawns with no move |
| --------------------------- | ------------------ |
| Over one pawn only          | 136,138            |
| Over several, straight only | 60,733             |
| Over several, able to turn  | 0                  |

### Leaving the game

A player can leave at any time, also during somebody else's turn, after confirming it.

- Their pawn goes away. Their walls stay.
- Their turns are skipped, and their path no longer has to stay open.
- When one player is left, they win.
- When no person is left, only bots, the game ends without a winner.

**Absent players are taken out.** A player who hasn't moved 24 hours after the turn reached them leaves the game, exactly as if they
had chosen to. Somebody else leaving meanwhile doesn't restart the 24 hours.

## Bots

Getting four people together is hard, so two or three can play, with bots in the empty seats.

- **Two people sit opposite each other,** so the turns go person, bot, person, bot.
- **Every bot plays to win,** and its walls go against whoever is closest to the crown, person or bot. Bots that only went
  against people would look like a team.
- **One level,** about as strong as Walls' Normal. Walls' own bot can't be reused: it scores my path against one opponent's.
- **Playing alone** against three bots comes last, in a phase of its own ([plan](../plans/walls-four.md#5-playing-alone)). Nobody is
  waiting, so the 24 hours don't apply: a forgotten game expires after 7 days, like any other against the bot.
- Bots never leave. A rematch has the same people and the same bots.

## State and moves

Squares are `row * 11 + column` from the top left, and wall anchors `row * 10 + column`, as in [Walls](walls.md#coordinates).

| Seat  | Side   | Square | Index |
| ----- | ------ | ------ | ----- |
| 0     | Bottom | `f1`   | 115   |
| 1     | Left   | `a6`   | 55    |
| 2     | Top    | `f11`  | 5     |
| 3     | Right  | `k6`   | 65    |
| Crown | Middle | `f6`   | 60    |

| Field   | Meaning                                                                                             |
| ------- | --------------------------------------------------------------------------------------------------- |
| `pawns` | Each seat's square, or `null` once they have left                                                   |
| `walls` | Each seat's walls, `{ h, v }` with sorted anchors. Walls left are 7 minus these                     |
| `turn`  | The seat to move                                                                                    |
| `last`  | Each seat's last pawn move or wall, or `null`: to mark them, and to show the bots' moves one by one |

A move is `{ to }`, `{ h }` or `{ v }`, as in Walls, or `{ action: 'resign' }` to leave, as in [Chess](chess.md).

Move errors: Walls' own (`not_your_turn`, `finished`, `invalid_square`, `invalid_anchor`, `no_walls_left`, `wall_overlaps`,
`wall_blocks_path`) and `already_out`.

## In the chat

`/wallsfour` posts an invitation that shows who has joined, "2/4", with **Join** and **Leave**. The game starts by itself when the
fourth person joins. From the second person on there is also **Start with bots**, which only works for whoever sent the invitation: the
game can't know whether somebody else is about to join. Once it has started nobody can take a bot's seat.

When the game starts, the message has the button that opens the Mini App. The message changes again when the game ends, with the
winner and a rematch for the same players.

Turn notices work as in every Mini App game ([ADR 0018](../adr/0018-turn-notifications.md)).

## In the Mini App

- **Everybody sees the same board,** never turned: with the goal in the middle nobody needs their side at the bottom, and
  "the horizontal wall on the left" means the same to all.
- **Colours:** red, green, blue and yellow for seats 0 to 3, on pawns and walls. Colour alone isn't enough: the player's name is
  always next to it, and your own pawn is marked.
- **Header:** four compact boxes with the colour, the name and the walls left. The box of the player to move stands out,
  and that of whoever has left is faded.
- **Pawn moves:** the squares you can reach are marked, jumps included, so nobody has to work them out. Tap one.
- **Walls:** dragged from the tray, as in Walls.
- **Bots' moves:** shown one after another, never all at once, so you can follow what each one did.
- **Size:** on a 375 px phone a square is about 31 px, so the board uses the whole width. Tapping and dragging on it is the first
  thing to try on a real phone.

## Not in the first version

- **One person against three bots.** It is the last phase of the plan.
- **Levels for the bots.**
- **Competitive mode.** The clocks are built for two players.
- **Boards with two or three pawns, and teams.**

## Open questions

- **Is starting too big an advantage?** The crown is only 5 steps away.
- **Is shutting yourself in with the crown too strong?** When the only way out of an area is the crown, no wall can stop whoever is
  inside. In the [position this design came from](#the-position-it-came-from) that wins the game.

Both are measured before drawing the board ([plan](../plans/walls-four.md)). The number of walls is what to adjust first.

### The position it came from

The design came from a picture of an 11×11 board, with four pawns, a crown and 27 walls. The players had 0, 1, 0 and 0 walls left,
which gives the 7 walls each. It is a good test for the engine: rows and columns count from 0 at the top left, and a wall is the row and
column of its anchor.

| Player | Pawn  | Horizontal walls              | Vertical walls          | Steps to the crown |
| ------ | ----- | ----------------------------- | ----------------------- | ------------------ |
| Red    | (4,5) | (3,3) (5,7) (7,7) (9,4)       | (2,2) (4,6) (6,6)       | 1                  |
| Green  | (6,4) | (2,5) (2,7) (3,5) (7,9) (9,2) | (1,4)                   | 2                  |
| Blue   | (9,2) | (0,1) (2,1) (6,5) (9,6)       | (1,1) (4,3) (5,5)       | 23                 |
| Yellow | (7,7) | (8,5) (8,7) (9,8)             | (4,4) (6,3) (7,4) (8,3) | 50                 |

The steps ignore the other pawns. Red is shut in with the crown, and none of the walls Green could still place stops them.
