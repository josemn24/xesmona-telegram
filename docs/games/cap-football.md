# Cap Football

- **Status:** designed (2026-12-13), not built. Outside the roadmap phases.
- **Where:** invited to in the chat, played in the Mini App (a vertical pitch, animated).
- **Name:** "Cap Football" is a working name. Check it before release and keep it generic. Don't
  use "Soccer Stars", "Finger Soccer", "Futchapas" or "Soccer Caps", or copy their art, or the
  flags and team kits they use: the caps, pitch and colours are our own.
- **Type and command (planned):** game type `caps`, command `/caps`, callback prefix `cf`.
- **Decisions:** [ADR 0022](../adr/0022-deterministic-physics.md) (deterministic physics, shot
  replay), [ADR 0005](../adr/0005-play-vs-bot.md) (vs bot),
  [ADR 0007](../adr/0007-opening-mini-apps-from-chats.md) and
  [ADR 0009](../adr/0009-mini-app-sessions-and-realtime.md) (Mini App),
  [ADR 0019](../adr/0019-competitive-mode.md) (competitive mode)

## Rules

Table football with flat caps, as kids play it with bottle caps. Each player has five caps and
there is one ball. On their turn a player flicks **one** of their caps: they pick it, pull back
and let go, choosing direction and strength. The cap slides, hits the ball and other caps, and
everything bounces off the others and the side walls until it all stops. Then it's the other
player's turn.

- **Goal:** the ball wholly over the goal line, between the posts. An own goal counts for the
  other player. After a goal the pieces go back to the kick-off formation and the player who
  conceded kicks off.
- **Win:** the first to **2 goals**. If neither has after **60 shots** (30 each), the player
  with more goals wins; a level score is a draw.
- **Only caps are flicked.** The ball moves only when something hits it.
- **One shot per turn,** whatever happens: no extra turn for touching the ball or scoring.
- **Who starts:** as in every game, vs bot the human starts, and two players take turns starting
  each round (ADR 0005). The starting player kicks off.

Short on purpose: a game of 2 goals lasts a few minutes, which suits groups and the clocks of
competitive mode. "First to 3" and "several touches per turn" are possible variants, not part of
the first version.

## The pitch

Lengths are in pitch units, integers (ADR 0022).

| Item          | Size                                                          |
| ------------- | ------------------------------------------------------------- |
| Pitch         | 600 wide × 1000 long, walls on all four sides                 |
| Goals         | 200 wide (x 200–400), 50 deep behind each end line            |
| Posts         | Circles of radius 8 at each end of the goal mouth             |
| Caps          | Radius 32, mass 1                                             |
| Ball          | Radius 18, mass 0.6                                           |
| Kick-off line | The halfway line; at kick-off every cap stays in its own half |

Seat 0 defends the bottom goal and seat 1 the top one. The Mini App always draws the player's
own team at the bottom: seat 1 sees the pitch turned round. Spectators see seat 0 at the bottom.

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
the mover's side) and the flick as a vector in pitch units, integers. Its length is the strength:
at least `MIN_SHOT`, at most `MAX_SHOT`. The Mini App clamps the pull to `MAX_SHOT`; the server
refuses anything longer. `applyMove` refuses `not_your_turn`, `finished`, `invalid_cap`,
`too_weak` and `too_strong`.

`applyMove` runs the simulation until everything stops (ADR 0022), checks for a goal, puts the
pieces back for a kick-off after one, counts the shot and passes the turn.

**`legalMoves`** can't list a continuous space. It returns a fixed sample: every cap × 16
directions × 3 strengths (240 shots). The Easy and Normal bots draw from it; nothing else needs
the full list.

### The replay

A Realtime update carries the state, not the moves, and the state is the position after the shot.
To show the opponent's shot as it happened, `last` keeps `{ seat, cap, dx, dy, before }`, where
`before` holds the positions of the 11 pieces before the shot. The Mini App runs the same
simulation from `before` with the shot and animates it, then shows the state. As the simulation
is deterministic, the animation ends exactly where the state is (ADR 0022).

Vs bot, the human's shot and the bot's reply are saved together (ADR 0015). The Mini App animates
the human's shot as soon as the finger lifts (its optimistic update), and the update that
arrives then has the bot's shot in `last`, replayed from the position the human's shot left.

## How it is played in Telegram

