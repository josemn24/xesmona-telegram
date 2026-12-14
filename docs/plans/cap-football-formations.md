# Plan: Cap Football formations, part 1 (the engine)

Status: A–E built on `feature/caps-formations` (2026-12-14). `pnpm check` passes, and
`CAPS_BALANCE=1` meets ADR 0023's criteria. Part 2 is built too, in
[its own plan](cap-football-formations-part-2.md), which also took over `useGame` per snapshot
from part 3. [Part 3](cap-football-formations-part-3.md) built the setup screen and
[part 4](cap-football-formations-part-4.md) switched the setup on: rounds no longer start with
F3.

## Context

[ADR 0023](../adr/0023-cap-football-formations.md) adds four formations (Balanced, Attacking,
Defensive and Diamond) chosen in a setup phase before each round. The choices are hidden until
both are in, and the state is public again after. Balanced is the default. The coordinates and
the release criteria are in the ADR, and the measurements are in
[the results](../spikes/cap-football-results.md#formations).

The work has four parts. This plan covers the first, the engine (`packages/games`).

| Part | What                                                                      | Where                                    |
| ---- | ------------------------------------------------------------------------- | ---------------------------------------- |
| 1    | Formations, setup phase, bot choice, views, balance tests (**this plan**) | `packages/games`, `apps/bot-games` tests |
| 2    | `isPublic` in the server, `games.state_public`, Realtime trigger          | `supabase`, `apps/bot-games`             |
| 3    | Setup screen, rematch, Lab                                                | `apps/miniapp-games`                     |
| 4    | Switch the setup on, play tests on phones, docs, later remove F3          | all                                      |

**Part 1 changes nothing players see.** The engine gains everything the setup needs, but the
`caps` engine object keeps starting rounds as today, with F3 for both teams, until part 4
switches the setup on. The current Mini App, server and database keep working unchanged, and
the branch can be merged on its own.

## How the work is delivered

- One branch, `feature/caps-formations`, with one commit per step below. Each commit passes
  `pnpm check`. Cap Football isn't on `main` yet, so the branch starts from
  `cap-football-bigger-pitch` and is merged after it.
- First commit: this plan.
- Physics doesn't change: `simulate`, `golden.json` and the reference board in `fixtures.ts`
  stay as they are (ADR 0022).

```
A  Formation data and layouts         (caps/formations.ts, physics.ts)
B  State, setup phase and moves       (caps/engine.ts, caps/index.ts)   needs A
C  Bot formation choice               (caps/ai.ts)                      needs B
D  Views: viewFor and isPublic        (engine.ts, caps/view.ts)         needs B, not wired
E  Formation balance and stress tests (bot-games caps tests)            needs A, B, C
```

## A. Formation data and layouts

New `packages/games/src/caps/formations.ts`, pure data plus one function.

- `FormationId = 'balanced' | 'attacking' | 'defensive' | 'diamond'`, and
  `FORMATION_IDS` in display order. The internal id `'f3'` is never offered or accepted from a
  client. It exists for the switch (see B) and for matches in progress when part 4 ships.
- `DEFAULT_FORMATION = 'balanced'`.
- Each formation as data, with the seat 0 coordinates from ADR 0023 and its variation kind:
  - `pairs`: the outer pair and the defender pair vary in x and y (Balanced, F3);
  - `central`: the outer pair varies in x and y, the central back and the central forward in
    y only (Attacking, Defensive, Diamond).
- `layout(formations: [FormationId, FormationId], offset = () => 0): Position`:
  - The four offsets are drawn in the engine's current order: outer piece x, y, then
    defender x, y, or central back y and central forward y.
  - One draw is shared by both teams, as today.
  - Seat 1 gets its formation turned round with `mirror`.
- Piece order inside a team, so `last.cap` keeps its meaning:
  - `pairs`: keeper, defenders (left, right), forwards (left, right). This is F3's order.
  - `central`: keeper, central back, outer pair (left, right), central forward.

`physics.ts`:

- `kickoff(tuning, offset)` becomes `layout(['f3', 'f3'], offset)`. Keep `kickoff()` as a thin
  wrapper while tests and `aim.test.ts` use it.
- `forwardY` leaves `DEFAULTS`: formations replace it. The Lab's "Forward line" slider goes in
  part 3. Until then, check that removing it doesn't break the Lab's types. If it does, keep
  the field unused for one more part.

Tests (`formations.test.ts`):

- **Exact base positions.** With zero offsets, every formation gives the ADR's coordinates for
  seat 0 and their rotation for seat 1. `['f3', 'f3']` gives what `kickoff()` gives today.
- **Geometry.** For every formation pair and every integer offset from −12 to +12:
  - at least 64 units between cap centres, 71 or more expected;
  - every cap in its own half, at least 32 units from the halfway line;
  - inside the side walls;
  - at least 50 units from the ball.
    25⁴ offsets × 16 pairs is about 6 million layouts. If that is too slow for CI, test the
    extremes and an even grid there, and the full set behind `CAPS_BALANCE=1`.
- **Symmetry.** Paired pieces mirror across x = 300, and central pieces stay on x = 300.

## B. State, setup phase and moves

`packages/games/src/caps/engine.ts`.

**State.** Three new fields:

| Field        | Meaning                                                                  |
| ------------ | ------------------------------------------------------------------------ |
| `formations` | `[FormationId \| null, FormationId \| null]`: null until that seat chose |
| `starting`   | The seat that takes the first kick-off of the round                      |
| `caps`       | Empty during setup. Filled when the second formation arrives             |

- `isSetup(state)` is true while a formation is null. During setup `turn` is the seat still
  to choose, as in Sink the Fleet. Then it is `starting`.
- **A single `State`, not a union.** Many consumers read `state.caps` directly (the Pitch,
  playback, the bot, the chat text). A union would make every one of them narrow first. Every
  engine entry point checks `isSetup` instead, and part 3 never draws the pitch during setup.
- **Matches in progress when part 4 ships.** A state without `formations` reads as
  `['f3', 'f3']`, with `starting` from `turn` (it no longer matters after the first shot).
  The engine normalises it in one place, `normalise(state)`, at the start of `applyMove`,
  `legalMoves`, `chooseMove` and `viewFor`.

**`initialState(turn, tuning = DEFAULTS, seed = random, setup = false)`.**

- `setup = false`: today's behaviour. Both formations are `'f3'` and the pieces are placed at
  once. This is what `caps.initialState` uses until part 4.
- `setup = true`: both formations null, no pieces, and the seed is saved unused in
  `formationSeed`.
- In both cases the seed is drawn once, when the round is created, so the server stays the
  only source of entropy (ADR 0022).

**Moves.** `Move` in `physics.ts` stays the shot type that `simulate` and the Mini App use.
The engine's move becomes `CapsMove = Move | { formation: FormationId }`.

- `parseMove`: a strict union. A formation must be one of `FORMATION_IDS`, so `'f3'` is
  refused. `encodeMove` mirrors it.
- `applyMove` with a formation:
  - refuses `finished` and `already_chosen`, which covers a second choice and any choice
    after setup;
  - never refuses `not_your_turn`, like the fleet;
  - stores the choice. While the other formation is null, `turn` becomes the other seat.
  - When both are in, places the pieces with `restart(seed, formations)` and sets
    `turn = starting`, `isKickoff = true`, `shots = 0` and `last = null`.
- `applyMove` with a shot during setup refuses `not_ready`.
- `MoveError` gains `not_ready` and `already_chosen`. `parseMove` refuses an unknown id or
  `'f3'`; `applyMove` still answers `invalid_move` if it is called with one directly.
- **Restarts after a goal** use `restart(formationSeed, formations)`, so each team
  goes back to its own formation. Generator steps are unchanged: only creation and goals
  advance it.

**`caps` engine object** (`index.ts`):

- `initialState: (starting, tuning?, seed?) => initialState(starting, tuning, seed)`, without
  setup, until part 4. It keeps the seed argument tests use and has no way to ask for setup.
- `simultaneous: (move) => 'formation' in move`.
- `awaiting`: the seats with a null formation during setup, otherwise the default rule.
  Harmless while the setup is off, because both formations are set.
- `legalMoves` during setup: the four formations for the seat in `turn`. After setup it
  returns the same 240 shot samples as today.
- `outcome` is null during setup.

Tests (`engine.test.ts`, alongside the existing ones, which must keep passing unchanged):

- **Setup order.**
  - Either seat may choose first, and choosing never refuses `not_your_turn`.
  - A second choice from the same seat is refused, and so is any choice after setup.
  - A shot during setup is refused with `not_ready`.
- **Placement.**
  - The pieces appear only when the second formation arrives.
  - They match `layout(formations, …)` with the round's seed.
  - The first kick-off goes to `starting` with the 470 limit.
- **Determinism.** The same seed and choices in either order give identical states. This is
  what a vs-bot save and a client prediction rely on.
- **Goals.**
  - After a goal each team restarts in its own formation.
  - The seed advances exactly four steps.
  - The conceding side kicks off, with own goals handled as today.
- **Legacy state.** A stored state without `formations` plays on as F3, and a goal restarts
  it in F3.
- **Parsing.** `parseMove` accepts the four ids, refuses `'f3'`, unknown ids, extra keys and
  mixed shot and formation objects.
- **Switch.** `caps.initialState(0)` still equals today's state for a given seed.

## C. Bot formation choice

`packages/games/src/caps/ai.ts`:

- `chooseMove` during setup returns `{ formation: pick(FORMATION_IDS, rng) }`.
- It reads nothing from the opponent's choice. In a vs-bot save the human has already chosen,
  so a test checks that the bot's choice is the same for every human choice with the same
  `rng`.
- Shot choice is unchanged, now named `chooseShot`, which `chooseMove` calls after setup. The
  bot's geometry doesn't assume any formation.

`turns.ts` needs no change: after the human's formation, `turn` is the bot's seat, the loop
asks the bot, the setup completes and the turn goes to the human, who kicks off (ADR 0005).
A test in `apps/bot-games/src/caps/game.test.ts` checks one save carries both choices and
leaves the human to kick off. It needs `initialState(0, undefined, seed, true)`, since the
engine object still starts without setup.

## D. Views: `viewFor` and `isPublic`, not wired

`packages/games/src/engine.ts`:

- Add the optional `isPublic?(state): boolean` to `GameEngine`, documented as in ADR 0023.
- No engine sets it yet, and nothing reads it until part 2.

New `packages/games/src/caps/view.ts`:

- `viewFor(state, seat)`:
  - During setup: the state with the opponent's formation replaced by null, plus
    `ready: [boolean, boolean]`. A spectator sees both formations as null, with `ready`.
  - After setup: exactly the state, the same object shape with no `ready`, so a broadcast state
    and a fetched view are interchangeable.
- `isPublic(state)`: `!isSetup(state)`. On a setup view it is false too, because a hidden
  formation is null.

Both are exported and tested but **not added to the `caps` object**. Adding them now would make
the server send views and `useGame` stop predicting shots before parts 2 and 3 exist. Part 2
adds them, together with the column and the trigger.

Tests (`view.test.ts`):

- **During setup.**
  - A seat never sees the other's formation, before or after its own choice.
  - `ready` is right for both seats and for spectators.
- **After setup.** `viewFor(state, s)` deep-equals the state for both seats and spectators.
- **`isPublic`.** False during setup, on the state and on any view. True after.
- **Fair bot.** Two setup states that differ only in the hidden choice give the bot the same
  view, as Sink the Fleet's test does.

## E. Formation balance and stress tests

These turn the local bench from the retune into repo tests (ADR 0023, point 8). The engine now
takes formations, so no copy of the engine is needed.

`apps/bot-games/src/caps/balance.test.ts`, behind `CAPS_BALANCE=1` like the current series:

- **Matchups.** Each formation pair, both kick-off orders, Easy, Normal and Hard, bot against
  bot at the same level. Report points for the side that kicks off, the share of kick-offs
  conceded on the reply, direct goals and the 60-shot limit.
  - **Assert** the criteria: every matchup 42–58 over all levels, and in the Balanced mirror
    at most 15% conceded on the reply at each level and 45–55 for the side that kicks off.
- **Stress scan at 470.** Every cap of the side that kicks off, rays around the ball,
  contact points toward goal targets, random shots and the straight central sweep.
  - **Assert** no direct goals.
  - Print the deepest rest position of the ball, so a physics change that moves it is seen.
- Sample sizes as in the retune: 400 games per level and order, 1,800 mirror games and about
  300,000 kick-offs per pair. That takes a few minutes on a laptop.

**In CI** (`packages/games/src/caps/formations.test.ts`), a small fixed sample that runs in
seconds:

- **Kick-off.** Straight central sweeps of Attacking and Diamond against Balanced, at the 470
  limit with zero outer offsets. No goals.
- **Checksum.** A few seeded full games per formation pair, as a checksum of states, so any
  change to formations, the bot or physics shows up in review.

## Not in this part

- `games.state_public`, the trigger, `realtime.db.test.ts` and wiring `viewFor` and `isPublic`
  into `caps` (part 2).
- `useGame` deciding per snapshot, the setup screen, remembering the last choice and the Lab
  (part 3).
- Switching `caps.initialState` to `setup = true`, play tests and docs (part 4). After the
  switch, the F3 fallback can go once every match that started before it has finished or
  expired (7 days, ADR 0010).

## Done when

- [x] A–E committed on `feature/caps-formations`, and `pnpm check` passes.
- [x] `CAPS_BALANCE=1` runs the full series and scan and meets ADR 0023's criteria.
- [x] `caps.initialState` still starts rounds without setup. The existing caps tests pass
      apart from `kickoff` call sites and two type changes: the bot's shot search is now
      `chooseShot`, and the balance test takes the wider move type.
- [x] The cap-football page and ADR 0023 link this plan.
