# Cap Sumo

- **Status:** built (2026-12-28), casual matches between two people; not released. The check in Telegram on
  phones is pending. The rules are a proposal until the play test in
  [the plan](../plans/cap-sumo.md).
- **Where:** invited to in the chat, played in the Mini App.
- **Name:** "Cap Sumo" is a working name. The art is our own, as in Cap Football.
- **Telegram:** game type `cap-sumo`, command `/sumo`, callback prefix `cs`.
- **Decisions:** [ADR 0022](../adr/0022-deterministic-physics.md) (deterministic physics, shot
  replay), [ADR 0009](../adr/0009-mini-app-sessions-and-realtime.md) (Mini App)

## Rules

Two players with four caps each, on a round platform with no edge. On your turn you pull back one of
your caps and let go, as in Cap Football. Push the other player's caps off and keep yours on.

- **A cap is out** as soon as its centre leaves the platform, even in the middle of a shot. It
  doesn't come back, and it hits nothing on its way down. Your own caps can fall too.
- **Win:** the other player has no caps left.
- **Both lose their last cap in the same turn:** the player who shot loses.
- **The platform shrinks** after every 6 shots, 3 each. Caps whose centre is then outside fall. The
  next edge is always drawn, so nobody is caught by surprise.
- **One shot per turn,** whatever happens. You can't pass.
- **Shot limit:** after 40 shots, the player with more caps wins; the same number is a draw. No
  simulated match with these rules got that far.
- **Who starts:** the two players alternate each round.

## The platform

Lengths are in board units, integers. The platform's centre is (300, 300).

| Item             | Value                                                           |
| ---------------- | --------------------------------------------------------------- |
| Radius           | 300 at the start, 40 less after shots 6, 12, 18, 24 and 30: 100 |
| Caps             | Radius 32, mass 1, as in Cap Football                           |
| Strongest shot   | Speed 7 per step, a third of Cap Football's 21                  |
| Friction, bounce | Cap Football's: 0.7% plus 0.045 per step, 0.6 between caps      |

**Start.** Seat 0's caps are at (300, 390), (200, 455), (400, 455) and (300, 520), each moved by up
to 12 units in x and y so a memorised opening is less reliable. Seat 1's are the same, turned 180°.
Each player sees their own caps at the bottom.

A full shot slides about 325 units, just over half the platform. Head-on, it pushes a cap about 225.

## State and moves

| Field   | Meaning                                                                        |
| ------- | ------------------------------------------------------------------------------ |
| `caps`  | 8 positions `{ x, y }`, or `null` once out: seat 0's are 0–3 and seat 1's 4–7  |
| `shots` | Shots played. The radius comes from it, so it isn't stored                     |
| `turn`  | The seat to shoot                                                              |
| `last`  | The last shot and the caps before it, `{ seat, cap, dx, dy, before }`, or null |

A cap keeps its number after others fall.

A move is `{ cap: 0..3, dx, dy }`, as in Cap Football: integers, with a length from 32 to 1,000.
`applyMove` refuses `not_your_turn`, `finished`, `invalid_cap` (also a cap that is out), `too_weak`,
`too_strong` and `invalid_move`.

The order of a turn: the shot is simulated and caps fall during it, the rest settle on integers, the
shot is counted, the platform shrinks if it is due, and then the result is decided.

Nothing is hidden, so there is no `viewFor` and broadcasts carry the state.

## First version

Two people, casual. No bot, and no competitive mode. Both can come later if the game is fun.

## Showing a shot

As in Cap Football, the Mini App plays the shot before it shows the result. The caps slide, the ones
that cross the edge shrink and fade, and then the platform shrinks if it is due, with the caps left
outside. Only at the end do the caps left, the turn and the winner change. The code is in
`apps/miniapp-games/src/cap-sumo/`: `replay.ts` for the timeline and `playback.ts` for the queue of
shots, which is Cap Football's without a ball, goals, timeouts or a bot.

**Haptics:** a light tap when a shot leaves and a heavier one when the first cap of a shot falls, felt
as it falls. The rest are the shared ones (ADR 0017).

In development, `/apps/games/?sumoLab=1` lets two people play on one device and change the strength,
the shrinking and the start.

## Why these numbers

Simulated on 2026-12-28 with a throwaway script and the real shared physics. Both sides were the same
simple bot, which looks one shot ahead and misses its aim by about 3° or 7° (standard deviation). People
play differently, so this rules out bad values and doesn't prove the good ones.

**Strength.** Line start, platform shrinking by 40 every 6 shots, errors of 2° and 5°, 150 games each.
Points are per 100 games for the player who starts, and 50 is fair.

| Strongest shot     | Shots per match (median) | First cap out | Points for the starter |
| ------------------ | -----------------------: | ------------: | ---------------------: |
| 21, Cap Football's |                      4–5 |        Shot 1 |                  69–69 |
| 13                 |                      5–6 |        Shot 1 |                  65–73 |
| 10                 |                      8–9 |      Shot 1–2 |                  67–74 |
| 8                  |                       12 |        Shot 2 |                  32–39 |

At Cap Football's strength nearly every shot takes a cap off and starting is a big advantage.

**Start.** At strength 7 with errors of 3° and 7°, 400 games each, a match takes 14–18 shots whatever
the start. The diamond above was the closest to fair:

| Start   | First cap out | Points for the starter |
| ------- | ------------: | ---------------------: |
| Diamond |        Shot 5 |                  46–48 |
| Arc     |        Shot 4 |                  41–44 |
| Line    |        Shot 5 |                  39–46 |
| Near    |        Shot 3 |                  38–43 |

**Shrinking.** Strength 7, diamond, 500 games each, so a figure can be off by about 2 points either way:

| Shrinks by  | Shots per match (median) | Points for the starter |  Draws |
| ----------- | -----------------------: | ---------------------: | -----: |
| 40, every 6 |                    16–18 |                  47–49 |     0% |
| 40, every 8 |                    18–20 |                  49–52 |     0% |
| 40, every 5 |                    14–15 |                  55–59 |     0% |
| 30, every 4 |                    15–16 |                  43–44 |     0% |
| Never       |                    33–40 |                  53–58 | 35–53% |

Shrinking is needed: without it a third to half of the matches are draws. Every 6 and every 8 are
both fair; 6 is shorter.

## Open questions

For the play test:

- Is a shot strong enough to feel good? It is a third of Cap Football's.
- Does the shrinking platform feel fair, and is the next edge clear?
- Is a match the right length? The simulated ones have 10–11 seconds of movement plus the time to aim.
- Does the player who falls behind still have a chance?
