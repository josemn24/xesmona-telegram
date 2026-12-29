# ADR 0022: Deterministic physics for Cap Football

- Status: accepted and implemented (2026-12-13), with [device validation](../spikes/cap-football-results.md)
  pending. Revised the same day after two reviews (goals,
  allowed operations, engines to check, replay after a goal, the ball on the line, coordinates,
  overlaps, glancing hits)
- Builds on: ADR 0009 (Mini App sessions and Realtime), ADR 0012 (`GameEngine` v2), ADR 0015
  (the bot's moves in the same save), ADR 0016 (clients get states, not moves)

## Context

[Cap Football](../games/cap-football.md) is the first game whose moves are continuous and whose
result comes from physics: a shot is a vector, and the caps and the ball slide, collide and bounce
until they stop. Every other game has a small, discrete set of moves and a result that follows
from simple rules.

Two places run the rules: the server, which is the authority and saves the result, and the Mini
App, which animates the shot as it happens, both for the player's own shot (the optimistic
update) and for the opponent's, which arrives through Realtime. If the two simulations can give
different results, the player sees the ball go in and then sees it jump out, or the reverse.

The Mini App runs in several JavaScript engines: JavaScriptCore in WKWebView on iOS and macOS and
in WebKitGTK on Linux, V8 in the Android System WebView and in WebView2 on Windows. Telegram Web
runs in whatever browser opens it, which can be Firefox (SpiderMonkey). The server runs V8 in
Node.

Realtime broadcasts carry the game's state, not its moves (ADR 0009, ADR 0016), and the state is
the position after the shot. On its own that's not enough to animate the opponent's shot.

## Decision

1. **Our own simulation, no physics library.** The game needs circles against circles and against
   straight walls, posts, goal mouths that only the ball goes through, friction and bounces:
   likely 400–600 lines in `packages/games/src/caps/physics.ts`. Libraries (Matter.js, Planck.js and others) bring much
   more than that, use trigonometry inside, and make no promise of the same result in different
   engines. A small simulation of our own is easy to read, test and keep pure.

   **Split 2026-12-28.** What any caps game needs (collisions, friction, substeps and the
   separation in point 4) moved to `packages/games/src/discs`, with identical results. `physics.ts`
   keeps the pitch, the goals and the order of each step. Cap Sumo (`cap-sumo/physics.ts`) is the
   second game on it, under the same rules and with recorded shots of its own.

