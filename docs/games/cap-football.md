# Cap Football

- **Status:** designed (2026-12-13), not built. Outside the roadmap phases.
- **First version:** casual two-player games only. The bot and competitive mode come in a
  later version, once the physics and its tuning have been tried in real games (see
  [Bot](#bot) and [Competitive mode](#competitive-mode)).
- **Where:** invited to in the chat, played in the Mini App (a vertical pitch, animated).
- **Name:** "Cap Football" is a working name. Check it before release and keep it generic. Don't
  use "Soccer Stars", "Finger Soccer", "Futchapas" or "Soccer Caps", or copy their art, or the
  flags and team kits they use: the caps, pitch and colours are our own.
- **Type and command (planned):** game type `caps`, command `/caps`, callback prefix `cf`.
- **Decisions:** [ADR 0022](../adr/0022-deterministic-physics.md) (deterministic physics, shot
  replay), [ADR 0005](../adr/0005-play-vs-bot.md) (vs bot, later version),
  [ADR 0007](../adr/0007-opening-mini-apps-from-chats.md) and
  [ADR 0009](../adr/0009-mini-app-sessions-and-realtime.md) (Mini App),
  [ADR 0019](../adr/0019-competitive-mode.md) (competitive mode, later version)

## Rules

Table football with flat caps, as kids play it with bottle caps. Each player has five caps and
there is one ball. On their turn a player flicks **one** of their caps: they pick it, pull back
and let go, choosing direction and strength. The cap slides, hits the ball and other caps, and
everything bounces off the others and the side walls until it all stops. Then it's the other
player's turn.

- **Goal:** the ball wholly over the goal line, between the posts. It counts the moment the
  ball crosses, during the simulation, which ends there: a ball that goes in and would bounce
  back out is still a goal. An own goal counts for the other player. After a goal the pieces go
  back to the kick-off formation and the turn passes as after any shot, so the other player
  kicks off: after a normal goal that is the player who conceded, after an own goal the player
  who got the point. Nobody ever shoots twice in a row.
- **A ball on the line is not a goal.** A ball that stops part of the way over the line stays
  in play where it is; a cap at the goal mouth can still reach it (see
  [The pitch](#the-pitch)).
- **Caps stay out of the goals.** For caps, the goal mouth is a wall: only the ball can go in, so
  no cap can park inside a goal and block it.
- **Win:** the first to **2 goals**. If neither has after **60 shots** (30 each), the player
  with more goals wins; a level score is a draw. A goal scored with the 60th shot counts before
  the result is decided.
- **Only caps are flicked.** The ball moves only when something hits it.
- **One shot per turn,** whatever happens: no extra turn for touching the ball or scoring.
- **Who starts:** as in every game, two players take turns starting each round, and vs bot (later
  version) the human starts (ADR 0005). The starting player kicks off.

Short on purpose: a game of 2 goals lasts a few minutes, which suits groups and the clocks of
competitive mode. "First to 3" and "several touches per turn" are possible variants, not part of
the first version.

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

**The ball on the line.** The ball is a goal once it is wholly over the line: its centre more
than 18 units past it, strictly. A ball that stops with its centre between 0 and 18 units past
the line is in play. A cap stops at the goal mouth with its centre 32 units in front of the
line, so it can still touch that ball (32 + 18 = 50, the sum of the radii, is the farthest it
reaches). When the engine rounds the positions at rest, it never moves the ball to or past the
goal threshold (ADR 0022).

**Kick-off formation** (1–2–2, mirrored for seat 1): a keeper in front of the goal, two
defenders, two forwards near the halfway line, the ball on the centre spot. The exact positions
are constants in the engine, tuned in play tests.

Masses, friction, bounciness and the strongest shot are **tuning values**: the first numbers are
guesses, and play tests on phones decide them (as the competitive presets were tuned).

## State and moves

| Field   | Meaning                                                                 |
| ------- | ----------------------------------------------------------------------- |
| `caps`  | 10 positions `{ x, y }`, integers: seat 0's caps 0–4, seat 1's caps 5–9 |
| `ball`  | The ball's position `{ x, y }`, integers                                |
| `score` | `[seat 0's goals, seat 1's goals]`                                      |
| `shots` | Shots played so far, for the 60-shot limit                              |
| `turn`  | The seat to shoot                                                       |
| `last`  | The last shot and the positions before it, for the replay (see below)   |

Everything is at rest between turns, so the state has positions and no velocities.

A move is a shot, stored as `{ cap: 0..4, dx, dy }`: one of the mover's own caps (numbered from
the mover's side: `cap` is piece `cap` for seat 0 and piece `5 + cap` for seat 1) and the flick
as a vector in pitch coordinates (see [The pitch](#the-pitch)), integers. Its length is the strength:
at least `MIN_SHOT`, at most `MAX_SHOT`, checked in integers as `dx² + dy²` against
`MIN_SHOT²` and `MAX_SHOT²`, with no square root. The Mini App clamps the pull to `MAX_SHOT`; the
server refuses anything longer. `applyMove` refuses `not_your_turn`, `finished`, `invalid_cap`,
`too_weak` and `too_strong`.

`applyMove` runs the simulation until everything stops or the ball crosses a goal line
(ADR 0022), puts the pieces back for a kick-off after a goal, counts the shot and passes the
turn.

**`legalMoves`** can't list a continuous space. It returns a fixed sample: every cap × 16
directions × 3 strengths (240 shots). The Easy and Normal bots (later version) draw from it;
nothing else needs the full list.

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

Vs bot (later version), the human's shot and the bot's reply are saved together (ADR 0015), and
the update that arrives has the bot's shot in `last`, replayed from the position the human's
shot left.

## How it is played in Telegram

1. `/caps` in a group or `@bot` in any chat (inline mode) posts an invitation and a second
   player joins. In the first version the engine has no `chooseMove`, so the invitation doesn't
   offer "Play vs bot" (ADR 0012); with the bot, the creator can play it at Easy, Normal or Hard.
   **`/caps` in a private chat with the bot** would post an invitation nobody can join, since
   only the creator is there. While the game has no bot, the bot answers it instead with a short
   text (invite a friend with `@bot` in any chat, or use `/caps` in a group) and a button that
   opens inline mode in another chat (`switch_inline_query`). Cap Football is the first game
   without a bot, so this is new in `invitations.ts`; any later game without one gets it too.
2. The message shows the players and a button that opens the game in the Mini App (a `url`
   button with the direct link, ADR 0007). It is edited only when the game ends, with the score
   and the result, and a rematch button.
3. In the Mini App, a vertical pitch fills the screen, with the score and both players above.
   To shoot, the player touches one of their caps and drags **away from** where they want it to
   go, like a slingshot: an arrow shows the direction and strength, and a dotted line its path
   until the first hit. Letting go shoots; dragging back onto the cap cancels. Vertical swipes
   are already disabled in games (`telegram.ts`), so the drag doesn't close the Mini App.

   **Dragging near the edge.** Shooting upwards means dragging downwards, and the keeper sits
   near the bottom of the screen, where there is little room. So:
   - The strongest shot takes a short drag, a fixed distance in screen pixels (a first guess of
     about 120 px), not a length in pitch units that grows with the screen.
   - The drag captures the pointer (`setPointerCapture`), so it keeps working outside the pitch
     and over the score bar.
   - A cap can be picked a little outside its drawn edge (a touch radius larger than the cap).
   - The drag distance and the touch radius are tuning values, decided in the prototype.

4. Pieces are drawn in SVG and moved with transforms. The Mini App runs the whole simulation
   first and keeps the positions of every step, then plays them back at a fixed number of steps
   per second, whatever the frame rate: the animation's length and the moment of a goal are
   known before it starts. An animation that is still running when the next update arrives
   finishes first; updates wait in a queue.
5. **Haptics** (ADR 0017): a light tap when a shot leaves, a heavier one for a goal, the usual
   ones for your turn, a refused shot and the end of the game. Each one fires when the animation
   reaches its moment, not when the state arrives (see [Showing a shot](#showing-a-shot)).
6. **Turn notices** in groups (ADR 0018) need nothing special: `turn` names the seat awaited.

### Showing a shot

The shared `useGame` applies the optimistic move at once and computes the haptics and the status
line from that state. For the other games that is right; here a shot takes seconds to play out,
so the player would see "You win!" and feel the win before the ball reaches the goal. The screen
therefore separates the state it has (confirmed or optimistic) from the state it shows:

- **In shared code, one hook point.** `useGame` accepts an optional shown snapshot: the haptics
  are computed from it instead of from the latest state. `GameShell` already takes the snapshot
  it draws as a prop, so the screen passes it the shown one. Other games pass nothing and work
  as today.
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

The score, the turn and the result shown are always those of the shown state, so they change when
the ball goes in on screen.

## Look and feel

The pitch has a look of its own inside the usual `GameShell`, with the shared type, players,
status line and controls. Starting points, to be settled in the prototype: a dark green pitch with
white lines and faint stripes; round caps with a rim and a contact shadow, one team blue and the
other orange, with different marks so colour isn't the only cue; a white ball with dark detail; a
glow on the picked cap; an arrow that changes colour with the strength; a dashed path that marks
the first hit; a short celebration on the pitch after a goal. The art is our own (see the name
note above).

## Competitive mode

Not in the first version: `caps` has no entry in `TIME_CONTROLS`, so invitations don't offer
it (ADR 0019). When it comes:

Started by `/caps` in a group, the creator can switch the invitation to competitive mode.
Proposed preset: **2+3** (2 minutes plus 3 seconds per shot), since aiming takes a few seconds
and a game has at most 60 shots. The opponent's clock starts when the shot is saved, while their
Mini App is still replaying it, and a replay can last up to the step cap (about 10 s,
ADR 0022). So the server adds the shot's replay time to the next player's clock: it knows it
exactly, from the number of steps the simulation ran, plus the goal celebration when the shot
scored. Both are deterministic, so the clock agrees with what the players see. The preset is
tuned in play tests, like the others.

## Bot

Not in the first version (no `chooseMove`, so no "Play vs bot"). When it comes:

Every level uses the same simulation, which is cheap and pure, so the bot can try many shots and
keep the best. A long shot can run hundreds of steps with substeps, though, and the bot runs in
the server's only Node process, next to the bots and the API: it must not hold the event loop
for long.

- **Easy:** a random shot from `legalMoves` with a cap near the ball, half the time aimed at the
  ball with a big error.
- **Normal:** aims the cap with the clearest line to the ball so the ball heads to the goal, with
  a small random error in direction and strength. With no clear line, it clears the ball away
  from its own goal.
- **Hard:** tries as many shots as fit in a **time budget** (about 50 ms per move, measured
  and tuned), not a fixed count: aimed shots at the ball first, then each cap with many
  directions and strengths. It simulates each and scores the result: a goal, the ball near the opponent's goal,
  the ball far from its own goal, its own goal covered. It keeps the best, with a very small
  error so it doesn't play perfect geometry. It looks one shot ahead only: searching the
  opponent's reply too costs too much for the request.

The error and the number of shots tried are what separate the levels; `rng` is injected, as in
every engine, for deterministic tests. A time budget makes Hard's move depend on the machine's
speed, so its tests fix the number of shots instead of the time.

## Spectators and visibility

Nothing is hidden: no `viewFor`, and `caps` goes in `game_state_is_public`
(`supabase/schemas/30_realtime.sql`) so broadcasts carry the state.

## Open questions

- **Name.** "Cap Football" is a working name; check it before release.
- **The 60-shot limit and the 2-goal target** are first guesses, to be checked against real game
  lengths.

## Building it

In the order of "Adding a game" in the [README](README.md).

**First version (casual):**

1. **The simulation** in `packages/games/src/caps/physics.ts`, with determinism tests: recorded
   shots whose exact final positions, number of steps and goal step (if any) are checked in
   (golden files), plus property tests (pieces stay inside the pitch, no cap enters a goal,
   nothing overlaps at rest, rounding never makes a goal, every simulation stops within the step
   cap). The golden shots cover the weakest, strongest and diagonal shots, head-on, glancing and
   chained hits, walls and corners, a post, both posts, a goal and a ball stopped on the line. A
   test reads the file and fails on any `Math.*` call outside the allowed list and on the `**`
   operator (ADR 0022). A measure of the worst case (most pieces moving, longest shot) on the
   server comes with it, for the bot later.
2. **A playable prototype** before the full game: a hidden screen in the Mini App's dev build
   where one person moves both teams on the real pitch, with the tuning values editable. It is
   where the feel is judged (friction, bounces, strongest shot, drag distance, formation) and the
   same screen later checks the golden files on phones (ADR 0022).
3. **The engine** (`engine.ts`) on top of the simulation, with tests for the rules: own goal,
   the winning goal, a goal on the 60th shot, a draw. No `chooseMove` yet. Exported as
   `@xesmona/games/caps` in `packages/games/package.json`.
4. **The Mini App screen**: pitch, aiming, the playback queue and the hook point in `useGame`
   ([Showing a shot](#showing-a-shot)), the goal celebration, haptics; entry in `SCREENS` and
   `GAME_COMMANDS`. Tests for the queue's cases.
5. **The bot app**: `apps/bot-games/src/caps/game.ts`, its entry in `CHAT_GAMES`, and the answer
   to `/caps` in a private chat.
6. **The database**: `caps` in the `game_type` check and in `game_state_is_public`, then the
   migration. Also `caps: 'Cap Football'` in the admin panel's `GAME_NAMES`
   (`apps/miniapp-admin/src/format.ts`). The migration is pushed before the deploy that ships the
   command; the Mini App and the commands menu ship together with the server.
7. **Play tests** on iOS, Android, macOS and Windows: the same recorded shots must end in the same
   place on each (ADR 0022), and the tuning values get their final numbers.

**Later version:**

8. **The bot** (`ai.ts`): Easy, Normal and Hard as above, with tests.
9. **Competitive mode**: the preset in `TIME_CONTROLS` and the replay time added to the next
   player's clock.
