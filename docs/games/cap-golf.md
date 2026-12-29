# Cap Golf

- **Status:** the engine and a board for two people on one device are built (2026-12-29), only for development
  ([plan](../plans/cap-golf.md)). The play test is next.
  The rules and numbers are first values from simulations; two people have to play it before anything reaches
  the bot.
- **Where:** invited to in the chat, played in the Mini App.
- **Name:** "Cap Golf" is a working name. The art is our own, as in the other caps games.
- **Telegram:** game type `cap-golf`, command `/golf`, callback prefix `cg`.
- **Decisions:** [ADR 0022](../adr/0022-deterministic-physics.md) (deterministic physics, shot replay),
  [ADR 0015](../adr/0015-extra-turns.md) (several shots in a row),
  [ADR 0009](../adr/0009-mini-app-sessions-and-realtime.md) (Mini App),
  [ADR 0005](../adr/0005-play-vs-bot.md) (vs bot)

## Rules

Two players with one cap each play the same three holes. You pull your cap back and let go, as in Cap
Football. **The fewest shots over the three holes wins;** the same number is a draw.

- **One shot per turn,** taking turns. Once a player has finished the hole, the other plays on alone.
- **Who starts:** the players alternate each hole, so whoever starts the round starts holes 1 and 3. They
  also alternate each round; against the bot, the person starts the first one.
- **The tee** is the same for both. A cap appears with its first shot, so it can't be hit before it has
  played. If the other cap is in the way, the shot is played from beside the tee, 72 units
  to the right or, if that isn't free either, to the left.
- **Holing:** a cap drops in when its centre is over the hole and it is slow enough. Too fast, it goes
  past. It then leaves the board and gets in nobody's way.
- **Hitting the other cap** is allowed. If it drops in, that player has finished with the shots they have
  taken so far.
- **Walls** bounce caps back, and so do the edges of the board. **Sand** slows them down a lot.
- **Water:** a cap whose centre touches it goes back to where it was before the shot, or to the tee if that
  was its first. The shot counts and there is no other penalty. A cap that was pushed in goes back too, at no
  cost to its player.
- **Shot limit:** 8 per hole. A player who takes 8 has finished the hole with 8, holed or not.

## The holes

The board is 600 × 1000 units, the size of Cap Football's pitch, and both players see it the same way
round. Caps have a radius of 32.

![Plans of the three holes, to scale](../assets/games/cap-golf-holes.svg)

| Hole | Tee        | Centre of the hole | Walls                                        | Sand                                        | Water                 |
| ---- | ---------- | ------------------ | -------------------------------------------- | ------------------------------------------- | --------------------- |
| 1    | (300, 900) | (300, 140)         | (200, 520)–(400, 520)                        | (60, 220)–(180, 360), (420, 220)–(540, 360) | None                  |
| 2    | (170, 900) | (460, 160)         | (0, 640)–(340, 640), (260, 340)–(600, 340)   | (40, 400)–(180, 520)                        | None                  |
| 3    | (300, 900) | (300, 150)         | (180, 300)–(240, 240), (420, 300)–(360, 240) | (400, 640)–(560, 760)                       | (180, 450)–(420, 580) |

Walls are lines 16 units thick with round ends, at any angle. Sand and water are rectangles, given by two
opposite corners. What counts for them, and for the hole, is the cap's centre.

