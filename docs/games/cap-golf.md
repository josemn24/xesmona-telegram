# Cap Golf

- **Status:** two people can play it with `/golf`, or one against the [bot](#bot) (2026-12-29), on `feature/cap-golf` only: it isn't released
  yet ([plan](../plans/cap-golf.md)). It was tried and liked in the Lab, and works well in Telegram with the test bot.
  The numbers are first values from simulations and can still change. Each round is played on
  one of six holes, drawn at random. All six stay (2026-12-29).
- **Where:** invited to in the chat, played in the Mini App.
- **Name:** "Cap Golf" is a working name. The art is our own, as in the other caps games.
- **Telegram:** game type `cap-golf`, command `/golf`, callback prefix `cg`.
- **Decisions:** [ADR 0022](../adr/0022-deterministic-physics.md) (deterministic physics, shot replay),
  [ADR 0009](../adr/0009-mini-app-sessions-and-realtime.md) (Mini App)

## Rules

Each player has a cap **and a ball**, on the same hole. You pull your cap back and let go, as in Cap Football, to hit your
ball. **The first ball in the hole wins.**

- **One shot per turn,** taking turns, always with your own cap. It may hit anything, the other's ball and cap included.
- **Only balls go in,** and only slowly: too fast, a ball goes past. If your shot sends in the other's ball, the other
  wins.
- **The last shot:** if the player who started holes first, the other has one shot left. If that ball goes in too, it is a
  draw.
- **Both balls with one shot** is a draw too, whoever shoots and whichever goes in first.
- **Shot limit:** 12 each. Then the ball nearest to the hole wins.
- **Water:** a cap or a ball whose centre touches it goes back to where it was before the shot. The shot counts.
- **The hole can't be covered:** a cap that would stay with its centre over it goes back to where it was too.
- **Sand** slows everything down a lot, and the edges of the board and the walls bounce it back.
- **Who starts:** the players take turns starting the rounds.

## The holes

A match is played on one hole. The server draws it for each round, all equally likely, and saves it in the state, so
both players get the same. A rematch never repeats the hole of the round before. The board is 600 × 1000 units, the size of Cap Football's pitch, and both players see it
the same way round. The right half always mirrors the left one. Caps have a radius of 32 and balls of 18, as in Cap
Football. Caps start at (240, 890) and (360, 890), and balls at (250, 800) and (350, 800).

![Plan of the six holes, to scale](../assets/games/cap-golf-holes.svg)

| Hole        | Centre     | Sand                               | Water                             | Walls                                                                                                      |
| ----------- | ---------- | ---------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| The pond    | (300, 170) | (60, 170)–(190, 300), and mirrored | (255, 400)–(345, 550)             | None                                                                                                       |
| The bridge  | (300, 170) | None                               | (0, 440)–(150, 580), and mirrored | (275, 330)–(325, 330)                                                                                      |
| The bunker  | (300, 230) | (180, 110)–(420, 350)              | None                              | (270, 450)–(330, 450)                                                                                      |
| The castle  | (300, 200) | None                               | (190, 345)–(410, 400)             | (190, 310)–(410, 310); (190, 180)–(190, 310), and mirrored                                                 |
| The maze    | (300, 250) | (0, 480)–(130, 600), and mirrored  | None                              | (210, 620)–(390, 620); (300, 540)–(300, 620); (0, 440)–(110, 440), and mirrored; (230, 150)–(370, 150)     |
| The pinball | (300, 200) | None                               | None                              | (265, 580)–(300, 545), (110, 470)–(170, 410), (200, 360)–(240, 320) and (90, 250)–(130, 210), all mirrored |

Sand and water are rectangles, given by two opposite corners. Their corners are round, with a radius of 45 or, in a
narrow one, half its width, but not on the edge of the board. The screen draws that same outline (`shapeOf`): what looks
like water is water, and the darker grass and the reeds around it are only a drawing. Walls are lines 16 units thick, with round ends. They are
data, in `packages/games/src/cap-golf/holes.ts`. Something always stands in the straight way from each ball to the hole:
without it, most matches ended in 2 shots.

## Physics

| Item             | Value                                                           |
| ---------------- | --------------------------------------------------------------- |
| Strongest shot   | Speed 13 per step. Cap Football's is 21                         |
| Friction         | 0.7% per step, plus 0.045 for caps and 0.03 for balls           |
| Sand             | 4% per step instead of 0.7%                                     |
| Weight of a ball | 0.6 of a cap's                                                  |
| Bounce           | 0.6 between caps, 0.8 with a ball, 0.55 off the edges and walls |
| Hole             | Catches a ball within 30 units of its centre, under 6 per step  |

## State and moves

| Field      | Meaning                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------ |
| `hole`     | The match's hole, by its place in the list: new ones go at the end                         |
| `pieces`   | Positions `{ x, y }`: seat 0's cap, seat 1's, seat 0's ball, seat 1's. In the hole: `null` |
| `starting` | The seat that started the round                                                            |
| `turn`     | The seat to shoot                                                                          |
| `shots`    | Shots played in the round, by both                                                         |
| `last`     | The last shot, `{ seat, dx, dy, before }`, for the replay                                  |

A move is `{ dx, dy }`: integers, with a length from 32 to 1,000. There is no cap to name. Nothing is hidden, so there is
no `viewFor` and broadcasts carry the state.

## Bot

[The server chooses the shot](../../packages/games/src/cap-golf/ai.ts) by trying some with the real rules. Its shot follows
the same rules as a person's.

| Level  | Shots it compares | How it chooses                                              | Aim error | Strength error |
| ------ | ----------------- | ----------------------------------------------------------- | --------: | -------------: |
| Easy   | 40 at random      | The best one                                                |      ±12° |           ±25% |
| Normal | All 305           | The best one                                                |       ±7° |           ±15% |
| Hard   | All 305           | Of its 10 best, the best on average over 6 tries with error |       ±5° |           ±10% |

- **The shots:** 48 directions all around and 13 at its ball, from one side to the other, at 5 strengths.
- **The best one** wins the match if it can. Otherwise, it leaves its ball nearest to the hole, going round walls and water, and
  its cap near the ball and behind it. It avoids holing the other's ball.
- **The error** is uniform and is added after choosing. Hard's tries with error keep it away from shots that end in the
  water if they are slightly off.
- **It doesn't try to spoil** the other's position: in a prototype it gained nothing (50 and 51 points of 100).

**Balance.** Points per 100 matches for the first one, on 2026-12-29, on the six holes and taking turns to start:

| Match               | Points | Lowest and highest hole | Matches |
| ------------------- | -----: | ----------------------: | ------: |
| Normal against Easy |     66 |                 62 – 71 |     835 |
| Hard against Normal |     71 |                 61 – 81 |     627 |
| Hard against Easy   |     84 |                 78 – 90 |     922 |

The points can be off by about 4 either way, and by 10 for one hole. The goal was 65–80 against the level below, and over 80 for Hard
against Easy. Two Easy bots took all 24 shots in 30% of matches, and Hard against Normal in 5%. These are bots against
bots: they show that the levels are apart, not how hard each one is for a person. Repeat them if the holes or the
strength change. A shot of Hard's took about 20 ms on a Mac, and 429 ms at worst with six runs at once. It isn't measured on
the server yet.

## On screen

- As in the other caps games, the Mini App plays each shot before it shows its result. If it missed one, it jumps to the
  board.
- **Aiming shows only the cap's way,** as in Cap Football, up to the first thing it touches or the water it would sink in. A line with the ball's way was tried and taken out: without it,
  working out the hit is part of the game.
- **The pull has a curve of 1.5,** against 1.2 in the other caps games: the strongest shot is stronger than at first, and
  soft ones need to stay easy to measure.
- **Balls roll,** with a stripe in their owner's colour, so that they don't look like one more disc.
- In development, `pnpm --filter @xesmona/video-capture lab` lets two phones on the same Wi-Fi play each other on the real
  match screen, or one play the bot, on the hole they choose, from the address it prints. On the same server, `/apps/games/?golfLab=1` is a board on one device for two
  people or against the bot, with the six holes to choose from, where the strength, the size of the hole, the ball and the curve of
  the pull can be changed. It starts with the game's values and counts the results of each hole apart.

## Why a ball

The first version, on 2026-12-29, was three holes with a cap each and no ball: the fewest shots won. It felt like a race.
In simulations hitting the other cap gained nothing on any of nine holes. It was replaced the same day, before its
release; it is in the history of `feature/cap-golf`, up to `e9c0ed9`, with its bot.

With a ball, a shot has two aims, to move the ball and to leave the cap well placed for the next one, and knocking the
other's ball away costs them turns.

## Why these numbers

Simulated on 2026-12-29 with a throwaway bot on the real physics. It looks one shot ahead, knows the way around walls and
water, and allows for its own error. 240–300 matches each, so points, of 100, can be off by about 6 either way. Bots
aren't people: this rules out bad values and doesn't prove good ones.

| Hole        | Error in aim and strength | Shots in all (median) | Points for the starter | Draws | Took all 24 shots | Shots that hit the other's ball |
| ----------- | ------------------------- | --------------------: | ---------------------: | ----: | ----------------: | ------------------------------: |
| The pond    | 4° and 8%                 |                     6 |                     48 |   13% |                1% |                             18% |
|             | 7° and 15%                |                    10 |                     51 |    6% |                4% |                             15% |
| The bridge  | 4° and 8%                 |                     8 |                     66 |    9% |                3% |                             14% |
|             | 7° and 15%                |                    12 |                     63 |    5% |               10% |                             13% |
| The bunker  | 4° and 8%                 |                     6 |                     52 |   17% |                0% |                             15% |
|             | 7° and 15%                |                    10 |                     50 |   10% |                4% |                             14% |
| The castle  | 4° and 8%                 |                    10 |                     41 |    5% |                5% |                             15% |
|             | 7° and 15%                |                    16 |                     40 |    3% |               22% |                             13% |
| The maze    | 4° and 8%                 |                    10 |                     41 |    6% |               14% |                             15% |
|             | 7° and 15%                |                    14 |                     45 |    2% |               25% |                             13% |
| The pinball | 4° and 8%                 |                    10 |                     48 |    8% |               10% |                             21% |
|             | 7° and 15%                |                    14 |                     47 |    4% |               20% |                             16% |

- **The shot was made stronger** after trying it on a phone: speed 13 instead of 10, with a hole of 30 instead of 38. The
  table has the new values; the holes and rules below that were discarded were tried with the old ones.
- **Who starts matters,** most on the bridge, where it helps, and in the castle and the maze, where it doesn't. That is why the starter
  changes every round. On the pond, a strong first shot straight up goes into the water: each cap starts 10
  units to the side of its ball, so the ball goes towards the middle.
- **An open way in is too easy.** The first bridge and bunker ended within 2 shots in 50–63% of matches.
- **Slowing the ball isn't enough.** With sand in the way instead of a wall, every match took about as many shots, and the
  starter got 61–80 points. A short wall made it fair.
- **The bridge may need another change.** It favours the starter, and 11–14% of its shots go into the water.
- **More walls make longer matches.** The first maze, three rows of walls, took all 24 shots in 78% of matches, and the
  first pinball in 38%. Fewer and shorter walls brought them down.
- **The castle and the maze are the longest holes for poor aim:** 22% and 25% of those matches took all 24 shots. The
  castle's moat didn't change the balance. Sand around its hole too made it longer.
- **Sand suits the maze better than water.** With ponds by its hole as well, the starter got 37 points.
- **A lucky first shot can win on the pond:** 3–6% of its matches ended within 2 shots. On the other holes, at most 1%.
- **A lone wall was dull:** a fourth hole with only one, in the middle, was fair, but too plain to keep.
- **Spoiling may pay.** A bot that wanted to got 59 points against one that didn't, but two equal bots gave 53, so it
  isn't proven.
- **The balls have to start close.** On the first map, with them 160 units apart, only 6% of shots hit the other's ball
  and 24% of matches were draws.
- **A narrow gate didn't work:** half the matches ended within 2 shots.

## Open questions

- Is holing the ball too hard without the line?
- Do people want to hit the other's ball, and is it worth a turn?
- Does it feel different from Cap Football?
- Does the starter win too often? The Labs say who started each match.
- Is one match too short? If so, the best of three.
