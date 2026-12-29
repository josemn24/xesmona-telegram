# Cap Golf

- **Status:** two people can play it with `/golf` (2026-12-29), on `feature/cap-golf` only: it isn't released, or tried in
  Telegram yet, and nobody has played the bot opponent ([plan](../plans/cap-golf.md),
  [the bot's](../plans/cap-golf-bot.md)).
  The numbers are first values from simulations and can still change.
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

| Hole      | Tee        | Centre of the hole | Walls                                    | Sand                  | Water                                      |
| --------- | ---------- | ------------------ | ---------------------------------------- | --------------------- | ------------------------------------------ |
| 1. Bridge | (160, 900) | (430, 150)         | None                                     | None                  | (0, 440)–(230, 600), (370, 440)–(600, 600) |
| 2. U-turn | (110, 900) | (440, 800)         | (230, 1000)–(230, 330)                   | (380, 120)–(560, 260) | None                                       |
| 3. Alley  | (120, 900) | (300, 120)         | (235, 0)–(235, 330), (365, 0)–(365, 330) | None                  | None                                       |

Walls are lines 16 units thick with round ends, at any angle. Sand and water are rectangles, given by two
opposite corners. What counts for them, and for the hole, is the cap's centre.

They replaced the first three on 2026-12-29 ([why](#why-these-holes)).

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

If the saved shots don't lead from the board on screen to the new one, it jumps to it. A shot by the bot waits half a
second with its cap ringed.

Each player's shots, on the hole and in all, go up when a shot ends. Between holes a scorecard shows for 2.6 seconds
before moving on, and it stays at the end of the match.

In development, `pnpm --filter @xesmona/video-capture lab` lets two phones on the same Wi-Fi play each other on the
real match screen, from the address it prints, or one person play the bot, and
keeps each match's result until it stops. There is no Telegram or database. On the same server, `/apps/games/?golfLab=1` is a board on one device for two people or against the bot, where the strength, the hole, the
sand and the bounces can be changed.

## First version

Casual matches. Two people first; the bot follows if the play test goes well. No competitive mode.

## Why these holes

It is a race with some contact, not a duel: that was decided on 2026-12-29, after trying the first holes. So the
holes were chosen for variety, fairness and few draws.

Simulated that day with a throwaway script and the real physics. Both sides were the same bot, which knows about how
many shots are left from each place and misses by about 4° in aim and 8% in strength (standard deviations). People
play differently, so this compares holes and doesn't predict real matches. 2,400 times each hole:

| Hole   | Shots per player | Level | Points for the starter | The other cap was moved | Holed in one |
| ------ | ---------------: | ----: | ---------------------: | ----------------------: | -----------: |
| Bridge |              1.8 |   36% |                     51 |                     11% |          43% |
| U-turn |              3.0 |   42% |                     52 |                     70% |           0% |
| Alley  |              2.2 |   38% |                     47 |                     33% |          22% |

Points are per 100, 50 is fair, and they can be off by about 2 either way. "Holed in one" is per player.

Putting the three together, a match takes 14 shots, the starter gets 48 points and **20% are draws, against 37% for
the first holes** with the same bot. All the trios of nine holes were compared: the best had about the same draws, so
these three were chosen because each asks for something different. A gate, two gates and an island were left out.

**Holes alone don't make hitting the other cap pay.** On none of the nine did a bot that also tried to spoil the
other's position gain a measurable number of shots. Of three rule changes tried on four of the holes, only one helped:
not counting a player's first shot on each hole that moves the other cap. It gained 0.16 to 0.34 shots on three of
them, but it wasn't adopted: the game stays a race.

## Why these numbers

These are from the first three holes, before the ones above.

Simulated on 2026-12-29 with a throwaway script and the real shared physics. Both sides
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

- **The tee has to be shared.** On those holes, side by side, one of them was closer to the way through and decided matches.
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

About 1 shot in 5 moved the other cap. A better bot, on more holes, [found the same](#why-these-holes).

**Scoring by holes won** instead of shots gave more draws: 28% against 18%.

## Open questions

For the play test:

- Is the race fun with two people, and does the contact there is add to it?
- Is the bridge too easy? The bot holes it in one 4 times in 10.
- Is it dull to wait while the other player finishes the hole alone? Up to 7 shots in a row were seen.
- Is the strongest shot right, or is 17 better?
- Does the hole catch caps when it looks as if it should?
- Is a match the right length with three holes?
- Is a draw a good end, or does it ask for a deciding hole?