These are the holes that were simulated, not final ones. The next ones should have narrower gaps and a
hole that a cap can block, so that the other player matters more ([why](#why-these-numbers)).

## Physics

| Item             | First value                                                     |
| ---------------- | --------------------------------------------------------------- |
| Strongest shot   | Speed 14 per step: slides about 940 units. Cap Football's is 21 |
| Friction, bounce | Cap Sumo's: 0.7% plus 0.045 per step, 0.6 between caps          |
| Walls            | Bounce 0.55, as for caps in Cap Football                        |
| Sand             | 4% per step instead of 0.7%                                     |
| Hole             | Catches a cap within 38 units of its centre, under 5 per step   |

## State and moves

| Field      | Meaning                                                                                             |
| ---------- | --------------------------------------------------------------------------------------------------- |
| `hole`     | The hole being played, 0–2                                                                          |
| `caps`     | Each seat's position `{ x, y }`, or `null` before its first shot and once finished                  |
| `finished` | Whether each seat has finished this hole                                                            |
| `strokes`  | Each seat's shots on each hole                                                                      |
| `starting` | The seat that started the round. With `hole`, it says who starts each hole                          |
| `turn`     | The seat to shoot                                                                                   |
| `shots`    | Shots played in the round                                                                           |
| `recent`   | The last 10 shots, oldest first: `{ seat, dx, dy, hole, before }`, for the [replay](#showing-shots) |

The holes themselves aren't in the state: they are constants in the engine. A round in progress when a hole
changes goes on with the new one, so a hole that is already in production shouldn't change much.

A move is `{ dx, dy }`: integers, with a length from 32 to 1,000. There is no cap to name.

The order of a turn: the cap is placed on the tee if it is its first shot, the shot is simulated, caps are
holed or go into the water during it, and the rest settle on integers. The shot is counted, and then the shot
limit, the end of the hole and the result are checked.

Nothing is hidden, so there is no `viewFor` and broadcasts carry the state.

## Showing shots

As in the other caps games, the Mini App plays each shot before it shows its result.

**What is new is several shots at once.** Cap Football and Cap Sumo save only the last shot, because the bot
answers with one. Here the bot plays on alone after the person holes, all in the same save (ADR 0015). The
most in one save is 10: the person's shot, 8 from the bot to finish the hole, and the bot's first on the
next. So the state keeps the last 10, and the Mini App plays the ones it hasn't shown yet, in order.

Between holes it shows both players' shots for the hole before moving on.

In development, `/apps/games/?golfLab=1` is a board on one device for two people, where the strength, the hole, the
sand and the bounces can be changed.

## First version

Casual matches. Two people first; the bot follows if the play test goes well. No competitive mode.

## Why these numbers

Simulated on 2026-12-29 with a throwaway script and the real shared physics, on the holes above. Both sides
were the same simple bot: it looks one shot ahead and misses by about 4° in aim and 8% in strength
(standard deviations). People play differently, so this rules out bad values and doesn't prove good ones. The script differed in one
detail: a cap whose first shot went into the water stayed on the tee instead of leaving the board. The [real engine](../../packages/games/src/cap-golf), with the
same kind of bot, gave the same picture in 510 matches: 19–20 shots, 18% draws, and 52 points for the starter and
for seat 0.
500 matches each. Points are per 100 matches, 50 is fair, and they can be off by about 4 either way.

| Variant                                | Shots per match (median) | Points for the starter | Points for seat 0 | Draws |
| -------------------------------------- | -----------------------: | ---------------------: | ----------------: | ----: |
| **These rules**                        |                       19 |                     50 |                52 |   18% |
| Two tees side by side                  |                       20 |                     58 |                25 |   14% |
| Strongest shot 17 instead of 14        |                       17 |                     51 |                51 |   12% |
| One more shot for going into the water |                       19 |                     53 |                49 |   19% |

- **The tee has to be shared.** Side by side, one of them was closer to the way through and decided matches.
- **Length:** each player takes about 2.7, 4.4 and 2.7 shots on the three holes. Caps move for 17 seconds
  in all, plus the time to aim.
- **The limit of 8** was reached about 3 times in 100 matches.

**Hitting the other player didn't pay.** A bot that also tried to spoil the other's position, against one that
ignored it. Points are for the first:

| Variant                                | Points |
| -------------------------------------- | -----: |
| These rules                            |     50 |
| Wanting to spoil twice as much         |     48 |
| One more shot for going into the water |     48 |
| Livelier caps, 1 instead of 0.6        |     46 |

It looks only one shot ahead, so people may find better plays. But about 1 shot in 5 moved the other cap,
and this is the game's main risk: two people playing alone on the same board.

**Scoring by holes won** instead of shots gave more draws: 28% against 18%.

## Open questions

For the play test:

- Is it a duel? Do people hit or block the other cap on purpose, and does it work?
- Is it dull to wait while the other player finishes the hole alone? Up to 7 shots in a row were seen.
- Is the strongest shot right, or is 17 better?
- Does the hole catch caps when it looks as if it should?
- Is a match the right length with three holes?
- Is a draw a good end, or does it ask for a deciding hole?
