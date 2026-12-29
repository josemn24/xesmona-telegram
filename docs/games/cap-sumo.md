# Cap Sumo

- **Status:** built (2026-12-28), casual matches against another person or the [bot](#bot); not released.
  The first numbers were kept, but the [open questions](#open-questions) have no recorded answers yet, and
  the full check in Telegram on phones is pending ([plan](../plans/cap-sumo.md),
  [the bot's](../plans/cap-sumo-bot.md)).
- **Where:** invited to in the chat, played in the Mini App.
- **Name:** "Cap Sumo" is a working name. The art is our own, as in Cap Football.
- **Telegram:** game type `cap-sumo`, command `/sumo`, callback prefix `cs`.
- **Decisions:** [ADR 0022](../adr/0022-deterministic-physics.md) (deterministic physics, shot
  replay), [ADR 0009](../adr/0009-mini-app-sessions-and-realtime.md) (Mini App),
  [ADR 0005](../adr/0005-play-vs-bot.md) (vs bot)

## Rules

Two players with four caps each, on a round platform with no edge. On your turn you pull back one of
your caps and let go, as in Cap Football. Push the other player's caps off and keep yours on.

- **A cap is out** as soon as its centre leaves the platform, even in the middle of a shot. It
  doesn't come back, and it hits nothing on its way down. Your own caps can fall too.
- **Win:** the other player has no caps left.
- **Both lose their last cap in the same turn:** the player who shot loses.
- **The platform shrinks** after every 6 shots, 3 each. Caps whose centre is then outside fall. The
  next edge is always drawn, so nobody is caught by surprise.
- **One shot per turn,** whatever happens. There is no pass, but the weakest shot moves a
  cap only 1 unit, which is nearly the same.
- **Shot limit:** after 40 shots, the player with more caps wins; the same number is a draw. No
  simulated match with these rules got that far.
- **Who starts:** the two players alternate each round. Against the bot, the person starts the first one.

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

Casual matches, between two people or against the bot. No competitive mode: it can come later if the game
is fun.

## Bot

[The server chooses the shot](../../packages/games/src/cap-sumo/ai.ts) by trying some with the real rules,
so it knows about falls and the next shrink. Its shot follows the same rules as a person's.

| Level  | Shots it compares                                         | Looks ahead                          | Aiming error |
| ------ | --------------------------------------------------------- | ------------------------------------ | -----------: |
| Easy   | 16 at random from Normal's                                | Its own shot                         |          ±8° |
| Normal | Each cap at each rival and at the centre, at 3 powers     | Its own shot                         |          ±5° |
| Hard   | The same at 5 powers, with hits slightly to each side too | The best reply to each of its 8 best |          ±3° |

It wants more caps than the rival, near the centre and inside the next edge; the result of the match counts
more than all of that. The error is uniform and is added after choosing. If the shot would then lose the match
at once, it plays the one it had chosen.

**Balance.** Points per 100 matches for the first one, 400 matches each, on 2026-12-28:

| Match               | Taking turns to start | The first one never starts |
| ------------------- | --------------------: | -------------------------: |
| Normal against Easy |                77 ± 4 |                     77 ± 4 |
| Hard against Normal |                80 ± 4 |                     75 ± 4 |
| Hard against Easy   |                93 ± 3 |               Not measured |

Against a person the bot starts every other round. The platform shrinks after an even number of shots, so
whoever starts second has the last shot before it. These are bots against bots: they show that the levels are apart, not
how hard each one is for a person. Repeat them if the strength, the shrinking or the start change.

## Showing a shot

As in Cap Football, the Mini App plays the shot before it shows the result. The caps slide, the ones
that cross the edge shrink and fade, and then the platform shrinks if it is due, with the caps left
outside. Only at the end do the caps left, the turn and the winner change. The code is in
`apps/miniapp-games/src/cap-sumo/`: `replay.ts` for the timeline and `playback.ts` for the queue of
shots, which is Cap Football's without a ball, goals or timeouts.

Before the bot shoots, its cap is highlighted for half a second. When it starts the round, opening the
match plays its first shot.

**The caps' look:** solid iron with an enamel centre, drawn by `IronToken.tsx`, because they move slower
than Cap Football's and should look heavier. They keep its colours, marks and radius. The side that shows
below a cap is only drawn: it doesn't count for hits or falls.

**Haptics:** a light tap when a shot leaves and a heavier one when the first cap of a shot falls, felt
as it falls. The rest are the shared ones (ADR 0017).

In development, `/apps/games/?sumoLab=1` is a board on one device, for two people or against
the bot, where the strength, the shrinking and the start can be changed. The bot always plans with the
default numbers.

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

**The last shot before each shrink** is always the second player's, because 6 is even. In 3,000 matches of
another simple bot, with aiming errors from 0.5° to 12°, the starter lost 3,051 caps to the shrinking and the
other player 399. Shooting first makes up for it at usual errors: 47–56 points for the starter from 1.5° up,
but 68 at 0.5°. The first player two caps ahead won 80–88% of the time.

## Open questions

For the play test:

- Is a shot strong enough to feel good? It is a third of Cap Football's.
- Does the shrinking platform feel fair, and is the next edge clear?
- Is a match the right length? The simulated ones have 10–11 seconds of movement plus the time to aim.
- Does the player who falls behind still have a chance? In simulations, seldom.
- Does it feel unfair that the second player, or the bot, always has the last shot before a shrink?
- Can a person beat Easy the first time? A script that always shot at the nearest rival lost its only match.
