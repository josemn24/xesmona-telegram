# Plan: golf with a ball

Status: a prototype in the Lab, on `feature/cap-golf` (2026-12-29). It was tried and liked that day; how many matches,
and whether against somebody, wasn't noted. The bot, the server and the database don't know it.

## Why

[Cap Golf](../games/cap-golf.md) is a race: hitting the other cap gains nothing. Here each player has a cap **and a
ball**, on a single hole, and the first ball in wins. Two things should make it golf: placing the cap for the next
hit, and knocking the other's ball away.

## Rules

- One shot per turn, always with your own cap. It may hit anything.
- Only balls go in. If your shot sends in the other's ball, the other wins.
- If the player who started holes first, the other has one last shot. If that goes in, it is a draw.
- 12 shots each. After that the ball nearest to the hole wins.
- Whatever goes into the water returns to where it was before the shot. So does a cap that would stay over the hole.
- The players take turns starting the matches.

The map is the same for both sides: a pond in the middle and sand on both sides of the hole. The two balls start 100
units apart, so either can be hit from the first shot.

## Trying it

- `pnpm --filter @xesmona/video-capture lab`, and on a phone in the same Wi-Fi the address it prints, with the path
  `/apps/games/?ballGolfLab=1`. Two people take turns on the same phone.
- Only the cap's own way shows, as in Cap Football. A line with the ball's way was tried first and taken out on
  2026-12-29: it is better without it. It is still in the tuning, off, to compare.
- The balls roll, with a stripe in their owner's colour, so that they don't look like one more disc.
- The strength, the hole and the ball can be changed there too.
- It counts wins, draws, matches won by distance, shots, minutes and shots that hit the other's ball.

## What the simulations say

A throwaway bot on the real physics: it looks one shot ahead and allows for its own error. 240–300 matches each, so
points can be off by about 6 either way. Bots aren't people: this rules out bad values and doesn't prove good ones.

| Error in aim and strength | Shots in all (median) | Points for the starter | Draws | Took all 24 shots | Shots that hit the other's ball |
| ------------------------- | --------------------: | ---------------------: | ----: | ----------------: | ------------------------------: |
| 4° and 8%                 |                     6 |                     60 |   16% |                1% |                             18% |
| 7° and 15%                |                     8 |                     60 |    7% |                5% |                             15% |

- **Holing is possible,** so it isn't too hard for a player who aims reasonably well.
- **Starting is an advantage,** about 60 points of 100, even with the other's last shot. That is why the starter
  changes every match. With a wider pond, in front of both balls, it was fair, but the natural first shot, straight ahead,
  always went into the water. Other strengths, holes and distances between the balls gave 56–64.
- **Spoiling may pay.** A bot that wanted to got 59 points against one that didn't, but two equal bots gave 53, so it isn't
  proven. This bot plans a single shot, and people may find better.
- **The balls have to start close.** On the first map, with them 160 units apart, only 6% of shots hit the other's ball
  and 24% of matches were draws.
- **A narrow gate didn't work:** half the matches ended within 2 shots.

## Questions for the play test

- Is holing the ball fun, or frustrating? Is it too hard without the ball's line?
- Do you want to hit the other's ball, and is it worth a turn?
- Does placing the cap matter?
- Does it feel different from Cap Football?
- Does the starter win too often? The Lab counts it.
- Is one match too short? If so, more shots to the hole, or the best of three.

## After it

- **Go on:** it replaces Cap Golf's rules, holes, screen and bot. The type, the command and the migration stay. The bot
  has to be written again, because it must place the cap as well as aim.
- **Stop:** delete `packages/games/src/ball-golf` and `apps/miniapp-games/src/ball-golf`, and Cap Golf goes on as it was.