1. `/caps` in a group or `@bot` in any chat (inline mode) posts an invitation; a second player
   joins, or the creator plays the bot at Easy, Normal or Hard.
2. The message shows the players and a button that opens the game in the Mini App (a `url`
   button with the direct link, ADR 0007). It is edited only when the game ends, with the score
   and the result, and a rematch button.
3. In the Mini App, a vertical pitch fills the screen, with the score and both players above.
   To shoot, the player touches one of their caps and drags **away from** where they want it to
   go, like a slingshot: an arrow shows the direction and strength, and a dotted line its path
   until the first hit. Letting go shoots; dragging back onto the cap cancels. Vertical swipes
   are already disabled in games (`telegram.ts`), so the drag doesn't close the Mini App.
4. Pieces are drawn in SVG and moved with transforms, one frame per simulation step (or a few
   steps per frame). An animation that is still running when the next update arrives finishes
   first; updates wait in a queue.
5. **Haptics** (ADR 0017): a light tap when a shot leaves, a heavier one for a goal, the usual
   ones for your turn, a refused shot and the end of the game.
6. **Turn notices** in groups (ADR 0018) need nothing special: `turn` names the seat awaited.

## Competitive mode

Started by `/caps` in a group, the creator can switch the invitation to competitive mode
(ADR 0019). Proposed preset: **2+3** (2 minutes plus 3 seconds per shot), since aiming takes a
few seconds and a game has at most 60 shots. The opponent's clock starts when the shot is saved,
while their Mini App is still replaying it. The replay lasts a few seconds at most (the step cap
in ADR 0022), and the 3 s increment is meant to make up for it. If that feels unfair in play
tests, the server can add the shot's replay time, which it knows from the simulation, to the
next player's clock. To be tuned in play tests, like the other presets.

## Bot

Every level uses the same simulation, which runs a shot in well under a millisecond, so the bot
can try many shots and keep the best.

- **Easy:** a random shot from `legalMoves` with a cap near the ball, half the time aimed at the
  ball with a big error.
- **Normal:** aims the cap with the clearest line to the ball so the ball heads to the goal, with
  a small random error in direction and strength. With no clear line, it clears the ball away
  from its own goal.
- **Hard:** tries a few hundred shots (each cap, many directions and strengths, plus aimed shots
  at the ball), simulates each and scores the result: a goal, the ball near the opponent's goal,
  the ball far from its own goal, its own goal covered. It keeps the best, with a very small
  error so it doesn't play perfect geometry. It looks one shot ahead only: searching the
  opponent's reply too costs too much for the request.

The error and the number of shots tried are what separate the levels; `rng` is injected, as in
every engine, for deterministic tests.

## Spectators and visibility

Nothing is hidden: no `viewFor`, and `caps` goes in `game_state_is_public`
(`supabase/schemas/30_realtime.sql`) so broadcasts carry the state.

## Open questions

- **A cap parked inside its own goal** can block it for good. Options: forbid caps from crossing
  the goal line (the goal is open to the ball only), or push a cap that stops there back out.
  The first is simpler; decide in the engine.
- **Pieces that end touching** after a shot. The simulation separates overlaps, but integer
  positions may leave two pieces 1 unit inside each other; the engine nudges them apart when it
  rounds.
- **Name.** "Cap Football" is a working name; check it before release.
- **The 60-shot limit and the 2-goal target** are first guesses, to be checked against real game
  lengths.

## Building it

In the order of "Adding a game" in the [README](README.md):

1. **The simulation** in `packages/games/src/caps/physics.ts`, with determinism tests: recorded
   shots whose exact final positions are checked in (golden files), plus property tests (pieces
   stay inside the pitch, nothing overlaps at rest, every simulation stops within the step cap).
2. **The engine** (`engine.ts`) on top of it, and the bot (`ai.ts`), with tests.
3. **The bot app**: `apps/bot-games/src/caps/game.ts` and its entry in `CHAT_GAMES`.
4. **The Mini App screen**: pitch, aiming, replay, haptics; entry in `SCREENS` and
   `GAME_COMMANDS`.
5. **The database**: `caps` in the `game_type` check and in `game_state_is_public`, then the
   migration.
6. **Competitive preset** in `TIME_CONTROLS`.
7. **Play tests** on iOS, Android and desktop: the same recorded shots must end in the same place
   on each (ADR 0022), and the tuning values get their final numbers.
