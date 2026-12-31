# Cap Football

- **Status** — Casual matches against another player (2026-12-13) or the [bot](#bot)
  (2026-12-14). See [validation](../spikes/cap-football-results.md).
  [Formations](#formations) (ADR 0023) and [competitive mode](#competitive-mode) (ADR 0024) are
  in production. Both ADRs stay proposed until the play tests on phones pass.
- **Where:** invited to in the chat, played in the Mini App (a vertical pitch, animated).
- **Name:** "Cap Football" is a working name. Check it before release and keep it generic. Don't
  use "Soccer Stars", "Finger Soccer", "Futchapas" or "Soccer Caps", or copy their art, or the
  flags and team kits they use: the caps, pitch and colours are our own.
- **Telegram** — Game type `caps`, command `/caps`, callback prefix `cf`.
- **Decisions:** [ADR 0022](../adr/0022-deterministic-physics.md) (deterministic physics, shot
  replay), [ADR 0005](../adr/0005-play-vs-bot.md) (vs bot),
  [ADR 0007](../adr/0007-opening-mini-apps-from-chats.md) and
  [ADR 0009](../adr/0009-mini-app-sessions-and-realtime.md) (Mini App),
  [ADR 0019](../adr/0019-competitive-mode.md) and
  [ADR 0024](../adr/0024-cap-football-competitive-mode.md) (competitive mode, proposed),
  [ADR 0023](../adr/0023-cap-football-formations.md) (formations, proposed)

## Rules

Table football with flat caps, as kids play it with bottle caps. Each player has five caps and
there is one ball. On their turn a player flicks **one** of their caps: they pick it, pull back
and let go, choosing direction and strength. The cap slides, hits the ball and other caps, and
everything bounces off the others and the side walls until it all stops. Then it's the other
player's turn.

- **Goal:** the centre of the ball over the goal line, between the posts. It counts the moment the
  ball crosses, during the simulation, which ends there: a ball that goes in and would bounce
  back out is still a goal. An own goal counts for the other player. After a goal the pieces go
  back to the kick-off formation and the turn passes as after any shot, so the other player
  kicks off: after a normal goal that is the player who conceded, after an own goal the player
  who got the point. Nobody ever shoots twice in a row.
- **A ball on the line is not a goal** until its centre crosses it. A ball that stops short of
  that stays in play where it is, and a cap at the goal mouth can reach it (see
  [The pitch](#the-pitch)).
- **Caps stay out of the goals.** For caps, the goal mouth is a wall: only the ball can go in, so
  no cap can park inside a goal and block it.
- **Win:** the first to **2 goals**. If neither has after **60 shots** (30 each), the player
  with more goals wins; a level score is a draw. A goal scored with the 60th shot counts before
  the result is decided.
- **Only caps are flicked.** The ball moves only when something hits it.
- **One shot per turn,** whatever happens: no extra turn for touching the ball or scoring.
- **Kick-off.** The first shot alternates each round. Against the bot, the person has it in
  the first one (ADR 0005). After a goal, the turn passes as usual.
  The first shot of each round and each restart after a goal have **46% maximum power**.
  Even a miss restores full power for the next turn. Goals still count under the usual rules.

The target is a match of a few minutes. Measure this with two people before adjusting the
rules. "First to 3" and "several touches per turn" are possible variants for later versions.

## The pitch

Lengths are in pitch units, integers (ADR 0022).

| Item          | Size                                                          |
| ------------- | ------------------------------------------------------------- |
| Pitch         | 600 wide × 1000 long, walls on all four sides                 |
| Goals         | 200 wide (x 200–400), 50 deep behind each end line; ball only |
| Posts         | Circles of radius 8 at each end of the goal mouth             |
| Caps          | Radius 32, mass 1                                             |
| Ball          | Radius 18, mass 0.6                                           |
| Kick-off line | The halfway line; at kick-off every cap stays in its own half |

**Coordinates.** One system for the engine, the server, the state and the moves: the origin is
the top-left corner of the pitch, x grows to the right (0–600) and y grows downwards (0–1000),
as in SVG. The top goal lies at y −50 to 0 and the bottom one at y 1000 to 1050. Seat 0 defends
the bottom goal and seat 1 the top one.

The Mini App always draws the player's own team at the bottom: seat 1 sees the pitch turned
round (a point `(x, y)` is drawn at `(600 − x, 1000 − y)`). Spectators see seat 0 at the bottom.
The turn is only in the drawing: before sending a shot, seat 1's Mini App turns the vector back
(`(dx, dy)` on screen is `(−dx, −dy)` on the pitch), so moves, states and replays are always in
pitch coordinates.

**The ball on the line.** The ball is a goal once its centre is past the line, strictly. A ball
that stops with its centre on the line or short of it is in play. A cap stops at the goal mouth
with its centre 32 units in front of the line, so it reaches a ball on the line comfortably
(32 + 18 = 50, the sum of the radii, is the farthest it reaches). When the engine rounds the
positions at rest, it never moves the ball past the line (ADR 0022).

Until 2026-12-24 the ball had to be wholly over, its centre more than 18 units past. A ball could
then stop up to 17 units inside the goal, where only a cap almost straight in front could touch
it, and matches stalled for dozens of shots
([measurements](../spikes/cap-football-results.md#goal-line)).

**Kick-off.** Each team starts in the formation its player chose (see
[Formations](#formations)): the ball at (300, 500), the keeper fixed at (300, 928) for seat 0,
the other four pieces from the formation's base coordinates in ADR 0023. At each restart the
engine draws four integer offsets from −12 through +12 from the round's seed, moves one piece of
each pair by them and reflects its partner across the centre line at x = 300, then rotates the
whole team 180° for seat 1. Varying the positions makes a memorised opening less reliable.
Before formations every match started from one 1–2–2 called F3, now gone; its measurements are
in the [results](../spikes/cap-football-results.md#f3-kick-offs).

Masses, friction, bounciness and the strongest shot are **tuning values**: the first numbers are
guesses, and play tests on phones decide them (as the competitive presets were tuned).

## State and moves

| Field           | Meaning                                                                 |
| --------------- | ----------------------------------------------------------------------- |
| `caps`          | 10 positions `{ x, y }`, integers: seat 0's caps 0–4, seat 1's caps 5–9 |
| `ball`          | The ball's position `{ x, y }`, integers                                |
| `score`         | `[seat 0's goals, seat 1's goals]`                                      |
| `shots`         | Shots played so far, for the 60-shot limit                              |
| `turn`          | The seat to shoot                                                       |
| `isKickoff`     | Whether the next shot uses the reduced power limit                      |
| `formationSeed` | Saved generator state for the next formation                            |
| `last`          | The last shot and the positions before it, for the replay (see below)   |

Everything is at rest between turns, so the state has positions and no velocities.

A move is a shot, stored as `{ cap: 0..4, dx, dy }`: one of the mover's own caps (numbered from
the mover's side: `cap` is piece `cap` for seat 0 and piece `5 + cap` for seat 1) and the flick
as a vector in pitch coordinates (see [The pitch](#the-pitch)), integers. Its length is the strength:
32 through 460 at kick-off and 32 through 1,000 in open play. The engine compares
`dx² + dy²` to the squared bounds for the current state. The Mini App scales the full
gesture to that range. The server rejects longer vectors without spending the turn. `applyMove` refuses `not_your_turn`, `finished`, `invalid_cap`,
`too_weak` and `too_strong`.

`applyMove` runs the simulation until everything stops or the ball crosses a goal line
(ADR 0022), puts the pieces back for a kick-off after a goal, counts the shot and passes the
turn.

**`legalMoves`** samples every cap × 16 directions × 3 strengths (240 shots).
The bot can aim freely between these directions, just like a human player.

### The replay

A Realtime update carries the state, not the moves, and the state is the position after the shot.
To show the opponent's shot as it happened, `last` keeps `{ seat, cap, dx, dy, before }`, where
`before` holds the positions of the 11 pieces before the shot. The Mini App runs the same
simulation from `before` with the shot and animates it, then shows the state. As the simulation
is deterministic, the animation ends exactly where the state is (ADR 0022).

After a goal the state already holds the kick-off formation, so the replay has three parts: the
shot until the ball crosses the line, a short goal celebration (about 1.5 s, a constant in the
Mini App) and the pieces moving back to the kick-off formation. The client knows a goal was
scored because its own run of the simulation ends in one, and the score in the state agrees.

The player's own shot is animated as soon as the finger lifts (the optimistic update), from the
same simulation; the update that arrives then is shown once the animation ends. How the screen
does this with the shared `useGame` is in [Showing a shot](#showing-a-shot).

Against the bot, the server saves both shots in one transaction (ADR 0005). The client
receives one update two versions ahead. Its `last.before` is the position after the
human's predicted shot. If the game ended on the human's shot, the server saves only
that shot and advances one version.

The client waits for the confirmed reply and the end of the local animation, including
any celebration and reset. It then highlights only the chosen cap for **500 ms**, keeping
the direction hidden. The delay runs on the same timeline as the shot. HTTP and Realtime
confirmations share a single replay. A reconnect or a gap skips to the saved state.

## How it is played in Telegram

1. `/caps` in private or in a group and inline invitations use the shared **Join** and
   **Play vs bot** menu. Only the creator can select Easy, Normal or Hard. Tapping Join
   on your own invitation explains how to play against the bot. A second person can
   join a shared invitation until a game starts.
2. The message shows the players and a button that opens the game in the Mini App (a `url`
   button with the direct link, ADR 0007). It is edited only when the game ends, with the score
   and the result, and a rematch button. The bot's level appears alongside its name.
   Rematches keep that level. Start a new game to change it.
3. In the Mini App, a vertical pitch fills the screen, with the score and both players above.
   On phones (`ios`, `android`) the screen asks Telegram for fullscreen (`requestFullscreen`,
   Bot API 8.0) and leaves it on exit; desktop and older clients keep the expanded window. The
   page clears the device and Telegram button safe areas (`--tg-viewport-*` variables), and the
   pitch spans the screen's width: the lawn's apron touches the edges.
   To shoot, the player touches one of their caps and drags **away from** where they want it to
   go, like a slingshot: an arrow shows the direction and strength, and a dotted line its path
   up to the first contact or the guide limit. Letting go shoots and dragging back onto the cap cancels. Vertical swipes
   are already disabled in games (`telegram.ts`), so the drag doesn't close the Mini App.

   **Progressive aiming** is the default for human and bot matches. The contact ring
   fades between 200 and 300 pitch units from the selected cap. The dotted line fades
   between 300 and 400 units. A truncated line never ends in a contact ring.
   The guide changes only the display. The lab retains the other presets for comparison.

   **Dragging near the edge.** The hint reads **Kick-off · 46% max power** when the
   player can take a kick-off. The arrow shows absolute power through length and colour.
   All turns use the same pull sensitivity. At the kick-off limit the arrow stops growing,
   **MAX** appears beside the cap and supported devices give one light pulse per drag.
   Normal shots have no badge. The power meter remains available to screen readers.
   The lab defaults to **Limit only**, **Fixed pull** and **Limit buzz**.
   In live matches, full power is 64 CSS pixels from the cap's centre, even when
   the player picks its rim. A cap on the wall of an edge-to-edge pitch is only about 33 px from
   the screen edge (430 px wide), too close to pull it fully outwards. **Edge zoom:** when the
   picked cap's centre is less than the full pull plus 6 px from an edge of the screen, the
   pitch shrinks towards the opposite side (160 ms, no animation with reduced motion) just enough
   to make that room, at most to 0.75 (about 0.91 for a cap on the wall), and comes back on
   release or cancel, before the shot plays. Only the player's own drags zoom.
   - Pick the nearest own cap within a radius of at least 24 px.
   - Capture the pointer with `setPointerCapture` so the pull can leave the pitch.
   - Cancel on a tap, movement under 4 px on screen (not on the pitch, which a zoom moves), release inside the cap, pointer cancellation or
     lost capture. Power increases from the edge of the cap to the full pull.

4. Pieces are drawn in SVG and moved with transforms. The Mini App runs the whole simulation
   first and keeps the positions of every step, then plays them back at a fixed number of steps
   per second, whatever the frame rate: the animation's length and the moment of a goal are
   known before it starts. An animation that is still running when the next update arrives
   finishes first; updates wait in a queue.
5. **Haptics** (ADR 0017): a light tap when a shot leaves, a heavier one for a goal, the usual
   ones for your turn, a refused shot and the end of the game. Each one fires when the animation
   reaches its moment, not when the state arrives (see [Showing a shot](#showing-a-shot)).
6. **Turn notices** in groups (ADR 0018): during the formation setup they name every seat still
   to choose and ask them to "choose your formation(s)"; afterwards `turn` names the seat
   awaited, with the usual "it's your turn". The chat message says both players choose a
   formation during the setup, never who chose what.

### Showing a shot

The shared `useGame` applies the optimistic move at once and computes the haptics and the status
line from that state. For the other games that is right; here a shot takes seconds to play out,
so the player would see "You win!" and feel the win before the ball reaches the goal. The screen
therefore separates the state it has (confirmed or optimistic) from the state it shows:

- **Shared code.** Cap Football opts into `useGame`'s presentation option. Its shown snapshot
  drives `GameShell`, the outcome and haptics. A reducer receives predictions, confirmations,
  refreshes and rejections in order. Other games retain their existing behaviour.
- **In the Cap Football screen, a playback queue.** It keeps the shown state and a queue of
  states to reach. Each new state whose `last` follows from the shown one is played (the shot,
  then the goal celebration and the walk back to the kick-off formation after a goal); when an
  animation ends, the shown state becomes that state, and the next in the queue starts. Input is
  blocked while anything plays.

| Case                                                    | What the screen does                                          |
| ------------------------------------------------------- | ------------------------------------------------------------- |
| The server confirms my shot                             | Nothing more: it was already animated, it is not played again |
| An update arrives while an animation runs               | Queued, played when the current one ends                      |
| The server refuses my shot                              | Stop the animation and jump to the confirmed state            |
| I open a game already under way, or reconnect           | Show the current state, no replay                             |
| Updates were missed (the new `last.before` isn't shown) | Jump to the latest state, no replay                           |
| A rematch starts                                        | Drop the queue and any animation, show the new game           |
| The bot started the round and only it has shot          | Show the kick-off, then play its shot                         |

On rejection, the client restores the confirmed board immediately and locks input until a
fresh snapshot arrives. If the refresh fails, **Refresh match** retries the read. A lost
HTTP response cannot undo a newer Realtime confirmation. The client never resends a shot
automatically. Older versions and callbacks from discarded animations have no effect.

The score, the turn and the result shown are always those of the shown state, so they change when
the ball goes in on screen.

## Look and feel

The pitch has a look of its own inside the usual `GameShell`, with the shared type, players and
controls. `GameShell`'s immersive layout gives it the height left and the full width, with no page
scroll; under the pitch one row holds the status, a hint while it helps (how to shoot until each
player has shot, the kick-off limit) and the shots left. The SVG shows a dark green pitch with
white lines and faint stripes; round caps with a rim and a contact shadow, one team blue and the
other orange, with different marks so colour isn't the only cue; a white ball with dark detail; a
glow on the picked cap; an arrow that changes colour with the strength; a dotted guide that fades
with distance; a short celebration on the pitch after a goal. The art is our own (see the name
note above).

## Formations

Every round, rematches and matches vs bot included, starts with both players choosing a
formation ([ADR 0023](../adr/0023-cap-football-formations.md)). Built in four parts:
[the engine](../plans/cap-football-formations.md),
[public state per save](../plans/cap-football-formations-part-2.md),
[the setup screen](../plans/cap-football-formations-part-3.md) and
[switching it on](../plans/cap-football-formations-part-4.md), which also removed F3, the single
kick-off from before formations.

- **Four formations:** Balanced 1–2–2 (deeper than the old F3), Attacking 1–1–3,
  Defensive 1–3–1 and Diamond 1–1–2–1. The keeper is fixed and the ±12 variation stays.
  Coordinates are in the ADR.
- **Chosen in a lobby before each round:** a setup phase in the engine, as the fleet in Sink the
  Fleet. Both players choose at the same time. Neither sees the other's choice until both are
  in, and both formations appear on the pitch at the first kick-off.
- **Fixed for the round:** after a goal each team goes back to its own formation. A rematch
  starts a new setup, so the formation can change between matches.
- **The setup screen:** four cards drawn to scale in the player's colour, each with a one-line
  description. The last choice is preselected, so confirming is one tap. Then the screen shows
  "Waiting for Ben to choose…". Until the first shot the footer names the opponent's
  formation. In the Lab (`?capsLab=1`) each team's formation can be chosen and the setup screen
  previewed.
- **Default:** Balanced. It is the weakest formation against the others (44–48 points per 100
  games), but its mirror match, the most common, stays balanced.
- **Vs bot:** the bot chooses at random, never from the human's choice, in the same save.
- **Kick-off limit:** 46%, lowered from 47% with the goal-line rule: at 47% a few straight
  central kick-offs crossed the line ([measurements](../spikes/cap-football-results.md#goal-line)).
- **Visibility:** the state is hidden while formations are chosen (`viewFor`) and public again
  after (`isPublic`). From then on, broadcasts carry the state and the player's own shot is still
  animated at once.

## Competitive mode

Built from [ADR 0024](../adr/0024-cap-football-competitive-mode.md) (proposed) and
[its plan](../plans/cap-football-competitive-mode.md); in production.
Its preset is in `TIME_CONTROLS`, so group invitations offer it. It follows ADR 0019 with these
rules of its own:

- **Who and where:** two people, a game started by `/caps` in a group, switched to competitive
  by its creator before anyone joins. Not vs bot, no rematch, no turn notices during play.
- **Lobby:** the formation setup. Choosing a formation is being ready; both must choose within
  2 minutes or the game is cancelled. The clocks start after a 3-second countdown.
- **Preset 3+2:** 3 minutes plus 2 seconds per shot (2+3 until 2026-12-31). A match still ends at 2 goals or after
  60 shots; a level score after 60 shots is a draw.
- **Replays are free:** the next clock starts only once the replay of the last shot is over,
  including the goal celebration and the walk back to the formation. The server knows the exact
  length from the deterministic simulation (ADR 0022).
- **Running out of time gives the opponent a goal,** not the match. The pieces go back to the
  kick-off formation, the player who ran out kicks off (46% power), and both clocks gain
  30 seconds. It is not a shot. If it is the opponent's second goal, they win, and the chat
  says "The deciding goal came from a timeout". The Mini App shows a "TIME!" banner over the pitch,
  then the walk back, and a player can't shoot before their own clock starts. The server
  applies a timeout for a late shot, a viewer's flag call or the clock tick, whichever comes
  first; the database checks the time (`timeout_competitive_game`).
- **Before release:** the device check of the physics (ADR 0022) must pass, since a replay of a
  different length on a phone would cost or give its player time. The preset and the 30-second
  bonus are tuned in play tests.

## Bot

[The server's shot selector](../../packages/games/src/caps/ai.ts) returns an integer vector
for one of the bot's five caps. The same rules validate every human and bot shot.

| Level  | Direction error | Open-play power | Shot selection                    |
| ------ | --------------: | --------------: | --------------------------------- |
| Easy   |             ±4° |         650–960 | 80% geometric play, 20% proximity |
| Normal |             ±2° |         750–990 | Geometric play                    |
| Hard   |           ±1.5° |             975 | Simulate up to 25 candidates      |

Power and angle are nominal values before integer rounding. Errors are uniform. All
levels apply the 460 kick-off limit before evaluating shots. Only the server draws
the errors. Clients replay the saved vector.

**Easy and Normal.** Geometric play looks for an open path to the contact point and
from there to one of three targets in goal. It favours a good angle and a short
approach. If blocked, it looks for an open lane upfield, then compares straight
clearances. Proximity play picks one of the two closest caps and aims at the ball.
If the resulting shot would concede, the bot plans once more. After two failed
attempts it taps the first cap sideways at power 80, reversing the tap if necessary.

**Hard.** Each of the five caps can aim at three direct targets or bank off either
side wall. Hard stops searching after two scoring shots or all 25 candidates.
It picks randomly among tied best shots, favouring goals, field position and
defensive cover. It then applies the aiming error and checks the resulting shot.
If it would concede, Hard uses the original vector or the emergency tap if both
would concede. The final checks are separate from the 25-candidate search.

The [balance run](../spikes/cap-football-results.md#difficulty-balance) checks that
adjacent levels score 65–80 points per 100 games against the next easier level,
and Hard scores over 80 against Easy. Matches against the bot never affect rankings.

## Spectators and visibility

Only the formation setup is hidden (ADR 0023): `viewFor` replaces the opponent's choice with
null until both are in, and spectators see only who has chosen. Outside the setup the view is
the state. Every save stores `isPublic(state)` as `games.state_public`, and the Realtime
trigger (`supabase/schemas/30_realtime.sql`) sends the state when it is true. `caps` is not in
`game_state_is_public`. The Mini App predicts and animates the player's own shot whenever its
snapshot is public, which is always outside the setup.

## Open questions

- **Name.** "Cap Football" is a working name; check it before release.
- **The 60-shot limit and the 2-goal target** are first guesses, to be checked against real game
  lengths.
- **Balanced's strength:** it scores 44–48 points against each other formation since its defenders
  moved forward (2026-12-31). Play tests decide whether it needs another nudge, or Diamond, the
  strongest, a small cut (ADR 0023).

## Gameplay profiles in the development lab

**Tactical is the default for human, bot and competitive matches.** Opening `/apps/games/?capsLab=1` or using
**Restore defaults** selects Tactical. The ball roll comparison uses the selected gameplay
profile. Original preserves the previous physics and controls for comparison in the lab.
Selecting a profile keeps the board and restores the standard ball settings and fixed pull.

| Profile   | Cap vs wall | Cap vs cap | Speed retained after first ball hit | Full pull | Power exponent |
| --------- | ----------- | ---------- | ----------------------------------- | --------- | -------------- |
| Original  | 0.80        | 0.80       | 100%                                | 48 px     | 1.0            |
| Control   | 0.55        | 0.60       | 100%                                | 48 px     | 1.0            |
| Tactical  | 0.55        | 0.60       | 70%                                 | 64 px     | 1.2            |
| Precision | 0.45        | 0.50       | 60%                                 | 72 px     | 1.3            |

Retention multiplies the remaining velocity of the first cap to impart an impulse to the ball,
after the transfer. Ball and post restitution stay at 0.80. Manual shots raise the effective
pull fraction to the profile exponent before applying the power limit.

Use **Bank demo** or shoot manually. Switch profiles and use **Replay** for the same vector
from the same positions, or **Retry by hand** to compare pull sensitivity. The table simulates
all four profiles from that starting board. Distances sum the path at 120 Hz. Walls counts
cap contacts with the pitch boundaries. Speed measures the ball immediately after the first
impulse. Open **Start and finish** to inspect the selected simulation before any goal reset.

## Ball roll and lab comparisons

**Rolling + Visual** is the default for both player-versus-player and bot matches.
The development lab starts with this preset and restores it with **Restore defaults**.
Original, Soft and Rolling are available only in the lab for comparison.

Caps lose 0.7% of their speed plus 0.045 units per step. The ball has its own friction
and braking settings. Below 2 units per step, the ball's constant braking term decreases
linearly from 0.045 to 0.018 as it approaches rest. The first impact and fast travel
retain the original parameters. The Mini App rotates the visible panels through the
distance travelled divided by the ball radius, around an axis perpendicular to travel.
This visual orientation stays local and has no effect on collisions or scoring.

In the development lab, use **Demo shot** for a reproducible straight shot or take a
shot by hand. Change the ball roll preset and press **Replay roll** to play from the saved starting
positions with the same vector. The resulting position becomes the playable board.
The table reports total simulation time and ball path length for each stock preset.

| Preset           | Braking at speed / near rest | Animated panels |
| ---------------- | ---------------------------- | --------------- |
| Original         | 0.045 / 0.045                | No              |
| Soft             | 0.030 / 0.030                | No              |
| Rolling          | 0.045 / 0.018                | No              |
| Rolling + Visual | 0.045 / 0.018                | Yes             |

## Implementation and validation

- [Physics and rules](../../packages/games/src/caps/) are exported as `@xesmona/games/caps`.
  Collisions, friction and settling are in [`discs`](../../packages/games/src/discs/), for any caps
  game to use.
  The engine uses 120 steps per second, at most 1,200 steps per shot and a vector length of
  32–460 at kick-off or 32–1,000 otherwise. Each step is split using the total kinetic energy and the lightest disc's mass.
  The simulation accepts only the operations in [ADR 0022](../adr/0022-deterministic-physics.md).
- [The Mini App](../../apps/miniapp-games/src/caps/) shares the pitch and playback between
  both match modes and the development lab. Open `/apps/games/?capsLab=1` locally or
  `?startapp=caps_lab` on the test Mini App's Telegram link. **Check reference shots** always
  compares the engine defaults with [Node's recordings](../../packages/games/src/caps/golden.json).
  Pulling a cap (power, edge zoom, guide and pointer) is in
  [`slingshot`](../../apps/miniapp-games/src/slingshot/), for any caps game to use.
- [The bot](../../apps/bot-games/src/caps/) uses the shared invitation and Mini App API.
  The [database migration](../../supabase/migrations/20261213204857_cap_football.sql)
  enables `caps` and includes the state in broadcasts to the players. The admin panel
  displays the same game name.
- [Recordings](../../apps/bot-games/src/caps/recordings/) hold what 5,000 shots and 30 bot games do,
  to the last bit of every step. A refactor never changes them. A deliberate change to the physics,
  the formations or the bot records them again in the same commit and says why:
  `CAPS_RECORD=1 pnpm --filter @xesmona/bot-games exec vitest run src/caps/recording.test.ts`.
- [The drag test](../../apps/video-capture/README.md#the-drag-test) shoots in the real Mini App in a
  browser and checks the move the server gets.
- [Test results and remaining device checks](../spikes/cap-football-results.md) track
  validation. Apply the migration before a future release of the command and Mini App.
  Cloud migration and deployment are outside this test run.