2. **Only arithmetic that every engine rounds the same way.** ECMAScript Numbers are IEEE-754
   doubles, and `+`, `-`, `*`, `/` and `Math.sqrt` are correctly rounded, so they give the same
   bits in every engine (JavaScript has no extended precision and doesn't fuse multiply and add).
   `Math.sin`, `cos`, `atan2`, `exp`, `pow`, `hypot` and the rest are "implementation-approximated"
   by the spec and may differ between engines, so the simulation never calls them, and the same
   goes for the `**` operator, which is `Math.pow`. Directions are vectors, never angles; a length
   is `Math.sqrt(x * x + y * y)`. A test that reads `physics.ts` and every
   file it imports allows only `Math.sqrt`, `abs`, `min`, `max`, `floor` and `round` (all exact) and
   fails on any other `Math.*` call and on `**`.
3. **Fixed steps in a fixed order.** The simulation advances in a constant time step, never one
   based on the frame rate. A step is split into substeps so no piece moves more than half the
   ball's radius at once, which stops fast pieces from passing through each other. Contacts are
   checked at the end of each substep, so a glancing touch inside one substep can be missed; at
   9 units per substep the deepest touch missed against the thinnest pair (ball and post, radii
   18 and 8) is about 0.4 units, less than the integer step of the state. That is accepted: it
   is identical on every engine, so it never splits the server from a client, and it can't be
   seen. Finding the exact first contact between moving pieces would cost much more code for no
   visible gain. Collisions are
   checked and resolved in the same order every time (by piece index), with no `Set` or sort that
   could change the order.
4. **Integers in, integers out.** A shot is an integer vector, and the positions in the state are
   integers, in one system of pitch coordinates shared by the engine, the server and every client
   (the Mini App only turns the drawing round for seat 1; see the game page). The simulation works
   in doubles, and when everything has stopped, the engine rounds each position to the nearest
   integer and then separates any pieces left overlapping, in a fixed way: passes over the pairs
   in index order, each pushing the two pieces apart along the line between their centres and
   clamping them inside the pitch (and caps out of the goals), until no pair overlaps or a pass
   limit (a few passes) is reached; a last check moves any piece still out of place to the
   nearest free integer position, searched in a fixed order. So a state never holds a long
   fraction, rounding errors don't build up from one turn to the next, and the state survives
   `jsonb` and JSON unchanged.
5. **Goals end the simulation.** The ball's crossing of a goal line is checked in every substep,
   in the doubles, before any rounding: the moment its centre is past the line between the posts,
   the simulation stops and the goal counts. The comparison is strict: a ball that stops with its
   centre on the line is in play, and the rounding and separation in point 4 never move a ball at
   rest past the line, so they never make a goal, and a ball on the line is never counted at the
   start of the next shot. The separation keeps every piece inside the pitch. For caps, the goal
   mouths are walls, so a cap never enters a goal.

   **Changed 2026-12-24.** The ball first had to be wholly over the line, its centre more than one
   radius past it. A ball could stop just short of that, almost out of the caps' reach, and the
   match stalled. Letting caps into the goals was rejected: a cap (64 units wide) doesn't fit
   behind the ball in a goal 50 deep, so it couldn't clear it, and it could park there and block
   the goal. A game saved with the ball past the line under the old rule scores on its next shot.

6. **It always stops.** Every piece slows down by friction each step and stops below a minimum
   speed. A step cap (about 10 seconds of game time) ends any simulation that hasn't stopped by
   then: every piece stops where it is. The cap also bounds how long a replay lasts.
7. **The state carries the last shot.** The state has `last`: the seat, the shot and the positions
   of all 11 pieces before it. The Mini App runs the simulation from those positions with that
   shot to animate it, and the animation ends where the state says. After a goal the state holds
   the kick-off formation: the Mini App animates the shot until the goal, a short celebration and
   the pieces going back to the formation. This keeps broadcasts and the API as they are for every
   game. Vs bot, `last` is the bot's shot, played from where the human's
   shot left the pieces; the human's own shot was already animated by the optimistic update
   (ADR 0015).

   **F3 restarts (2026-12-14).** The server draws a seed when creating a round and
   saves the resulting positions and `formationSeed` in the existing JSON state.
   Each formation takes four Park–Miller steps (multiply by 16807 modulo 2147483647)
   for the forward and defender offsets, in x, y order. Products are exact safe integers.
   Mirroring provides the other six outfield positions. Only a goal advances the
   generator during play. A local prediction and a bot reply therefore share the same
   restart even when both moves arrive in one update. No random draws occur in
   `simulate` or `applyMove`. The `isKickoff` flag determines the kick-off limit (460 since 2026-12-24). Open
   play keeps the 1,000 limit and the same velocity scale throughout.

8. **The server's result wins.** When an animation ends, the Mini App shows the state it received,
   so if a simulation ever differs, the pieces jump to the server's positions instead of the game
   disagreeing. With points 2–5 that shouldn't happen; the tests below check it.
9. **No change to `GameEngine`.** `parseMove` checks that a shot names one of the mover's caps and
   that `dx` and `dy` are integers; `applyMove` refuses a shot that is too weak or too strong and
   runs the simulation. `legalMoves` returns a fixed sample of shots (every cap × 16 directions ×
   3 strengths). The bot can also aim at any point between these directions.
10. **Tested for determinism.** Golden files keep recorded shots, the exact positions they end
    in, the number of steps they take and the step of the goal, if any: two runs can end in the
    same kick-off formation after different shots, so positions alone aren't enough. The tests
    fail if any of it changes. The same files are checked on phones
    before release (a hidden screen in the Mini App's dev build, or Playwright on WebKit and
    Chromium later): iOS, Android, macOS and Windows must match the server. Those cover both
    engines Telegram's own apps use, JavaScriptCore and V8; Linux runs JavaScriptCore too.
    Firefox (Telegram Web) is not a release check: point 2 holds in any engine that follows the
    spec, and point 8 covers a device that doesn't. If Playwright comes, its Firefox runs the
    same files at no extra cost.

## Alternatives considered

- **Fixed-point (integer) arithmetic throughout.** Same result everywhere by construction, but
  square roots and divisions in integers make the code harder for no gain while doubles with the
  operations in point 2 already agree. It stays the fallback if a device ever fails the golden
  files.
- **The server sends the path.** The server would record every piece's position frame by frame
  and send it with the state. Nothing to keep deterministic, but each shot becomes kilobytes of
  data in the database and the broadcast, and the player's own shot would still have to wait for
  the server before moving. Not needed while the simulation agrees.
- **A physics library.** See point 1.
- **Broadcasting moves instead of the last shot in the state.** It would change the broadcast and
  the API for every game for one game's sake; `last` is a few hundred bytes in the state.

## Consequences

- `physics.ts` becomes the part of the game that needs the most care: any change to it changes
  where recorded shots end, so the golden files are updated on purpose, in the same commit. The
  same goes for `discs`, where a change reaches every caps game.
- A change to the simulation while games are in progress is harmless: each state is already at
  rest, and the next shot is simulated by the new code on both sides once the Mini App is
  reloaded. A Mini App still running the old code may animate a shot slightly differently and then
  jump to the server's positions (point 8).
- The bot can simulate hundreds of shots per move, since the simulation is cheap and pure. It runs
  in the server's only Node process, so it works to a time budget rather than a count of shots
  ([games/cap-football.md](../games/cap-football.md#bot)).
- Showing a shot takes seconds, so the screen shows a state that lags the one it has; the shared
  `useGame` takes an optional shown snapshot and a callback for predictions, confirmations,
  refreshes and rejections, described in
  [games/cap-football.md](../games/cap-football.md#showing-a-shot). Other games don't change.
- A replay can last up to the step cap, and the server knows its exact length from the number of
  steps: competitive mode adds it to the next player's clock.
- The tuning values (masses, friction, bounciness, the strongest shot) are constants in the
  engine; changing them is a change to the simulation, as above.
- Other physics games (air hockey style, billiards style, a different number of caps) can reuse
  the simulation as long as they keep to the same rules.
